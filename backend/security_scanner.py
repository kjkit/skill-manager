"""
Moduł Skanera Bezpieczeństwa SecOps (SecurityScanner).
Głęboki moduł hermetyzujący statyczną analizę kodu skilli, integrację z CLI Snyk,
rejestr aktywnych skanów wątkowych oraz generowanie raportów podatności snyk_scan.json.
"""

from __future__ import annotations
import os
import sys
import json
import threading
import datetime
import subprocess
from typing import List, Dict, Any, Optional

from backend.config import CREATE_NO_WINDOW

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


def run_snyk_scan(repo_path: str) -> None:
    """
    Uruchamia audyt bezpieczeństwa w tle dla repozytorium:
    1. Jeśli obecny jest SNYK_TOKEN: uruchamia snyk-agent-scan.
    2. Niezależnie wykonuje szybki lokalny audyt statyczny dla każdego skilla w katalogu.
    3. Zapisuje wyniki do snyk_scan.json i odświeża pamięć podręczną skilli.
    """
    abs_path = os.path.abspath(repo_path)
    with ACTIVE_SCANS_LOCK:
        ACTIVE_SCANS.add(abs_path)

    log_path = os.path.join(repo_path, "snyk_scan.log")
    scan_json = os.path.join(repo_path, "snyk_scan.json")

    status = "clean"
    skills_data = {}

    try:
        snyk_token = os.environ.get("SNYK_TOKEN")
        if snyk_token:
            try:
                cmd = ["uvx", "snyk-agent-scan@latest", "--skills", repo_path]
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
                    findings = check_skill_vulnerabilities(skill_dir)

                    skills_data[skill_name] = {
                        "status": "vulnerable" if findings else "clean",
                        "findings": findings
                    }
                    if findings:
                        status = "vulnerable"
        except Exception as e:
            print(f"Error executing static local audit: {e}")

        try:
            data = {
                "status": status,
                "scan_time": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "skills": skills_data
            }
            with open(scan_json, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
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
