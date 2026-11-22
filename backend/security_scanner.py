"""
Moduł Skanera Bezpieczeństwa SecOps (SecurityScanner).
Głęboki moduł hermetyzujący statyczną analizę kodu skilli, integrację z CLI Snyk,
rejestr aktywnych skanów wątkowych oraz generowanie raportów podatności snyk_scan.json.
"""

from __future__ import annotations
import os
import re
import sys
import json
import threading
import datetime
import subprocess
from typing import List, Dict, Any, Optional

from backend.config import CREATE_NO_WINDOW, atomic_write_json

ACTIVE_SCANS = set()
ACTIVE_SCANS_LOCK = threading.Lock()


def is_repo_scanning(repo_path: str) -> bool:
    """Sprawdza, czy repozytorium jest aktualnie skanowane w tle."""
    with ACTIVE_SCANS_LOCK:
        return os.path.abspath(repo_path) in ACTIVE_SCANS


def write_initial_scan_status(repo_path: str, status: str) -> None:
    """Rejestruje lub wyrejestrowuje repozytorium z puli aktywnych skanów."""
    abs_path = os.path.abspath(repo_path)
    with ACTIVE_SCANS_LOCK:
        if status == "scanning":
            ACTIVE_SCANS.add(abs_path)
        else:
            ACTIVE_SCANS.discard(abs_path)


def check_skill_vulnerabilities(skill_dir: str) -> List[Dict[str, Any]]:
    """
    Wykonuje statyczną analizę bezpieczeństwa instrukcji Markdown i skryptów skilla.
    Wykrywa niebezpieczne polecenia systemowe (RCE), eskalację uprawnień oraz wycieki sekretów.
    """
    findings = []
    skill_md = os.path.join(skill_dir, "SKILL.md")
    if not os.path.exists(skill_md):
        try:
            for f in os.listdir(skill_dir):
                if f.lower() == "skill.md":
                    skill_md = os.path.join(skill_dir, f)
                    break
        except Exception:
            return findings

    if not os.path.exists(skill_md):
        return findings

    try:
        with open(skill_md, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()

        lines = content.split("\n")

        # 1. Wyszukiwanie niebezpiecznych poleceń systemowych
        for idx, line in enumerate(lines, start=1):
            line_str = line.strip()
            if "rm -rf" in line_str and "ErrorAction" not in line_str:
                findings.append({
                    "severity": "medium",
                    "issue_code": "SEC-W001",
                    "title": "Niebezpieczna komenda systemowa",
                    "description": "Wykryto użycie komendy 'rm -rf' bez odpowiednich zabezpieczeń dla środowiska Windows. Może to spowodować utratę danych.",
                    "file": "SKILL.md",
                    "line": idx
                })
            if "chmod 777" in line_str or "chmod +x" in line_str:
                findings.append({
                    "severity": "low",
                    "issue_code": "SEC-W002",
                    "title": "Niepotrzebne uprawnienia zapisu/wykonania",
                    "description": "Użycie chmod 777 nadaje pełne prawa wszystkim użytkownikom. Może to stanowić lukę bezpieczeństwa.",
                    "file": "SKILL.md",
                    "line": idx
                })
            if "curl " in line_str and "|" in line_str and ("sh" in line_str or "bash" in line_str):
                findings.append({
                    "severity": "high",
                    "issue_code": "SEC-W003",
                    "title": "Pobieranie i wykonywanie niezweryfikowanego skryptu (curl | sh)",
                    "description": "Pobieranie skryptów bezpośrednio z internetu i przekazywanie ich do powłoki systemowej (curl | sh) jest wysoce niebezpieczne i może prowadzić do zdalnego wykonania kodu (RCE).",
                    "file": "SKILL.md",
                    "line": idx
                })

        # 2. Wyszukiwanie zaszytych kluczy API i haseł
        for idx, line in enumerate(lines, start=1):
            line_str = line.strip()
            if any(k in line_str.lower() for k in ["api_key", "password", "token", "secret"]) and "=" in line_str:
                parts = line_str.split("=")
                if len(parts) > 1:
                    val = parts[1].strip().strip('"').strip("'")
                    if val and len(val) > 8 and not val.startswith("${") and not val.startswith("your_"):
                        findings.append({
                            "severity": "high",
                            "issue_code": "SEC-W004",
                            "title": "Zaszyty klucz API / hasło (Hardcoded Secret)",
                            "description": "Wykryto przypisanie tajnej wartości (klucz API, hasło lub token) bezpośrednio w instrukcji. Przechowuj sekrety w bezpiecznych zmiennych środowiskowych.",
                            "file": "SKILL.md",
                            "line": idx
                        })
    except Exception as e:
        print(f"Error checking vulnerabilities: {e}")

    return findings


_VALID_SEVERITIES = {"critical", "high", "medium", "low"}


def _normalize_severity(raw: Any) -> str:
    val = str(raw or "").strip().lower()
    if val in _VALID_SEVERITIES:
        return val
    if val in ("error", "severe", "blocker"):
        return "high"
    if val in ("warning", "warn", "moderate"):
        return "medium"
    if val in ("info", "note", "notice"):
        return "low"
    return "medium"


def _extract_skill_name_from_path(raw_path: str, repo_path: str = "") -> str:
    """Normalizuje ścieżkę z raportu Snyk (np. skills/foo/SKILL.md lub C:\\...\\foo) do nazwy skilla."""
    if not raw_path:
        return "repository"
    norm = str(raw_path).replace("\\", "/").strip()
    if repo_path:
        repo_norm = os.path.abspath(repo_path).replace("\\", "/").rstrip("/")
        if norm.lower().startswith(repo_norm.lower() + "/"):
            norm = norm[len(repo_norm) + 1:]
    parts = [p for p in norm.split("/") if p and p != "."]
    if not parts:
        return "repository"
    # Jeśli ostatni segment to plik (np. SKILL.md, script.py), weź nazwę katalogu nadrzędnego
    if "." in parts[-1] and len(parts) >= 2:
        return parts[-2]
    return parts[-1]


def _normalize_snyk_finding(item: Dict[str, Any], default_file: str = "SKILL.md") -> Dict[str, Any]:
    """Konwertuje pojedynczy obiekt podatności Snyk do kanonicznego schematu AgentsSkillsManager."""
    code = str(
        item.get("issue_code")
        or item.get("code")
        or item.get("id")
        or item.get("rule_id")
        or "SNYK-AGENT"
    )
    title = str(
        item.get("title")
        or item.get("name")
        or item.get("category")
        or item.get("message")
        or f"Snyk finding ({code})"
    )
    description = str(
        item.get("description")
        or item.get("message")
        or item.get("details")
        or title
    )
    file_ref = str(item.get("file") or item.get("path") or default_file)
    try:
        line_num = int(item.get("line") or item.get("line_number") or 0)
    except (TypeError, ValueError):
        line_num = 0

    return {
        "severity": _normalize_severity(item.get("severity") or item.get("level")),
        "issue_code": code,
        "title": title,
        "description": description,
        "file": os.path.basename(file_ref) if ("/" in file_ref or "\\" in file_ref) else file_ref,
        "line": line_num,
        "source": "snyk-agent-scan",
    }


def _try_parse_json_payload(stdout: str) -> Any:
    """Próbuje sparsować JSON z stdout (także gdy przed/po JSON-ie znajdują się linie logów CLI)."""
    text = (stdout or "").strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except Exception:
        pass

    # Szukaj pierwszego obiektu/tablicy JSON w wyjściu
    for start_char, end_char in (("{", "}"), ("[", "]")):
        start_idx = text.find(start_char)
        end_idx = text.rfind(end_char)
        if start_idx != -1 and end_idx > start_idx:
            snippet = text[start_idx:end_idx + 1]
            try:
                return json.loads(snippet)
            except Exception:
                continue
    return None


def parse_snyk_agent_scan_output(stdout: str, repo_path: str = "") -> Dict[str, List[Dict[str, Any]]]:
    """
    Parsuje realne wyjście CLI `uvx snyk-agent-scan` (JSON lub tekstowy fallback)
    i zwraca mapę `{skill_name: [canonical_finding, ...]}` (REQ-SEC-SNYK-01 / MED-01).
    """
    findings_by_skill: Dict[str, List[Dict[str, Any]]] = {}
    if not stdout or not stdout.strip():
        return findings_by_skill

    def _add(skill_key: str, finding: Dict[str, Any]) -> None:
        key = skill_key or "repository"
        findings_by_skill.setdefault(key, []).append(finding)

    payload = _try_parse_json_payload(stdout)
    if payload is not None:
        if isinstance(payload, list):
            for item in payload:
                if not isinstance(item, dict):
                    continue
                skill_key = (
                    item.get("skill")
                    or item.get("skill_name")
                    or _extract_skill_name_from_path(str(item.get("path") or item.get("file") or ""), repo_path)
                )
                _add(str(skill_key), _normalize_snyk_finding(item))
            return findings_by_skill

        if isinstance(payload, dict):
            # Wariant 1: {"vulnerabilities": [...]} lub {"issues": [...]} lub {"findings": [...]}
            for list_key in ("vulnerabilities", "issues", "findings"):
                entries = payload.get(list_key)
                if isinstance(entries, list):
                    for item in entries:
                        if not isinstance(item, dict):
                            continue
                        skill_key = (
                            item.get("skill")
                            or item.get("skill_name")
                            or _extract_skill_name_from_path(str(item.get("path") or item.get("file") or ""), repo_path)
                        )
                        _add(str(skill_key), _normalize_snyk_finding(item))

            # Wariant 2: {"skills": {name: {...}}} lub {"results": {path: {...}}} lub top-level {path: {"issues": [...]}}
            containers: List[Dict[str, Any]] = []
            for map_key in ("skills", "results", "servers"):
                sub = payload.get(map_key)
                if isinstance(sub, dict):
                    containers.append(sub)
            if not containers and not any(k in payload for k in ("vulnerabilities", "issues", "findings")):
                containers.append(payload)

            for container in containers:
                for raw_key, entry in container.items():
                    if not isinstance(entry, dict):
                        continue
                    skill_key = _extract_skill_name_from_path(str(raw_key), repo_path)
                    for sub_list_key in ("issues", "findings", "vulnerabilities"):
                        sub_list = entry.get(sub_list_key)
                        if isinstance(sub_list, list):
                            for item in sub_list:
                                if isinstance(item, dict):
                                    _add(skill_key, _normalize_snyk_finding(item, default_file=str(raw_key)))
                                elif isinstance(item, str) and item.strip():
                                    _add(skill_key, _normalize_snyk_finding({"title": item.strip(), "description": item.strip()}, default_file=str(raw_key)))
            return findings_by_skill

    # Fallback tekstowy: parsowanie linii typu "[HIGH] (W001) ..." lub "CRITICAL: ..."
    current_skill = "repository"
    header_re = re.compile(r"(?:Skill|Scanning|File|Path)\s*:\s*(.+)$", re.IGNORECASE)
    finding_re = re.compile(
        r"^(?:[-*•]\s*)?(?:\[(CRITICAL|HIGH|MEDIUM|LOW)\]|(CRITICAL|HIGH|MEDIUM|LOW)\s*:)\s*(?:\(([A-Za-z0-9_-]+)\)\s*)?(.+)$",
        re.IGNORECASE,
    )
    for raw_line in stdout.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        hm = header_re.search(line)
        if hm:
            current_skill = _extract_skill_name_from_path(hm.group(1).strip(), repo_path)
            continue
        fm = finding_re.match(line)
        if fm:
            sev = fm.group(1) or fm.group(2)
            code = fm.group(3) or "SNYK-CLI"
            msg = fm.group(4).strip()
            _add(current_skill, _normalize_snyk_finding({
                "severity": sev,
                "issue_code": code,
                "title": msg[:120],
                "description": msg,
            }))

    return findings_by_skill


def _merge_findings(local_findings: List[Dict[str, Any]], snyk_findings: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Łączy lokalne wyniki statyczne z wynikami snyk-agent-scan bez duplikatów."""
    merged: List[Dict[str, Any]] = []
    seen = set()
    for item in list(snyk_findings) + list(local_findings):
        key = (
            str(item.get("issue_code", "")),
            str(item.get("file", "")),
            int(item.get("line", 0) or 0),
            str(item.get("title", "")),
        )
        if key not in seen:
            seen.add(key)
            merged.append(item)
    return merged


def run_snyk_scan(repo_path: str) -> None:
    """
    Uruchamia audyt bezpieczeństwa w tle dla repozytorium:
    1. Jeśli obecny jest SNYK_TOKEN: uruchamia `uvx snyk-agent-scan@latest --json --skills`
       i parsuje realne wyniki podatności (REQ-SEC-SNYK-01 / MED-01).
    2. Niezależnie wykonuje szybki lokalny audyt statyczny dla każdego skilla w katalogu.
    3. Łączy wyniki, atomowo zapisuje do `snyk_scan.json` i unieważnia cache skilli.
    """
    abs_path = os.path.abspath(repo_path)
    with ACTIVE_SCANS_LOCK:
        ACTIVE_SCANS.add(abs_path)

    log_path = os.path.join(repo_path, "snyk_scan.log")
    scan_json = os.path.join(repo_path, "snyk_scan.json")

    status = "clean"
    skills_data: Dict[str, Dict[str, Any]] = {}
    snyk_findings_map: Dict[str, List[Dict[str, Any]]] = {}
    scanner_used = "local"

    try:
        snyk_token = os.environ.get("SNYK_TOKEN")
        if snyk_token:
            try:
                cmd = ["uvx", "snyk-agent-scan@latest", "--json", "--skills", repo_path]
                env = os.environ.copy()
                res = subprocess.run(
                    cmd,
                    cwd=repo_path,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    env=env,
                    timeout=60,
                    creationflags=CREATE_NO_WINDOW
                )
                with open(log_path, "w", encoding="utf-8") as f:
                    f.write(f"--- SNYK AGENT SCAN LOG ({datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}) ---\n")
                    f.write(f"Command: {' '.join(cmd)}\n")
                    f.write(f"Return Code: {res.returncode}\n\n")
                    f.write("--- STDOUT ---\n")
                    f.write(res.stdout)
                    f.write("\n--- STDERR ---\n")
                    f.write(res.stderr)

                parsed_snyk = parse_snyk_agent_scan_output(res.stdout, repo_path=repo_path)
                if parsed_snyk or res.returncode == 0:
                    snyk_findings_map = parsed_snyk
                    scanner_used = "snyk-agent-scan+local"
            except Exception as e:
                try:
                    with open(log_path, "w", encoding="utf-8") as f:
                        f.write(f"Snyk scan execution failed: {str(e)}\n")
                except Exception:
                    pass
        else:
            try:
                with open(log_path, "w", encoding="utf-8") as f:
                    f.write(f"--- LOCAL SECURITY AUDIT LOG ({datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}) ---\n")
                    f.write("Zmienna SNYK_TOKEN nie jest ustawiona. Użyto wbudowanego, szybkiego analizatora bezpieczeństwa skilli.\n")
            except Exception:
                pass

        try:
            for root, dirs, files in os.walk(repo_path):
                dirs[:] = [d for d in dirs if d not in ['.git', '.claude', '.gemini', 'node_modules', 'venv', '__pycache__']]

                skill_md_name = None
                for f in files:
                    if f.lower() == "skill.md":
                        skill_md_name = f
                        break

                if skill_md_name:
                    skill_dir = root
                    skill_name = os.path.basename(skill_dir)
                    local_findings = check_skill_vulnerabilities(skill_dir)
                    snyk_findings = snyk_findings_map.pop(skill_name, [])
                    findings = _merge_findings(local_findings, snyk_findings)

                    skills_data[skill_name] = {
                        "status": "vulnerable" if findings else "clean",
                        "findings": findings
                    }
                    if findings:
                        status = "vulnerable"

            # Dodaj ewentualne pozostałe znaleziska Snyk przypisane do nazw/ścieżek spoza pętli os.walk
            for extra_skill, extra_findings in snyk_findings_map.items():
                if extra_findings:
                    existing = skills_data.get(extra_skill, {}).get("findings", [])
                    merged = _merge_findings(existing, extra_findings)
                    skills_data[extra_skill] = {
                        "status": "vulnerable",
                        "findings": merged
                    }
                    status = "vulnerable"
        except Exception as e:
            print(f"Error executing static local audit: {e}")

        try:
            data = {
                "status": status,
                "scanner": scanner_used,
                "scan_time": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "skills": skills_data
            }
            atomic_write_json(scan_json, data)
        except Exception as e:
            print(f"Error writing snyk_scan.json: {e}")
    finally:
        with ACTIVE_SCANS_LOCK:
            ACTIVE_SCANS.discard(abs_path)
        try:
            from backend.skills import invalidate_skills_cache
            invalidate_skills_cache()
        except Exception:
            pass
