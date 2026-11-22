from __future__ import annotations
import os
import json
import shutil
import datetime
import subprocess
import logging
import difflib
import threading
import re
import hashlib
from typing import Optional, Dict, Any, List
from pathlib import Path
from backend.config import BASE_DIR, REPO_PATH, CLI_PATH, CLAUDE_PATH, VERSIONS_CACHE_PATH, REPOS_DIR, safe_remove, sanitize_skill_name, is_safe_subpath, get_high_level_group, get_skill_categories, atomic_write_json
from backend.repositories import get_repositories
from backend.adapters import adapt_skill_via_cli, register_hooks, unregister_hooks, get_cli_engine
from backend.skill_identity import SkillIdentity, compute_file_md5
from backend.installation_targets import get_target_adapter, get_all_target_adapters

logger = logging.getLogger("skills_manager")

def _split_yaml_frontmatter(text: str) -> tuple[str, str]:
    """Rozdziela opcjonalny nagłówek YAML frontmatter od treści właściwej Markdown."""
    if not text or not text.startswith("---"):
        return "", text
    match = re.match(r"^---\r?\n.*?\r?\n---\r?\n?", text, flags=re.DOTALL)
    if not match:
        return "", text
    return match.group(0), text[match.end():]


def _find_subsequence(seq: list[str], sub: list[str]) -> int:
    """Znajduje indeks pierwszego wystąpienia podsekwencji linii lub zwraca -1."""
    if not sub or len(sub) > len(seq):
        return -1
    for idx in range(len(seq) - len(sub) + 1):
        if seq[idx:idx + len(sub)] == sub:
            return idx
    return -1


def three_way_merge_text(base: str, mine: str, theirs: str) -> str:
    if mine == base or not base:
        return theirs
    if mine == theirs:
        return mine

    base_fm, base_body = _split_yaml_frontmatter(base)
    mine_fm, mine_body = _split_yaml_frontmatter(mine)
    theirs_fm, theirs_body = _split_yaml_frontmatter(theirs)

    if mine_fm != base_fm and theirs_fm == base_fm:
        merged_fm = mine_fm
    else:
        merged_fm = theirs_fm or mine_fm

    base_lines = base_body.splitlines(keepends=True)
    mine_lines = mine_body.splitlines(keepends=True)
    theirs_lines = theirs_body.splitlines(keepends=True)

    matcher = difflib.SequenceMatcher(None, base_lines, mine_lines)
    merged_lines = list(theirs_lines)
    fallback_additions = []

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        if tag == "delete":
            deleted_slice = base_lines[i1:i2]
            pos = _find_subsequence(merged_lines, deleted_slice)
            if pos != -1:
                del merged_lines[pos:pos + len(deleted_slice)]
        elif tag == "replace":
            old_slice = base_lines[i1:i2]
            new_slice = mine_lines[j1:j2]
            pos = _find_subsequence(merged_lines, old_slice)
            if pos != -1:
                merged_lines[pos:pos + len(old_slice)] = new_slice
            else:
                for line in new_slice:
                    if line not in merged_lines and line not in fallback_additions:
                        fallback_additions.append(line)
        elif tag == "insert":
            new_slice = mine_lines[j1:j2]
            if i1 > 0:
                anchor = base_lines[i1 - 1:i1]
                pos = _find_subsequence(merged_lines, anchor)
                if pos != -1:
                    insert_at = pos + 1
                    if merged_lines[insert_at:insert_at + len(new_slice)] != new_slice:
                        merged_lines[insert_at:insert_at] = new_slice
                    continue
            for line in new_slice:
                if line not in merged_lines and line not in fallback_additions:
                    fallback_additions.append(line)

    if fallback_additions:
        if merged_lines and not merged_lines[-1].endswith("\n"):
            merged_lines[-1] += "\n"
        merged_lines.append("\n## Autorskie Modyfikacje Użytkownika\n")
        merged_lines.extend(fallback_additions)

    return merged_fm + "".join(merged_lines)

def parse_frontmatter_name(content):
    """
    Ekstraktuje deklarowaną nazwę skilla ('name:') z nagłówka frontmatter YAML.
    Standard agentów AI (Google Antigravity, Claude Code) wymaga, aby nazwa skilla
    była zgodna z atrybutem 'name' w bloku YAML.
    """
    if not content or not content.startswith("---"):
        return None
    parts = content.split("---", 2)
    if len(parts) < 3:
        return None
    yaml_text = parts[1]
    for line in yaml_text.split("\n"):
        stripped = line.strip()
        if stripped.startswith("name:"):
            _, *val_parts = stripped.split(":", 1)
            val = val_parts[0].strip().strip('"').strip("'") if val_parts else ""
            if val:
                return val
    return None

def parse_frontmatter_description(content):
    if not content or not content.startswith("---"):
        return None
    parts = content.split("---", 2)
    if len(parts) < 3:
        return None
    yaml_text = parts[1]
    
    lines = yaml_text.split("\n")
    description_lines = []
    in_description = False
    indentation = 0
    multiline_type = ""
    
    for line in lines:
        if not line.strip():
            if in_description:
                description_lines.append("")
            continue
            
        line_indent = len(line) - len(line.lstrip())
        
        if in_description:
            if line_indent > indentation:
                description_lines.append(line.strip())
            else:
                in_description = False
                
        if not in_description:
            stripped = line.strip()
            if stripped.startswith("description:") or stripped.startswith("summary:"):
                key_part, *val_parts = stripped.split(":", 1)
                val = val_parts[0].strip() if val_parts else ""
                
                if val in [">", "|", ">-", "|-", ">+", "|+"]:
                    in_description = True
                    multiline_type = val[0]
                    indentation = len(line) - len(line.lstrip())
                elif not val:
                    in_description = True
                    indentation = len(line) - len(line.lstrip())
                else:
                    desc = val.strip().strip('"').strip("'")
                    if desc:
                        return desc
                        
    if description_lines:
        if multiline_type == "|":
            return "\n".join(description_lines).strip()
        return " ".join([l for l in description_lines if l]).strip()
    return None

# ==============================================================================
# MODUŁ KATALOGOWANIA I INDEKSOWANIA UMIEJĘTNOŚCI (SKILLS DISCOVERY & INDEXING)
# ==============================================================================

INDEX_CACHE_FILENAME = ".skills_index_cache.json"


def _compute_skill_analysis_and_mtime(repo_path: str, skill_entry: Dict[str, Any]) -> Dict[str, Any]:
    """Oblicza mtime, wersję i analizę Trust Score dla pojedynczego skilla podczas budowania indeksu."""
    from backend.security import analyze_skill_content

    rel_path = skill_entry.get("path", "")
    full_skill_path = os.path.join(repo_path, rel_path) if rel_path not in ("", ".") else repo_path
    skill_md = os.path.join(full_skill_path, "SKILL.md")
    if not os.path.exists(skill_md) and os.path.isdir(full_skill_path):
        try:
            for fname in os.listdir(full_skill_path):
                if fname.lower() == "skill.md":
                    skill_md = os.path.join(full_skill_path, fname)
                    break
        except Exception:
            pass

    target_path = skill_md if os.path.exists(skill_md) else full_skill_path
    mtime: Optional[float] = None
    try:
        mtime = os.path.getmtime(target_path)
    except Exception:
        mtime = None

    if mtime is not None:
        skill_entry["mtime"] = mtime
    if "date_added" in skill_entry and skill_entry["date_added"]:
        skill_entry["version"] = skill_entry["date_added"]
    elif mtime is not None:
        skill_entry["version"] = datetime.date.fromtimestamp(mtime).strftime("%Y-%m-%d")
    else:
        skill_entry.setdefault("version", "1.0.0")

    sample_content = ""
    if os.path.exists(skill_md):
        try:
            with open(skill_md, "r", encoding="utf-8", errors="ignore") as mf:
                sample_content = mf.read(4096)
        except Exception:
            pass
    if not sample_content:
        sample_content = skill_entry.get("description", "")

    sec_res = analyze_skill_content(sample_content, skill_entry.get("name", ""))
    skill_entry["trust_score"] = sec_res["trust_score"]
    skill_entry["risk_level"] = sec_res["risk_level"]
    skill_entry["risk_findings"] = sec_res["findings"]
    return skill_entry


def rebuild_repo_index(repo_path: str, repo_name: str = "") -> List[Dict[str, Any]]:
    """
    Buduje lub przebudowuje prekompilowany indeks repozytorium (.skills_index_cache.json)
    wraz z preobliczonymi metadanymi bezpieczeństwa (trust_score, risk_level, risk_findings)
    oraz znacznikiem czasu mtime (REQ-CAT-INDEX-01 / MED-02).

    Zapis do osobnego pliku .skills_index_cache.json nie modyfikuje śledzonego przez Git
    pliku skills_index.json, eliminując konflikty podczas git pull.
    """
    from backend.repositories import get_repo_exclusions

    if not repo_path or not os.path.isdir(repo_path):
        return []

    effective_repo_name = repo_name or os.path.basename(os.path.normpath(repo_path))
    exclusions = get_repo_exclusions(effective_repo_name)
    skills: List[Dict[str, Any]] = []

    skills_dir_exists = os.path.isdir(os.path.join(repo_path, "skills"))
    upstream_index_file = os.path.join(repo_path, "skills_index.json")

    loaded_from_upstream = False
    if skills_dir_exists and os.path.exists(upstream_index_file):
        try:
            with open(upstream_index_file, "r", encoding="utf-8") as f:
                items = json.load(f)
            if isinstance(items, list):
                for raw in items:
                    s = dict(raw)
                    name = s.get("name", "")
                    path = s.get("path", "")
                    if not name or not path:
                        continue
                    if exclusions:
                        parts = [p.lower() for p in path.replace("\\", "/").split("/") if p]
                        if any(any(ex.lower() in p for p in [name.lower()] + parts) for ex in exclusions):
                            continue
                    s["repo_name"] = effective_repo_name
                    s["abs_path"] = f"/explore/{effective_repo_name}/{path}"
                    _compute_skill_analysis_and_mtime(repo_path, s)
                    skills.append(s)
                loaded_from_upstream = True
        except Exception as e:
            logger.warning("Error reading upstream skills_index.json in %s: %s", repo_path, e)

    if not loaded_from_upstream:
        for root, dirs, files in os.walk(repo_path):
            dirs[:] = [
                d for d in dirs
                if d not in ['.git', '.claude', '.gemini', 'node_modules', 'venv', '__pycache__']
                and (not exclusions or not any(ex.lower() in d.lower() for ex in exclusions))
            ]

            skill_md_name = None
            for f in files:
                if f.lower() == "skill.md":
                    skill_md_name = f
                    break

            if skill_md_name:
                skill_dir = root
                relative_path = os.path.relpath(skill_dir, repo_path).replace("\\", "/")
                skill_name = os.path.basename(skill_dir)

                description = ""
                skill_md_path = os.path.join(skill_dir, skill_md_name)
                try:
                    with open(skill_md_path, "r", encoding="utf-8") as f:
                        content = f.read(8192)
                        fm_name = parse_frontmatter_name(content)
                        if fm_name:
                            skill_name = fm_name
                        description = parse_frontmatter_description(content)
                        if not description:
                            lines = [
                                line.strip() for line in content.split("\n")
                                if line.strip() and not line.startswith("#") and not line.startswith("---")
                            ]
                            if lines:
                                description = lines[0][:150]
                except Exception:
                    description = "No description available."

                if exclusions:
                    parts = [p.lower() for p in relative_path.split("/") if p]
                    if any(any(ex.lower() in p for p in [skill_name.lower()] + parts) for ex in exclusions):
                        continue

                if relative_path in [".", ""]:
                    category = "general"
                else:
                    parent_dir = os.path.basename(os.path.dirname(skill_dir))
                    category = parent_dir if parent_dir else "general"

                entry = {
                    "id": skill_name,
                    "path": relative_path,
                    "category": category,
                    "name": skill_name,
                    "description": description or f"Specialized skill playbooks for {skill_name}.",
                    "source": "community",
                    "repo_name": effective_repo_name,
                    "abs_path": f"/explore/{effective_repo_name}/{relative_path}"
                }
                _compute_skill_analysis_and_mtime(repo_path, entry)
                skills.append(entry)

    cache_file = os.path.join(repo_path, INDEX_CACHE_FILENAME)
    try:
        atomic_write_json(cache_file, {
            "schema_version": 2,
            "repo_name": effective_repo_name,
            "built_at": datetime.datetime.now().isoformat(),
            "skills": skills,
        })
    except Exception as e:
        logger.warning("Nie udało się zapisać %s: %s", cache_file, e)

    return skills


def scan_repo_skills(repo_path, repo_name):
    """
    Skanuje repozytorium źródłowe i buduje strukturę katalogową dostępnych umiejętności.

    Strategia wielopoziomowa (REQ-CAT-01 & REQ-CAT-INDEX-01 / MED-02):
    0. Ultra Fast-path: Odczyt prekompilowanego `.skills_index_cache.json` zawierającego
       preobliczone `trust_score`, `risk_level`, `risk_findings` oraz `mtime` (zero odczytów SKILL.md).
    1/2. Fallback: Uruchomienie `rebuild_repo_index()`, które buduje i atomowo zapisuje cache.
    """
    from backend.repositories import get_repo_exclusions
    exclusions = get_repo_exclusions(repo_name)
    cache_file = os.path.join(repo_path, INDEX_CACHE_FILENAME)
    upstream_index_file = os.path.join(repo_path, "skills_index.json")

    if os.path.exists(cache_file):
        try:
            cache_fresh = True
            if os.path.exists(upstream_index_file):
                if os.path.getmtime(upstream_index_file) > os.path.getmtime(cache_file):
                    cache_fresh = False

            if cache_fresh:
                with open(cache_file, "r", encoding="utf-8") as f:
                    payload = json.load(f)
                items = payload.get("skills") if isinstance(payload, dict) and payload.get("schema_version") == 2 else None
                if isinstance(items, list):
                    skills = []
                    for raw in items:
                        s = dict(raw)
                        name = s.get("name", "")
                        path = s.get("path", "")
                        if not name or not path:
                            continue
                        if exclusions:
                            parts = [p.lower() for p in path.replace("\\", "/").split("/") if p]
                            if any(any(ex.lower() in p for p in [name.lower()] + parts) for ex in exclusions):
                                continue
                        s["repo_name"] = repo_name
                        s["abs_path"] = f"/explore/{repo_name}/{path}"
                        skills.append(s)
                    return skills
        except Exception as e:
            logger.debug("Invalidating corrupted index cache %s: %s", cache_file, e)

    return rebuild_repo_index(repo_path, repo_name)

_SKILLS_CACHE = None
_SKILLS_CACHE_LOCK = threading.Lock()

def invalidate_skills_cache():
    global _SKILLS_CACHE
    with _SKILLS_CACHE_LOCK:
        _SKILLS_CACHE = None

def load_skills(force_reload=False):
    global _SKILLS_CACHE
    with _SKILLS_CACHE_LOCK:
        if _SKILLS_CACHE is not None and not force_reload:
            return _SKILLS_CACHE

    all_skills = []
    repos = get_repositories()
    repo_stars_map = {r.get("name"): r.get("stars", 0) for r in repos if r.get("name")}
    
    cache_path = VERSIONS_CACHE_PATH
    versions_cache = {}
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                versions_cache = json.load(f)
        except Exception:
            pass
            
    cache_updated = False
    
    def process_repo(repo):
        repo_path = repo.get("path")
        repo_name = repo.get("name")
        if not repo_path or not os.path.exists(repo_path):
            return [], {}
            
        scan_json = os.path.join(repo_path, "snyk_scan.json")
        vulnerabilities_map = {}
        if os.path.exists(scan_json):
            try:
                with open(scan_json, "r", encoding="utf-8") as f:
                    scan_data = json.load(f)
                vulnerabilities_map = scan_data.get("skills", {})
            except Exception:
                pass

        repo_skills = scan_repo_skills(repo_path, repo_name)
        processed = []
        local_versions = {}
        for s in repo_skills:
            groups = get_skill_categories(
                s.get("category", ""),
                s.get("name", ""),
                s.get("description", "")
            )
            s["groups"] = groups
            s["group"] = groups[0] if groups else "Inne / Nieskategoryzowane"
            s["repo_stars"] = repo_stars_map.get(repo_name, 0)
            
            skill_findings = (
                vulnerabilities_map.get(s.get("name")) or
                vulnerabilities_map.get(os.path.basename(s.get("path", ""))) or
                vulnerabilities_map.get(s.get("path")) or {}
            )
            s["security_status"] = skill_findings.get("status", "clean")
            s["vulnerabilities"] = skill_findings.get("findings", [])
            
            cache_key = f"{repo_name}:{s['path']}"
            version = s.get("version") or versions_cache.get(cache_key)
            if not version:
                if "date_added" in s and s["date_added"]:
                    version = s["date_added"]
                elif s.get("mtime") is not None:
                    try:
                        version = datetime.date.fromtimestamp(float(s["mtime"])).strftime("%Y-%m-%d")
                    except Exception:
                        version = "1.0.0"
                else:
                    try:
                        full_skill_path = os.path.join(repo_path, s["path"])
                        skill_md = os.path.join(full_skill_path, "SKILL.md")
                        target_path = skill_md if os.path.exists(skill_md) else full_skill_path
                        mtime = os.path.getmtime(target_path)
                        version = datetime.date.fromtimestamp(mtime).strftime("%Y-%m-%d")
                    except Exception:
                        version = "1.0.0"
            if cache_key not in versions_cache or versions_cache.get(cache_key) != version:
                local_versions[cache_key] = version

            s["version"] = version

            # Użyj preobliczonej analizy bezpieczeństwa z rebuild_repo_index (MED-02),
            # z bezpiecznym fallbackiem tylko gdy pola nie zostały wcześniej wyliczone.
            if "trust_score" not in s or "risk_level" not in s or "risk_findings" not in s:
                _compute_skill_analysis_and_mtime(repo_path, s)

            processed.append(s)
        return processed, local_versions

    import concurrent.futures
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(8, max(1, len(repos)))) as executor:
        futures = [executor.submit(process_repo, r) for r in repos]
        for f in concurrent.futures.as_completed(futures):
            try:
                res_skills, res_versions = f.result()
                all_skills.extend(res_skills)
                if res_versions:
                    versions_cache.update(res_versions)
                    cache_updated = True
            except Exception as e:
                logger.warning("Błąd przetwarzania repozytorium: %s", e)

    # Zachowaj stabilne sortowanie po nazwie i repozytorium
    all_skills.sort(key=lambda x: (x.get("name", "").lower(), x.get("repo_name", "")))
            
    if cache_updated:
        try:
            atomic_write_json(cache_path, versions_cache)
        except Exception:
            pass

    with _SKILLS_CACHE_LOCK:
        _SKILLS_CACHE = all_skills
            
    return all_skills

def get_installed_skills(project_path=None):
    all_known_skills = load_skills()
    skill_by_name = {s["name"]: s for s in all_known_skills}

    global_meta = get_installed_metadata(project_path=None)
    proj_meta = get_installed_metadata(project_path=project_path) if project_path else {}

    def read_skill_identity_from_dir(folder_path):
        """Odczytuje tożsamość .skill-identity.json bezpośrednio z zainstalowanego folderu skilla."""
        for fname in [".skill-identity.json", ".identity.json"]:
            id_file = os.path.join(folder_path, fname)
            if os.path.exists(id_file):
                try:
                    with open(id_file, "r", encoding="utf-8") as f:
                        data = json.load(f)
                        if isinstance(data, dict) and data.get("repo_name"):
                            return data
                except Exception:
                    pass
        return None

    def resolve_skill_info(folder_name, folder_path, meta_dict):
        identity = read_skill_identity_from_dir(folder_path)
        if identity:
            ukey = identity.get("unique_key") or f"{identity.get('repo_name')}:{identity.get('path')}"
            return ukey, identity.get("repo_name"), identity.get("path")
            
        for k, v in meta_dict.items():
            if isinstance(v, dict) and v.get("name") == folder_name:
                repo = v.get("repo_name")
                p = v.get("path")
                if repo and p:
                    ukey = f"{repo}:{p}"
                    try:
                        with open(os.path.join(folder_path, ".skill-identity.json"), "w", encoding="utf-8") as f:
                            json.dump({
                                "name": folder_name,
                                "repo_name": repo,
                                "path": p,
                                "unique_key": ukey,
                                "version": "unknown",
                                "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                            }, f, indent=2, ensure_ascii=False)
                    except Exception:
                        pass
                    return ukey, repo, p

        candidates = [s for s in all_known_skills if s.get("name") == folder_name]
        if candidates:
            md5_hash = None
            md5_file_path = os.path.join(folder_path, "SKILL.md")
            if os.path.isfile(md5_file_path):
                try:
                    with open(md5_file_path, "rb") as f:
                        md5_hash = hashlib.md5(f.read()).hexdigest()
                except Exception:
                    pass

            matched_cand = None
            if md5_hash:
                for cand in candidates:
                    c_repo = cand.get("repo_name", "")
                    c_path = cand.get("path", "")
                    cand_md_path = os.path.join(REPOS_DIR, c_repo, c_path, "SKILL.md")
                    if os.path.isfile(cand_md_path):
                        try:
                            with open(cand_md_path, "rb") as f:
                                cand_md5 = hashlib.md5(f.read()).hexdigest()
                                if md5_hash == cand_md5:
                                    matched_cand = cand
                                    break
                        except Exception:
                            pass

            if not matched_cand:
                matched_cand = candidates[0]

            rname = matched_cand.get("repo_name")
            rpath = matched_cand.get("path")
            ukey = f"{rname}:{rpath}"
            try:
                with open(os.path.join(folder_path, ".skill-identity.json"), "w", encoding="utf-8") as f:
                    json.dump({
                        "name": folder_name,
                        "repo_name": rname,
                        "path": rpath,
                        "unique_key": ukey,
                        "version": matched_cand.get("version", "unknown"),
                        "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    }, f, indent=2, ensure_ascii=False)
            except Exception:
                pass
            return ukey, rname, rpath

        ukey = f"local:{folder_name}"
        try:
            with open(os.path.join(folder_path, ".skill-identity.json"), "w", encoding="utf-8") as f:
                json.dump({
                    "name": folder_name,
                    "repo_name": "local",
                    "path": folder_name,
                    "unique_key": ukey,
                    "version": "1.0.0",
                    "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                }, f, indent=2, ensure_ascii=False)
        except Exception:
            pass
        return ukey, "local", folder_name

    installed_details = {}

    gemini_installed = []
    gemini_keys = []
    gemini_sub = os.path.join(CLI_PATH, "skills")
    if os.path.exists(gemini_sub) and os.path.isdir(gemini_sub):
        for name in os.listdir(gemini_sub):
            full_path = os.path.join(gemini_sub, name)
            if os.path.isdir(full_path):
                gemini_installed.append(name)
                ukey, rname, rpath = resolve_skill_info(name, full_path, global_meta)
                if ukey not in gemini_keys:
                    gemini_keys.append(ukey)
                installed_details[f"gemini_global:{name}"] = {
                    "name": name, "repo_name": rname, "path": rpath, "unique_key": ukey, "scope": "global", "system": "gemini"
                }
                
    claude_installed = []
    claude_keys = []
    if os.path.exists(CLAUDE_PATH) and os.path.isdir(CLAUDE_PATH):
        for name in os.listdir(CLAUDE_PATH):
            full_path = os.path.join(CLAUDE_PATH, name)
            if os.path.isdir(full_path):
                claude_installed.append(name)
                ukey, rname, rpath = resolve_skill_info(name, full_path, global_meta)
                if ukey not in claude_keys:
                    claude_keys.append(ukey)
                installed_details[f"claude_global:{name}"] = {
                    "name": name, "repo_name": rname, "path": rpath, "unique_key": ukey, "scope": "global", "system": "claude"
                }

    gemini_project = []
    gemini_project_keys = []
    claude_project = []
    claude_project_keys = []

    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        gemini_proj_dir = os.path.join(project_path, ".agents", "skills")
        if os.path.exists(gemini_proj_dir) and os.path.isdir(gemini_proj_dir):
            for name in os.listdir(gemini_proj_dir):
                full_path = os.path.join(gemini_proj_dir, name)
                if os.path.isdir(full_path):
                    gemini_project.append(name)
                    ukey, rname, rpath = resolve_skill_info(name, full_path, proj_meta)
                    if ukey not in gemini_project_keys:
                        gemini_project_keys.append(ukey)
                    installed_details[f"gemini_project:{name}"] = {
                        "name": name, "repo_name": rname, "path": rpath, "unique_key": ukey, "scope": "project", "system": "gemini"
                    }
                    
        claude_proj_dir = os.path.join(project_path, ".claude", "skills")
        if os.path.exists(claude_proj_dir) and os.path.isdir(claude_proj_dir):
            for name in os.listdir(claude_proj_dir):
                full_path = os.path.join(claude_proj_dir, name)
                if os.path.isdir(full_path):
                    claude_project.append(name)
                    ukey, rname, rpath = resolve_skill_info(name, full_path, proj_meta)
                    if ukey not in claude_project_keys:
                        claude_project_keys.append(ukey)
                    installed_details[f"claude_project:{name}"] = {
                        "name": name, "repo_name": rname, "path": rpath, "unique_key": ukey, "scope": "project", "system": "claude"
                    }

    return {
        "gemini": gemini_installed,
        "gemini_keys": gemini_keys,
        "claude": claude_installed,
        "claude_keys": claude_keys,
        "gemini_project": gemini_project,
        "gemini_project_keys": gemini_project_keys,
        "claude_project": claude_project,
        "claude_project_keys": claude_project_keys,
        "installed_details": installed_details
    }

# ==============================================================================
# MODUŁ INSTALACJI I CYKLU ŻYCIA UMIEJĘTNOŚCI (SKILL LIFECYCLE & DEPLOYMENT)
# ==============================================================================

def install_skill(name, path, repo_name, targets, project_path=None):
    """
    Realizuje wdrożenie (deployment) umiejętności do wyznaczonych środowisk agentowych.
    
    Analiza wymagań funkcjonalnych i architektonicznych (REQ-INS-01):
    1. Rozwiązanie konfliktu zasięgów (Scope Resolution):
       - Kontekst Projektowy (Project Scope): Jeśli wskazano 'project_path', instalacja następuje
         wewnątrz projektu deweloperskiego (standard '.agents/skills' dla AGY oraz '.claude/skills' dla Claude).
         Zapewnia to izolację per-projekt i możliwość commitowania skilli do repozytorium projektu.
       - Kontekst Globalny (Global Scope): W przypadku braku ścieżki projektu, skill instalowany jest
         w profilu użytkownika OS (CLI_PATH = ~/.gemini/antigravity-cli, CLAUDE_PATH = ~/.claude/skills).
    
    2. Bezpieczeństwo (Security Guardrails):
       - Weryfikacja blokad (get_repo_exclusions) zapobiega instalacji narzędzi ofensywnych/trojanów.
       - Sanityzacja starych, niespójnych struktur legacy w katalogu głównym CLI.
    
    3. Zarządzanie zmianami użytkownika (Smart 3-Way Merge):
       - Jeśli użytkownik zmodyfikował wcześniej plik SKILL.md (is_customized == True), aktualizacja
         skilla z repozytorium nie nadpisuje brutalnie jego kodu, lecz wykonuje 3-stronne scalenie
         (Base vs User-Custom vs Upstream-New) chroniąc autorskie instrukcje.
    
    4. Asynchroniczna adaptacja środowiskowa (AI OS Adapter):
       - W tle uruchamiany jest wątek adaptacyjny, tłumaczący komendy bash na PowerShell (dla Windows)
         oraz konfigurujący hooki audytowe bez blokowania wątku głównego interfejsu UI.
    """
    name = sanitize_skill_name(name)
    from backend.repositories import get_repo_exclusions
    exclusions = get_repo_exclusions(repo_name)
    parts = [p.lower() for p in (path or "").replace("\\", "/").split("/") if p]
    if any(any(ex.lower() in p for p in [name.lower()] + parts) for ex in exclusions):
        raise ValueError(f"Skill '{name}' został wykluczony ze względów bezpieczeństwa (zawiera potencjalnie złośliwe skrypty/narzędzia).")

    from backend.repositories import resolve_repo_path, ensure_repository_cloned
    repos = get_repositories()
    target_repo_info = None
    configured_path = None
    for r in repos:
        if r.get("name") == repo_name:
            target_repo_info = r
            configured_path = r.get("path")
            break
            
    resolved_repo = resolve_repo_path(repo_name, configured_path)
    if (not os.path.exists(resolved_repo) or not os.listdir(resolved_repo)) and target_repo_info and target_repo_info.get("url"):
        logger.info(f"Pobieranie repozytorium '{repo_name}' na zadanie przed instalacja skilla '{name}'...")
        ensure_repository_cloned(target_repo_info.get("url"), resolved_repo)

    clean_path_parts = [p for p in (path or "").replace("\\", "/").split("/") if p and p != "."]
    if any(p == ".." for p in clean_path_parts):
        raise PermissionError(f"Unsafe path traversal detected in skill path: {path!r}")
    src = os.path.join(resolved_repo, *clean_path_parts) if clean_path_parts else resolved_repo
    if not is_safe_subpath(src, [resolved_repo]):
        raise PermissionError(f"Access denied: source path escapes repository boundary")
    if not os.path.exists(src):
        for sub in [name, os.path.join("skills", name)]:
            cand = os.path.join(resolved_repo, sub)
            if os.path.exists(cand) and is_safe_subpath(cand, [resolved_repo]):
                src = cand
                break
    
    # Rozstrzyganie kontekstu (Projekt vs Global) i sprzątanie legacy
    is_project = bool(project_path and os.path.exists(project_path) and os.path.isdir(project_path))
    dest_legacy = None if is_project else os.path.join(CLI_PATH, name)
    
    if not os.path.exists(src):
        raise FileNotFoundError(f"Source skill folder not found: {src}")
        
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    
    # Clean up legacy folders in root CLI_PATH if they exist
    if dest_legacy and os.path.exists(dest_legacy):
        safe_remove(dest_legacy)
        
    unique_key = f"{repo_name}:{path}"
    meta_dir = os.path.join(project_path, ".agents") if is_project else CLI_PATH
    meta_path = os.path.join(meta_dir, "installed_metadata.json")
    meta = {}
    if os.path.exists(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                meta = json.load(f)
        except Exception:
            pass

    existing_entry = meta.get(unique_key) or meta.get(name) or {}
    is_customized = existing_entry.get("is_customized", False)
    user_custom_content = existing_entry.get("user_custom_content", "")
    original_base_content = existing_entry.get("original_base_content", "")

    # Helper to resolve main SKILL.md file in folder
    def get_skill_md_text(folder_path):
        if not os.path.exists(folder_path):
            return ""
        for fname in ["SKILL.md", "skill.md", "SKILL.MD"]:
            p = os.path.join(folder_path, fname)
            if os.path.exists(p):
                return Path(p).read_text(encoding="utf-8")
        if os.path.isdir(folder_path):
            for f in os.listdir(folder_path):
                if f.lower().endswith(".md"):
                    return Path(os.path.join(folder_path, f)).read_text(encoding="utf-8")
        return ""

    repo_new_content = get_skill_md_text(src)

    # Save version metadata
    version = "unknown"
    cache_path = VERSIONS_CACHE_PATH
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                cache = json.load(f)
                version = cache.get(f"{repo_name}:{path}", "unknown")
        except Exception:
            pass
            
    if version == "unknown":
        try:
            mtime = os.path.getmtime(src)
            version = datetime.date.fromtimestamp(mtime).strftime("%Y-%m-%d")
        except Exception:
            version = "1.0.0"

    engine = get_cli_engine()
    adapter_info = {
        "engine": engine,
        "available": bool(engine),
        "message": (
            f"Agent CLI '{engine}' jest dostępny w systemie. Uruchomiono asynchroniczną adaptację skilla '{name}'."
            if engine else
            f"Brak lokalnego agenta CLI (agy/claude) w systemie (PATH). Skill '{name}' zainstalowano w postaci oryginalnej (bez adaptacji AI)."
        )
    }

    merged_text = None
    if is_customized and user_custom_content:
        merged_text = three_way_merge_text(original_base_content, user_custom_content, repo_new_content)

    skill_identity = SkillIdentity.create(
        name=name,
        repo_name=repo_name,
        path=path,
        version=version,
        unique_key=unique_key
    )

    for target_key in target_list:
        adapter = get_target_adapter(target_key)
        if adapter:
            adapter.install(
                src_path=src,
                skill_name=name,
                identity=skill_identity,
                is_customized=is_customized,
                merged_md_content=merged_text,
                project_path=project_path
            )

    existing_targets = existing_entry.get("targets", [])
    combined_targets = list(set(existing_targets + target_list))
    
    meta_entry = {
        "name": name,
        "repo_name": repo_name,
        "path": path,
        "version": version,
        "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "targets": combined_targets,
        "is_customized": is_customized,
        "user_custom_content": (merged_text if merged_text is not None else user_custom_content) if is_customized else "",
        "original_base_content": repo_new_content
    }
    if is_project:
        meta_entry["project_path"] = os.path.abspath(project_path)
        
    meta[unique_key] = meta_entry
    
    paths_to_write = [meta_path]
    if is_project:
        paths_to_write.append(os.path.join(project_path, ".claude", "installed_metadata.json"))
    elif CLAUDE_PATH:
        paths_to_write.append(os.path.join(CLAUDE_PATH, "installed_metadata.json"))

    for p in set(paths_to_write):
        try:
            atomic_write_json(p, meta)
        except Exception as e:
            logger.warning("Nie udało się zapisać metadanych do %s: %s", p, e)

    return adapter_info

def uninstall_skill(name, targets, project_path=None, path=None, repo_name=None):
    name = sanitize_skill_name(name)
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]

    all_skills = load_skills()
    known_names = {s["name"] for s in all_skills}
    meta_names = {
        v.get("name") for v in get_installed_metadata(project_path=project_path).values()
        if isinstance(v, dict) and v.get("name")
    }
    exists_on_target = any(
        os.path.exists(adapter.get_skill_path(name, project_path))
        for t_key in target_list
        if (adapter := get_target_adapter(t_key)) is not None
    )
    if name not in known_names and name not in meta_names and not exists_on_target:
        logger.warning(f"Skipping uninstall for '{name}' as it is not managed by the application.")
        return

    is_project = False
    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        dest_skills = os.path.join(project_path, ".agents", "skills", name)
        dest_claude = os.path.join(project_path, ".claude", "skills", name)
        dest_legacy = None
        is_project = True
    else:
        dest_skills = os.path.join(CLI_PATH, "skills", name)
        dest_claude = os.path.join(CLAUDE_PATH, name)
        dest_legacy = os.path.join(CLI_PATH, name)
        
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    
    # Always clean up legacy folders in root CLI_PATH if they exist
    if dest_legacy and os.path.exists(dest_legacy):
        safe_remove(dest_legacy)
        
    for target_key in target_list:
        adapter = get_target_adapter(target_key)
        if adapter:
            adapter.uninstall(skill_name=name, project_path=project_path)
        
    meta_paths = []
    if is_project:
        meta_paths.append(os.path.join(project_path, ".agents", "installed_metadata.json"))
        meta_paths.append(os.path.join(project_path, ".claude", "installed_metadata.json"))
    else:
        meta_paths.append(os.path.join(CLI_PATH, "installed_metadata.json"))
        if CLAUDE_PATH:
            meta_paths.append(os.path.join(CLAUDE_PATH, "installed_metadata.json"))

    unique_key = f"{repo_name}:{path}" if (repo_name and path) else None

    for m_path in set(meta_paths):
        if os.path.exists(m_path):
            try:
                with open(m_path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                
                keys_to_process = []
                for k, entry in list(meta.items()):
                    if k == unique_key or k == name:
                        keys_to_process.append(k)
                    elif isinstance(entry, dict) and entry.get("name") == name:
                        if not repo_name or entry.get("repo_name") == repo_name:
                            keys_to_process.append(k)

                for k in set(keys_to_process):
                    if k in meta:
                        old_targets = meta[k].get("targets", ["gemini", "claude"])
                        new_targets = [t for t in old_targets if t not in target_list]
                        if not new_targets:
                            del meta[k]
                        else:
                            meta[k]["targets"] = new_targets

                atomic_write_json(m_path, meta)
            except Exception as e:
                logger.warning("Błąd aktualizacji metadanych podczas deinstalacji %s w %s: %s", name, m_path, e)

def run_skill_metadata_migration(project_path: Optional[str] = None) -> Dict[str, Any]:
    all_known_skills = load_skills()
    skill_lookup_by_name = {}
    for s in all_known_skills:
        if s["name"] not in skill_lookup_by_name:
            skill_lookup_by_name[s["name"]] = s

    global_meta_path = os.path.join(CLI_PATH, "installed_metadata.json")
    global_meta = {}
    if os.path.exists(global_meta_path):
        try:
            with open(global_meta_path, "r", encoding="utf-8") as f:
                global_meta = json.load(f)
        except Exception:
            pass

    global_skills_dirs = [os.path.join(CLI_PATH, "skills")]
    if CLAUDE_PATH:
        global_skills_dirs.append(CLAUDE_PATH)

    for gdir in global_skills_dirs:
        if os.path.exists(gdir) and os.path.isdir(gdir):
            for name in os.listdir(gdir):
                full_p = os.path.join(gdir, name)
                if os.path.isdir(full_p):
                    matched = skill_lookup_by_name.get(name, {})
                    repo_name = matched.get("repo_name", "agentic-awesome-skills")
                    path = matched.get("path", f"skills/{name}")
                    version = matched.get("version", "1.0.0")
                    key = f"{repo_name}:{path}"
                    
                    if key not in global_meta:
                        global_meta[key] = {
                            "name": name,
                            "repo_name": repo_name,
                            "path": path,
                            "version": version,
                            "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                            "targets": ["gemini", "claude"],
                            "is_customized": False,
                            "user_custom_content": "",
                            "original_base_content": ""
                        }

    global_paths = [global_meta_path]
    if CLAUDE_PATH:
        global_paths.append(os.path.join(CLAUDE_PATH, "installed_metadata.json"))

    for p in set(global_paths):
        try:
            atomic_write_json(p, global_meta)
        except Exception as e:
            logger.warning("Błąd zapisu migracji metadanych globalnych do %s: %s", p, e)

    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        proj_agents_meta = os.path.join(project_path, ".agents", "installed_metadata.json")
        proj_meta = {}
        if os.path.exists(proj_agents_meta):
            try:
                with open(proj_agents_meta, "r", encoding="utf-8") as f:
                    proj_meta = json.load(f)
            except Exception:
                pass

        proj_dirs = [
            os.path.join(project_path, ".agents", "skills"),
            os.path.join(project_path, ".claude", "skills")
        ]

        for pdir in proj_dirs:
            if os.path.exists(pdir) and os.path.isdir(pdir):
                for name in os.listdir(pdir):
                    full_p = os.path.join(pdir, name)
                    if os.path.isdir(full_p):
                        matched = skill_lookup_by_name.get(name, {})
                        repo_name = matched.get("repo_name", "agentic-awesome-skills")
                        path = matched.get("path", f"skills/{name}")
                        version = matched.get("version", "1.0.0")
                        key = f"{repo_name}:{path}"
                        
                        if key not in proj_meta:
                            proj_meta[key] = {
                                "name": name,
                                "repo_name": repo_name,
                                "path": path,
                                "version": version,
                                "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                                "targets": ["gemini", "claude"],
                                "project_path": os.path.abspath(project_path),
                                "is_customized": False,
                                "user_custom_content": "",
                                "original_base_content": ""
                            }

        proj_paths = [
            proj_agents_meta,
            os.path.join(project_path, ".claude", "installed_metadata.json")
        ]

        for p in set(proj_paths):
            try:
                atomic_write_json(p, proj_meta)
            except Exception as e:
                logger.warning("Błąd zapisu migracji metadanych projektu do %s: %s", p, e)

    meta = {}
    paths_to_check = [
        os.path.join(CLI_PATH, "installed_metadata.json")
    ]
    if CLAUDE_PATH:
        paths_to_check.append(os.path.join(CLAUDE_PATH, "installed_metadata.json"))
    if project_path and os.path.exists(project_path):
        paths_to_check.append(os.path.join(project_path, ".agents", "installed_metadata.json"))
        paths_to_check.append(os.path.join(project_path, ".claude", "installed_metadata.json"))

    for p in paths_to_check:
        if os.path.exists(p):
            try:
                with open(p, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    meta.update(data)
            except Exception:
                pass
    return meta

def get_installed_metadata(project_path: Optional[str] = None) -> Dict[str, Any]:
    meta = {}
    paths_to_check = [
        os.path.join(CLI_PATH, "installed_metadata.json")
    ]
    if CLAUDE_PATH:
        paths_to_check.append(os.path.join(CLAUDE_PATH, "installed_metadata.json"))
    if project_path and os.path.exists(project_path):
        paths_to_check.append(os.path.join(project_path, ".agents", "installed_metadata.json"))
        paths_to_check.append(os.path.join(project_path, ".claude", "installed_metadata.json"))

    for p in paths_to_check:
        if os.path.exists(p):
            try:
                with open(p, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    meta.update(data)
            except Exception:
                pass

    if not meta or not any(":" in k for k in meta.keys()):
        meta = run_skill_metadata_migration(project_path)

    return meta

def _get_allowed_skill_roots(project_path: Optional[str] = None, repos: Optional[List[Dict[str, Any]]] = None) -> List[str]:
    """Zwraca listę dozwolonych katalogów bazowych dla operacji odczytu/zapisu skilli."""
    roots = [
        REPOS_DIR,
        os.path.join(CLI_PATH, "skills"),
        os.path.join(CLI_PATH, "builtin", "skills"),
    ]
    if CLAUDE_PATH:
        roots.append(CLAUDE_PATH)
    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        roots.append(os.path.join(project_path, ".agents", "skills"))
        roots.append(os.path.join(project_path, ".claude", "skills"))
    if repos is None:
        repos = get_repositories()
    for r in repos:
        rp = r.get("path")
        if rp:
            roots.append(rp)
    return roots


def get_installed_skill_file_paths(name, path=None, repo_name=None, project_path=None):
    name = sanitize_skill_name(name)
    candidate_folders = []
    
    # 1. Project paths
    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        candidate_folders.append(os.path.join(project_path, ".agents", "skills", name))
        candidate_folders.append(os.path.join(project_path, ".claude", "skills", name))
        
    # 2. Global installed paths
    candidate_folders.append(os.path.join(CLI_PATH, "skills", name))
    candidate_folders.append(os.path.join(CLI_PATH, "builtin", "skills", name))
    if CLAUDE_PATH:
        candidate_folders.append(os.path.join(CLAUDE_PATH, name))
        
    found_files = []
    for folder in candidate_folders:
        if os.path.exists(folder) and os.path.isdir(folder):
            target = None
            for fname in ["SKILL.md", "skill.md", "SKILL.MD"]:
                t = os.path.join(folder, fname)
                if os.path.exists(t):
                    target = t
                    break
            if not target:
                for f in os.listdir(folder):
                    if f.lower().endswith(".md"):
                        target = os.path.join(folder, f)
                        break
            if target and target not in found_files:
                found_files.append(target)
                
    if found_files:
        return found_files

    # 3. Direct Repository Path Lookup
    if repo_name and path:
        repos = get_repositories()
        for r in repos:
            if r.get("name") == repo_name:
                rpath = r.get("path")
                if rpath and os.path.exists(rpath):
                    clean_parts = [p for p in str(path).replace("\\", "/").split("/") if p and p != "."]
                    if any(p == ".." for p in clean_parts):
                        raise PermissionError(f"Unsafe path traversal detected: {path!r}")
                    skill_folder = os.path.join(rpath, *clean_parts) if clean_parts else rpath
                    if not is_safe_subpath(skill_folder, [rpath]):
                        raise PermissionError("Access denied: path escapes repository boundary")
                    if os.path.exists(skill_folder):
                        for fname in ["SKILL.md", "skill.md", "SKILL.MD"]:
                            t = os.path.join(skill_folder, fname)
                            if os.path.exists(t):
                                found_files.append(t)
                                break
                        if not found_files and os.path.isdir(skill_folder):
                            for f in os.listdir(skill_folder):
                                if f.lower().endswith(".md"):
                                    found_files.append(os.path.join(skill_folder, f))
                                    break
                break

    if found_files:
        return found_files

    # 4. Fallback search across all repository folders
    repos = get_repositories()
    clean_name = name.lower().replace("-", "_")
    for r in repos:
        rpath = r.get("path")
        if not rpath or not os.path.exists(rpath):
            continue
        for root, dirs, files in os.walk(rpath):
            dirs[:] = [d for d in dirs if d not in ['.git', '.claude', '.gemini', 'node_modules', 'venv', '__pycache__']]
            folder_name = os.path.basename(root).lower().replace("-", "_")
            if folder_name == clean_name:
                for fname in ["SKILL.md", "skill.md", "SKILL.MD"]:
                    t = os.path.join(root, fname)
                    if os.path.exists(t):
                        found_files.append(t)
                        break
                if not found_files:
                    for f in files:
                        if f.lower().endswith(".md"):
                            found_files.append(os.path.join(root, f))
                            break
                if found_files:
                    break
        if found_files:
            break
            
    return found_files

def read_installed_skill_content(
    name: str, 
    path: Optional[str] = None, 
    repo_name: Optional[str] = None, 
    project_path: Optional[str] = None
) -> Dict[str, Any]:
    paths = get_installed_skill_file_paths(name, path, repo_name, project_path)
    if not paths:
        raise FileNotFoundError(f"Nie znaleziono pliku SKILL.md dla skilla '{name}'.")
        
    target_path = paths[0]
    content = Path(target_path).read_text(encoding="utf-8")
        
    return {
        "name": name,
        "path": target_path,
        "all_paths": paths,
        "content": content
    }

def save_installed_skill_content(
    name: str, 
    content: str, 
    path: Optional[str] = None, 
    repo_name: Optional[str] = None, 
    project_path: Optional[str] = None
) -> Dict[str, Any]:
    name = sanitize_skill_name(name)
    paths = get_installed_skill_file_paths(name, path, repo_name, project_path)
    if not paths:
        raise FileNotFoundError(f"Nie znaleziono pliku SKILL.md dla skilla '{name}'.")

    allowed_roots = _get_allowed_skill_roots(project_path)
    for p in paths:
        if not is_safe_subpath(p, allowed_roots):
            raise PermissionError(f"Access denied: cannot write outside allowed skill directories ({p})")
        target = Path(p)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")

    # Update installed metadata to record customization
    meta_dir = os.path.join(project_path, ".agents") if (project_path and os.path.exists(project_path)) else CLI_PATH
    meta_path = os.path.join(meta_dir, "installed_metadata.json")
    meta = {}
    if os.path.exists(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                meta = json.load(f)
        except Exception:
            pass

    unique_key = f"{repo_name}:{path}" if (repo_name and path) else name
    entry = meta.get(unique_key) or meta.get(name) or {}
    entry["name"] = name
    if repo_name: entry["repo_name"] = repo_name
    if path: entry["path"] = path
    entry["is_customized"] = True
    entry["user_custom_content"] = content
    if "original_base_content" not in entry:
        entry["original_base_content"] = content

    meta[unique_key] = entry

    paths_to_write = [meta_path]
    if CLAUDE_PATH:
        paths_to_write.append(os.path.join(CLAUDE_PATH, "installed_metadata.json"))

    for p in set(paths_to_write):
        try:
            atomic_write_json(p, meta)
        except Exception as e:
            logger.warning("Nie udało się zapisać metadanych do %s: %s", p, e)
            
    return {
        "status": "success",
        "updated_files": paths
    }

def create_custom_skill(
    name: str,
    description: str,
    category: str = "Programowanie",
    triggers: str = "",
    instructions: str = "",
    targets: str = "gemini,claude",
    project_path: Optional[str] = None
) -> Dict[str, Any]:
    safe_name = re.sub(r"[^a-zA-Z0-9_-]", "-", name.strip().lower()).strip("-")
    if not safe_name:
        raise ValueError("Nazwa skilla zawiera wyłącznie niedozwolone znaki.")

    skill_content = f"""---
name: {safe_name}
description: {description.strip()}
category: {category.strip()}
---

# {safe_name}

{instructions.strip()}

## Kiedy używać (Triggery)
{triggers.strip() if triggers.strip() else 'Użyj tego skilla, gdy zadanie wymaga instrukcji zdefiniowanych powyżej.'}
"""

    created_paths = []
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    is_project = bool(project_path and os.path.exists(project_path) and os.path.isdir(project_path))
    identity = {
        "name": safe_name,
        "repo_name": "custom-created",
        "path": safe_name,
        "unique_key": f"custom-created:{safe_name}",
        "version": "1.0.0",
        "is_custom_created": True
    }

    for t_key in target_list:
        adapter = get_target_adapter(t_key)
        if not adapter:
            continue
        dest_dir = Path(adapter.get_skill_path(safe_name, project_path if is_project else None))
        dest_dir.mkdir(parents=True, exist_ok=True)
        (dest_dir / "SKILL.md").write_text(skill_content, encoding="utf-8")
        (dest_dir / ".skill-identity.json").write_text(json.dumps(identity, indent=2, ensure_ascii=False), encoding="utf-8")
        created_paths.append(str(dest_dir))

    # Zarejestruj własnego skilla w installed_metadata.json, aby można go było śledzić i odinstalować
    meta_dir = os.path.join(project_path, ".agents") if is_project else CLI_PATH
    meta_path = os.path.join(meta_dir, "installed_metadata.json")
    meta = {}
    if os.path.exists(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                meta = json.load(f)
        except Exception:
            pass
    meta[f"custom-created:{safe_name}"] = {
        "name": safe_name,
        "repo_name": "custom-created",
        "path": safe_name,
        "version": "1.0.0",
        "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "targets": target_list,
        "is_custom_created": True,
        "is_customized": True,
        "user_custom_content": skill_content,
        "original_base_content": skill_content
    }
    try:
        atomic_write_json(meta_path, meta)
    except Exception as e:
        logger.warning("Nie udało się zapisać metadanych dla custom skill: %s", e)

    invalidate_skills_cache()
    return {
        "status": "success",
        "name": safe_name,
        "paths": created_paths,
        "message": f"Skill '{safe_name}' został pomyślnie utworzony i zarejestrowany."
    }

def resolve_skill_source_dir(
    name: str,
    path: Optional[str] = None,
    repo_name: Optional[str] = None,
    project_path: Optional[str] = None
) -> Tuple[str, bool]:
    """
    Rozwiązuje ścieżkę do katalogu lub pliku źródłowego skilla.
    Zwraca krotkę (ścieżka_do_katalogu_lub_pliku, czy_to_pojedynczy_plik).
    """
    name = sanitize_skill_name(name)
    from backend.repositories import resolve_repo_path, ensure_repository_cloned
    repos = get_repositories()
    allowed_roots = _get_allowed_skill_roots(project_path, repos)

    # 1. Sprawdź, czy 'path' to bezpośrednia bezwzględna ścieżka na dysku (TYLKO w dozwolonych katalogach)
    if path and os.path.isabs(path):
        norm_p = os.path.abspath(path)
        if not is_safe_subpath(norm_p, allowed_roots):
            raise PermissionError(f"Access denied: path outside allowed skill directories ({path!r})")
        if os.path.isdir(norm_p):
            return (norm_p, False)
        elif os.path.isfile(norm_p):
            return (norm_p, True)

    # 2. Jeśli podano repo_name, szukaj w tym konkretnym repozytorium
    if repo_name:
        for r in repos:
            if r.get("name") == repo_name:
                r_dir = resolve_repo_path(repo_name, r.get("path"))
                if (not os.path.exists(r_dir) or not os.listdir(r_dir)) and r.get("url"):
                    ensure_repository_cloned(r.get("url"), r_dir)

                # Sprawdź podkatalogi: podaną ścieżkę, nazwę skilla, skills/nazwa
                for sub in [
                    (path if path and path != "." else ""),
                    name,
                    os.path.join("skills", name),
                    os.path.join("skills", path) if path and path != "." else ""
                ]:
                    if not sub:
                        continue
                    clean_parts = [p for p in sub.replace("\\", "/").split("/") if p and p != "."]
                    if any(p == ".." for p in clean_parts):
                        raise PermissionError(f"Unsafe path traversal detected: {sub!r}")
                    candidate = os.path.join(r_dir, *clean_parts) if clean_parts else r_dir
                    if not is_safe_subpath(candidate, [r_dir]):
                        raise PermissionError("Access denied: path escapes repository boundary")
                    if os.path.isdir(candidate):
                        return (candidate, False)
                    if os.path.isfile(candidate):
                        return (candidate, True)

                # Jeśli skill jest w katalogu głównym repozytorium
                if (path == "." or not path) and os.path.isdir(r_dir):
                    return (r_dir, False)

    # 3. Sprawdź zainstalowane skille
    installed_paths = get_installed_skill_file_paths(name, path, repo_name, project_path)
    if installed_paths:
        fpath = installed_paths[0]
        skill_d = os.path.dirname(fpath)
        repo_paths = [r.get("path") for r in repos if r.get("path")]
        if os.path.isfile(fpath) and skill_d in repo_paths:
            return (fpath, True)
        return (skill_d, False)

    # 4. Przeszukaj pozostałe repozytoria TYLKO jeśli nie podano konkretnego repo_name
    if not repo_name:
        for r in repos:
            r_dir = resolve_repo_path(r.get("name"), r.get("path"))
            if not r_dir or not os.path.exists(r_dir):
                continue
            for sub in [name, os.path.join("skills", name)]:
                cand = os.path.join(r_dir, sub)
                if os.path.isdir(cand):
                    return (cand, False)
                if os.path.isfile(cand):
                    return (cand, True)

    raise FileNotFoundError(f"Nie znaleziono skilla '{name}' w repozytorium '{repo_name}'.")

def get_skill_bundle_data(
    name: str,
    path: Optional[str] = None,
    repo_name: Optional[str] = None,
    project_path: Optional[str] = None
) -> Dict[str, Any]:
    """Zwraca kompletną paczkę plików skilla do instalacji bezpośredniej przez przeglądarkę (Web File System Access API)."""
    import base64
    source_target, is_single_file = resolve_skill_source_dir(name, path, repo_name, project_path)
    
    files = []
    if is_single_file:
        content = Path(source_target).read_text(encoding="utf-8", errors="replace")
        files.append({"path": "SKILL.md", "content": content, "is_binary": False})
    else:
        # Jeśli wewnątrz katalogu głównego znajduje się bezpośredni podkatalog skilla, zawęź do niego
        for cand_sub in [name, os.path.join("skills", name)]:
            sub_p = os.path.join(source_target, cand_sub)
            if os.path.isdir(sub_p) and any(os.path.exists(os.path.join(sub_p, f)) for f in ["SKILL.md", "skill.md"]):
                source_target = sub_p
                break

        ignored_dirs = {
            '.git', '.github', '.claude', '.gemini', 'node_modules', 'venv', 
            '__pycache__', 'cloned_repos', '.idea', '.vscode', 'dist', 'build', 
            'target', 'bin', 'obj', '.agent', '.agents'
        }
        ignored_exts = {
            '.blend', '.fbx', '.obj', '.gltf', '.glb', '.bin', '.exe', '.dll', 
            '.so', '.dylib', '.zip', '.tar', '.gz', '.7z', '.mp4', '.mp3', 
            '.mov', '.iso', '.dat', '.db', '.sqlite', '.sqlite3'
        }

        for root, dirs, filenames in os.walk(source_target):
            dirs[:] = [d for d in dirs if d not in ignored_dirs and not d.startswith('.')]
            for fname in filenames:
                if fname.startswith('.') and fname != '.skill-identity.json':
                    continue
                ext = os.path.splitext(fname)[1].lower()
                if ext in ignored_exts:
                    continue
                full_path = os.path.join(root, fname)
                try:
                    # Limit rozmiaru pojedynczego pliku do 1MB (ochrona przed pamięciożernymi payloadami)
                    if os.path.getsize(full_path) > 1024 * 1024:
                        continue
                except OSError:
                    continue
                rel_path = os.path.relpath(full_path, start=source_target).replace("\\", "/")
                try:
                    with open(full_path, "r", encoding="utf-8") as f:
                        content = f.read()
                        files.append({"path": rel_path, "content": content, "is_binary": False})
                except UnicodeDecodeError:
                    try:
                        with open(full_path, "rb") as f:
                            b64_content = base64.b64encode(f.read()).decode("ascii")
                            files.append({"path": rel_path, "content": b64_content, "is_binary": True})
                    except Exception:
                        pass

    return {
        "name": name,
        "repo_name": repo_name,
        "files": files
    }

def get_skill_zip_bytes(
    name: str,
    path: Optional[str] = None,
    repo_name: Optional[str] = None,
    project_path: Optional[str] = None
) -> bytes:
    """Tworzy archiwum ZIP w pamięci RAM zawierające pełną strukturę katalogów skilla."""
    import io
    import zipfile
    source_target, is_single_file = resolve_skill_source_dir(name, path, repo_name, project_path)
    
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        if is_single_file:
            zf.write(source_target, arcname=f"{name}/SKILL.md")
        else:
            for root, dirs, filenames in os.walk(source_target):
                dirs[:] = [d for d in dirs if d not in ['.git', '.claude', '.gemini', 'node_modules', 'venv', '__pycache__']]
                for fname in filenames:
                    full_path = os.path.join(root, fname)
                    rel_path = os.path.relpath(full_path, start=source_target)
                    zf.write(full_path, arcname=f"{name}/{rel_path}")
    buf.seek(0)
    return buf.getvalue()

