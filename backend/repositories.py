from __future__ import annotations
import os
import sys
import json
import subprocess
import datetime
import threading
import urllib.request
import zipfile
import io
import shutil
import logging
import re
import time
from typing import List, Dict, Optional, Union, Tuple, Any
from backend.config import (
    BASE_DIR, REPO_PATH, REPOS_CONFIG_PATH, REPOS_DIR, 
    VERSIONS_CACHE_PATH, STARS_CACHE_PATH, CREATE_NO_WINDOW,
    safe_remove, get_resource_path, atomic_write_json
)

logger = logging.getLogger(__name__)

_REPOS_LOCK = threading.RLock()
_STARS_CACHE_LOCK = threading.Lock()


def get_github_repo_stars(owner: str, repo: str) -> Optional[int]:
    """Pobiera liczbę gwiazdek repozytorium z GitHub API z obsługą Rate Limit i opcjonalnego GITHUB_TOKEN."""
    if not owner or not repo:
        return None
    api_url = f"https://api.github.com/repos/{owner}/{repo}"
    headers = {"User-Agent": "AgentsSkillsManager"}
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token.strip()}"
    req = urllib.request.Request(api_url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                return data.get("stargazers_count")
    except urllib.error.HTTPError as e:
        if e.code == 403:
            return None
    except Exception:
        pass
    return None

def load_stars_cache() -> dict:
    if os.path.exists(STARS_CACHE_PATH):
        try:
            with open(STARS_CACHE_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}

def save_stars_cache(cache: dict):
    try:
        atomic_write_json(STARS_CACHE_PATH, cache)
    except Exception:
        pass

def get_cached_stars_for_repo(url: str) -> int:
    owner, repo_name = parse_github_repo_info(url)
    if not owner or not repo_name:
        return 0
    key = f"{owner}/{repo_name}".lower()
    with _STARS_CACHE_LOCK:
        cache = load_stars_cache()
    item = cache.get(key)
    if item and isinstance(item, dict):
        return item.get("stars", 0)
    elif isinstance(item, int):
        return item
    return 0


def refresh_repository_stars(url: str, force: bool = True) -> Optional[int]:
    """Odświeża liczbę gwiazdek GitHub dla pojedynczego repozytorium i zapisuje atomowo do stars_cache.json (REQ-REPO-STARS-01)."""
    owner, repo_name = parse_github_repo_info(url)
    if not owner or not repo_name:
        return None
    key = f"{owner}/{repo_name}".lower()
    now_ts = datetime.datetime.now().timestamp()

    if not force:
        with _STARS_CACHE_LOCK:
            cache = load_stars_cache()
        cached = cache.get(key)
        if cached and isinstance(cached, dict):
            last_ts = cached.get("updated_ts", 0)
            if now_ts - last_ts < 43200 and cached.get("stars") is not None:
                return cached.get("stars")

    stars = get_github_repo_stars(owner, repo_name)
    if stars is not None:
        with _STARS_CACHE_LOCK:
            cache = load_stars_cache()
            cache[key] = {
                "stars": stars,
                "updated_ts": now_ts,
                "updated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            }
            save_stars_cache(cache)
    return stars


def fetch_all_repositories_stars(force: bool = False):
    """Pobiera w tle i aktualizuje gwiazdki dla wszystkich repozytoriów, unieważniając cache skilli przy zmianie."""
    repos = get_repositories()
    with _STARS_CACHE_LOCK:
        cache = load_stars_cache()
    now_ts = datetime.datetime.now().timestamp()
    updated = False

    for r in repos:
        url = r.get("url")
        owner, repo_name = parse_github_repo_info(url)
        if not owner or not repo_name:
            continue
        key = f"{owner}/{repo_name}".lower()
        cached = cache.get(key)

        # TTL 12 hours (43200s) unless force=True
        if not force and cached and isinstance(cached, dict):
            last_ts = cached.get("updated_ts", 0)
            if now_ts - last_ts < 43200 and cached.get("stars") is not None:
                continue

        stars = get_github_repo_stars(owner, repo_name)
        if stars is not None:
            cache[key] = {
                "stars": stars,
                "updated_ts": now_ts,
                "updated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            }
            updated = True

    if updated:
        with _STARS_CACHE_LOCK:
            save_stars_cache(cache)
        try:
            from backend.skills import invalidate_skills_cache
            invalidate_skills_cache()
        except Exception:
            pass

def is_git_available():
    try:
        res = subprocess.run(["git", "--version"], capture_output=True, text=True, creationflags=CREATE_NO_WINDOW)
        return res.returncode == 0
    except Exception:
        return False

def parse_github_repo_info(url):
    if not url:
        return None, None
    clean_url = url.strip().rstrip("/").replace(".git", "")
    parts = clean_url.split("/")
    if len(parts) >= 2 and "github.com" in clean_url:
        return parts[-2], parts[-1]
    return None, None

def get_remote_github_commit_sha(owner, repo):
    for branch in ["main", "master", "HEAD"]:
        api_url = f"https://api.github.com/repos/{owner}/{repo}/commits/{branch}"
        req = urllib.request.Request(api_url, headers={"User-Agent": "AgentsSkillsManager"})
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode("utf-8"))
                    sha = data.get("sha")
                    if sha:
                        return sha, branch
        except Exception:
            continue
    return None, None

_REPO_COMMIT_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_REPO_COMMIT_CACHE_LOCK = threading.Lock()

def invalidate_repo_commit_cache(repo_path: Optional[str] = None):
    """Czyści pamięć podręczną commitów dla danego repozytorium lub wszystkich."""
    with _REPO_COMMIT_CACHE_LOCK:
        if repo_path:
            _REPO_COMMIT_CACHE.pop(repo_path, None)
        else:
            _REPO_COMMIT_CACHE.clear()

def get_repo_last_commit(repo_path: str) -> Optional[Dict[str, Any]]:
    """Pobiera informacje o ostatnim commicie dla sklonowanego repozytorium z pamięcią podręczną."""
    if not repo_path or not os.path.exists(repo_path):
        return None

    now = time.time()
    with _REPO_COMMIT_CACHE_LOCK:
        cached = _REPO_COMMIT_CACHE.get(repo_path)
    if cached and (now - cached[0] < 60.0):
        return cached[1]

    git_dir = os.path.join(repo_path, ".git")
    if os.path.exists(git_dir) and is_git_available():
        try:
            res = subprocess.run(
                ["git", "log", "-1", "--format=%cI|%cr|%h|%s"],
                cwd=repo_path,
                capture_output=True,
                text=True,
                timeout=4,
                creationflags=CREATE_NO_WINDOW
            )
            if res.returncode == 0 and res.stdout.strip():
                parts = res.stdout.strip().split("|", 3)
                if len(parts) >= 4:
                    data = {
                        "date": parts[0],
                        "relative": parts[1],
                        "hash": parts[2],
                        "message": parts[3]
                    }
                    with _REPO_COMMIT_CACHE_LOCK:
                        _REPO_COMMIT_CACHE[repo_path] = (now, data)
                    return data
        except Exception:
            pass

    # Fallback: repo_info.json (dla repozytoriów pobranych jako archiwum ZIP)
    info_file = os.path.join(repo_path, "repo_info.json")
    if os.path.exists(info_file):
        try:
            with open(info_file, "r", encoding="utf-8") as f:
                info = json.load(f)
                sha = info.get("commit_sha", "")
                date_str = info.get("updated_at", "")
                if sha or date_str:
                    data = {
                        "date": date_str or "",
                        "relative": "",
                        "hash": sha[:7] if sha else "",
                        "message": info.get("message", "Aktualizacja z GitHub")
                    }
                    with _REPO_COMMIT_CACHE_LOCK:
                        _REPO_COMMIT_CACHE[repo_path] = (now, data)
                    return data
        except Exception:
            pass

    # Fallback: czas modyfikacji katalogu
    try:
        mtime = os.path.getmtime(repo_path)
        mtime_dt = datetime.datetime.fromtimestamp(mtime)
        data = {
            "date": mtime_dt.isoformat(),
            "relative": mtime_dt.strftime("%Y-%m-%d"),
            "hash": "local",
            "message": "Pobrane lokalnie"
        }
        with _REPO_COMMIT_CACHE_LOCK:
            _REPO_COMMIT_CACHE[repo_path] = (now, data)
        return data
    except Exception:
        pass

    return None

# ==============================================================================
# SEKCJA BEZPIECZEŃSTWA: WYKLUCZENIA ZASOBÓW (SECURITY & ATTACK SURFACE REDUCTION)
#
# Kontekst analityczny (Wymaganie REQ-SEC-01):
# Repozytorium 'agentic-awesome-skills' (oraz jego forki) zawiera katalog 'pentest-tools'
# z ofensywnymi skryptami penetracyjnymi (POC exploitów, generatory payloadów).
# Narzędzia antywirusowe (Windows Defender, EDR) na stacjach deweloperskich blokują
# cały proces klonowania lub poddają pliki kwarantannie, uniemożliwiając pracę.
#
# Decyzja architektoniczna:
# Wykluczenie katalogu 'pentest-tools' na najniższym możliwym poziomie (przed zapisem na dysk).
# W tym celu zaimplementowano dwupoziomowy mechanizm obronny (Defense-in-Depth):
# 1. Na poziomie Git: 'git sparse-checkout' w połączeniu z filtrem blobów ('--filter=blob:none'),
#    co sprawia, że pliki ze złośliwymi sygnaturami w ogóle nie są pobierane z sieci.
# 2. Na poziomie archiwum ZIP (fallback): filtr pomijający pliki w strumieniu ZipFile,
#    zabezpieczający przed zapisem na dysk w środowiskach bez klienta Git.
# ==============================================================================

REPO_EXCLUDED_PATTERNS = {
    "agentic-awesome-skills": ["pentest-tools", "attack-chain", "evasion-cheatsheet"],
    "https://github.com/sickn33/agentic-awesome-skills.git": ["pentest-tools", "attack-chain", "evasion-cheatsheet"],
    "https://github.com/sickn33/agentic-awesome-skills": ["pentest-tools", "attack-chain", "evasion-cheatsheet"],
    "davila7-skills": ["jev-vercel-sandbox"],
    "https://github.com/davila7/claude-code-templates.git": ["jev-vercel-sandbox"],
    "https://github.com/davila7/claude-code-templates": ["jev-vercel-sandbox"],
    "davila7": ["jev-vercel-sandbox"],
}

def get_repo_exclusions(url_or_name: str) -> List[str]:
    """
    Identyfikator reguł wykluczeń na podstawie metadanych repozytorium.
    
    Analiza przepływu:
    Parametr wejściowy 'url_or_name' jest normalizowany do małych liter w celu eliminacji
    podatności na ominięcie filtra poprzez zróżnicowaną wielkość znaków (np. 'SickN33').
    Zwraca listę zdefiniowanych wzorców katalogów podlegających bezwzględnej blokadzie.
    """
    if not url_or_name:
        return []
    url_lower = str(url_or_name).lower().strip()
    for key, exclusions in REPO_EXCLUDED_PATTERNS.items():
        if key.lower() in url_lower:
            return list(exclusions)
    # Reguła heurystyczna: zabezpieczenie dla forków i alternatywnych URL-i repozytorium
    if "agentic-awesome-skills" in url_lower or "sickn33" in url_lower:
        return ["pentest-tools", "attack-chain", "evasion-cheatsheet"]
    if "claude-code-templates" in url_lower or "davila7" in url_lower:
        return ["jev-vercel-sandbox"]
    return []

def apply_repo_exclusions_if_needed(repo_path: str, url_or_name: str):
    """
    Procedura hardeningowa dla istniejących repozytoriów Git na dysku.
    
    Uzasadnienie projektowe:
    W przypadku gdy użytkownik posiadał już wcześniej sklonowane repozytorium (przed
    wprowadzeniem reguły REQ-SEC-01), ta funkcja doprowadza stan repozytorium do zgodności:
    a) Inicjalizuje i wymusza konfigurację sparse-checkout (tryb no-cone dla obsługi masek wielopoziomowych).
    b) Definiuje maski wykluczające (!**/pentest-tools/**) dla wszystkich podkatalogów i pluginów.
    c) Dokonuje checkoutu czyszczącego drzewo robocze bez pobierania wykluczonych plików.
    d) Fizycznie usuwa ewentualne pozostałości z dysku w celach audytowych.
    """
    exclusions = get_repo_exclusions(url_or_name)
    if not exclusions or not repo_path or not os.path.exists(repo_path):
        return

    # Krok 1: Weryfikacja obecności metadanych Git (.git) i narzędzia w środowisku
    git_dir = os.path.join(repo_path, ".git")
    if is_git_available() and os.path.exists(git_dir):
        try:
            git_env = os.environ.copy()
            git_env["GIT_TERMINAL_PROMPT"] = "0"  # Ochrona przed zawieszeniem procesu na monitach autoryzacji
            
            # Inicjalizacja trybu no-cone pozwalającego na definiowanie negatywnych wzorców glob
            subprocess.run(
                ["git", "sparse-checkout", "init", "--no-cone"],
                cwd=repo_path,
                capture_output=True,
                text=True,
                env=git_env,
                timeout=30,
                creationflags=CREATE_NO_WINDOW
            )
            
            # Budowa reguł sparse-checkout: dozwolone wszystko oprócz zdefiniowanych wykluczeń
            patterns = ["/*"]
            for ex in exclusions:
                patterns.extend([
                    f"!**/{ex}/**", f"!{ex}/**", f"!**/{ex}",
                    f"!**/*{ex}*/**", f"!**/*{ex}*"
                ])
                
            subprocess.run(
                ["git", "sparse-checkout", "set"] + patterns,
                cwd=repo_path,
                capture_output=True,
                text=True,
                env=git_env,
                timeout=60,
                creationflags=CREATE_NO_WINDOW
            )
            
            # Wymuszenie aktualizacji indeksu roboczego i reaplikacji filtrów
            subprocess.run(
                ["git", "checkout"],
                cwd=repo_path,
                capture_output=True,
                text=True,
                env=git_env,
                timeout=60,
                creationflags=CREATE_NO_WINDOW
            )
            subprocess.run(
                ["git", "sparse-checkout", "reapply"],
                cwd=repo_path,
                capture_output=True,
                text=True,
                env=git_env,
                timeout=30,
                creationflags=CREATE_NO_WINDOW
            )
        except Exception as e:
            logger.warning(f"Błąd konfiguracji sparse-checkout dla {repo_path}: {e}")

    # Krok 2: Fizyczne oczyszczenie drzewa katalogów (sanityzacja systemu plików)
    for ex in exclusions:
        ex_lower = ex.lower()
        for root, dirs, files in os.walk(repo_path, topdown=False):
            for d in list(dirs):
                if ex_lower == d.lower() or ex_lower in d.lower():
                    target_dir = os.path.join(root, d)
                    try:
                        safe_remove(target_dir)
                    except Exception as e:
                        logger.warning(f"Nie udało się usunąć wykluczonego folderu {target_dir}: {e}")
            for f in list(files):
                if ex_lower == f.lower() or ex_lower in f.lower():
                    target_file = os.path.join(root, f)
                    try:
                        safe_remove(target_file)
                    except Exception as e:
                        logger.warning(f"Nie udało się usunąć wykluczonego pliku {target_file}: {e}")

def clone_repository_with_exclusions(url: str, repo_dest: str, exclusions: Optional[List[str]] = None) -> bool:
    """
    Wykonuje bezpieczne klonowanie repozytorium z filtrowaniem obiektów Git.
    
    Architektura operacji:
    Tradycyjne 'git clone' pobiera wszystkie obiekty i od razu zapisuje je na dysku,
    co wyzwala natychmiastową blokadę antywirusową.
    Rozwiązanie analityczne:
    1. 'git clone --filter=blob:none --no-checkout': pobiera wyłącznie strukturę commitów i drzew,
       bez ściągania ciał plików (blobów) z serwera.
    2. 'git sparse-checkout set': aplikuje reguły negatywne, zanim jakikolwiek plik zostanie zapisany.
    3. 'git checkout': pobiera z sieci i tworzy na dysku TYLKO dozwolone pliki, całkowicie omijając
       pobieranie złośliwego oprogramowania przez łącze sieciowe.
    """
    git_env = os.environ.copy()
    git_env["GIT_TERMINAL_PROMPT"] = "0"
    if not exclusions:
        try:
            res = subprocess.run(["git", "clone", url, repo_dest], capture_output=True, text=True, env=git_env, timeout=120, creationflags=CREATE_NO_WINDOW)
            return res.returncode == 0
        except Exception:
            return False

    try:
        # Próba 1: Klonowanie zoptymalizowane z filtrowaniem blobów (Blobless Clone)
        res = subprocess.run(
            ["git", "clone", "--filter=blob:none", "--no-checkout", url, repo_dest],
            capture_output=True,
            text=True,
            env=git_env,
            timeout=120,
            creationflags=CREATE_NO_WINDOW
        )
        if res.returncode != 0:
            if os.path.exists(repo_dest):
                safe_remove(repo_dest)
            res = subprocess.run(
                ["git", "clone", "--no-checkout", url, repo_dest],
                capture_output=True,
                text=True,
                env=git_env,
                timeout=120,
                creationflags=CREATE_NO_WINDOW
            )
            if res.returncode != 0:
                return False

        subprocess.run(
            ["git", "sparse-checkout", "init", "--no-cone"],
            cwd=repo_dest,
            capture_output=True,
            text=True,
            env=git_env,
            timeout=15,
            creationflags=CREATE_NO_WINDOW
        )
        patterns = ["/*"]
        for ex in exclusions:
            patterns.extend([
                f"!**/{ex}/**", f"!{ex}/**", f"!**/{ex}",
                f"!**/*{ex}*/**", f"!**/*{ex}*"
            ])
        subprocess.run(
            ["git", "sparse-checkout", "set"] + patterns,
            cwd=repo_dest,
            capture_output=True,
            text=True,
            env=git_env,
            timeout=15,
            creationflags=CREATE_NO_WINDOW
        )
        res_co = subprocess.run(
            ["git", "checkout"],
            cwd=repo_dest,
            capture_output=True,
            text=True,
            env=git_env,
            timeout=30,
            creationflags=CREATE_NO_WINDOW
        )

        for ex in exclusions:
            ex_lower = ex.lower()
            for root, dirs, files in os.walk(repo_dest, topdown=False):
                for d in list(dirs):
                    if ex_lower == d.lower() or ex_lower in d.lower():
                        safe_remove(os.path.join(root, d))
                for f in list(files):
                    if ex_lower == f.lower() or ex_lower in f.lower():
                        safe_remove(os.path.join(root, f))

        return res_co.returncode == 0
    except Exception:
        return False

def download_and_extract_github_zip(owner, repo, repo_path, branch="main"):
    """
    Mechanizm awaryjny (Fallback Strategy): Bezpośrednie pobranie archiwum repozytorium przez HTTP/ZIP.
    
    Uzasadnienie biznesowe i operacyjne:
    W środowiskach korporacyjnych lub na ograniczonych maszynach użytkownik może nie mieć
    zainstalowanego klienta 'git' lub porty Git/SSH (9418/22) mogą być zablokowane na zaporze ogniowej.
    Ta funkcja pobiera repozytorium przez standardowy port HTTPS (443) bezpośrednio z API GitHub.
    
    Zabezpieczenia aplikacyjne:
    1. Zip-Slip Attack Prevention: Rygorystyczna walidacja ścieżek kanonicznych (os.path.realpath),
       uniemożliwiająca zapis plików poza docelowy katalog repozytorium przez zmanipulowane archiwa ('../').
    2. Filtr strumieniowy wykluczeń: Pomijanie wykluczonych katalogów (np. 'pentest-tools')
       bezpośrednio w pamięci RAM przed zapisem pliku na fizycznym dysku stacji roboczej.
    """
    zip_url = f"https://github.com/{owner}/{repo}/archive/refs/heads/{branch}.zip"
    req = urllib.request.Request(zip_url, headers={"User-Agent": "AgentsSkillsManager"})
    
    zip_bytes = None
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            zip_bytes = resp.read()
    except Exception:
        # Fallback dla repozytoriów z domyślną gałęzią 'master' lub HEAD
        zip_url = f"https://github.com/{owner}/{repo}/archive/HEAD.zip"
        req = urllib.request.Request(zip_url, headers={"User-Agent": "AgentsSkillsManager"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            zip_bytes = resp.read()

    if not zip_bytes:
        raise RuntimeError(f"Błąd pobierania archiwum ZIP dla repozytorium {owner}/{repo}.")

    os.makedirs(repo_path, exist_ok=True)

    exclusions = get_repo_exclusions(f"{owner}/{repo}")
    canonical_repo = os.path.realpath(repo_path)
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        namelist = zf.namelist()
        if not namelist:
            raise RuntimeError("Pobrane archiwum ZIP jest puste.")
            
        root_dir = namelist[0].split("/")[0] + "/"

        for member in zf.infolist():
            if not member.filename.startswith(root_dir):
                continue
            rel_path = member.filename[len(root_dir):]
            if not rel_path:
                continue

            # Ochrona przed wykluczonymi/złośliwymi folderami (np. pentest-tools, attack-chain, jev-vercel-sandbox)
            if exclusions:
                parts = [p.lower() for p in rel_path.replace("\\", "/").split("/") if p]
                if any(any(ex.lower() in p for p in parts) for ex in exclusions):
                    continue
                
            target_path = os.path.join(repo_path, rel_path)
            canonical_target = os.path.realpath(target_path)
            if not (canonical_target == canonical_repo or canonical_target.startswith(canonical_repo + os.sep)):
                continue  # Ochrona przed atakiem Zip-Slip
                
            if member.is_dir():
                os.makedirs(target_path, exist_ok=True)
            else:
                os.makedirs(os.path.dirname(target_path), exist_ok=True)
                with zf.open(member) as source, open(target_path, "wb") as target:
                    shutil.copyfileobj(source, target)

from backend.security_scanner import (
    ACTIVE_SCANS, ACTIVE_SCANS_LOCK,
    is_repo_scanning, write_initial_scan_status,
    check_skill_vulnerabilities, run_snyk_scan
)

from backend.config import (
    BASE_DIR, REPO_PATH, REPOS_CONFIG_PATH, REPOS_DIR, 
    VERSIONS_CACHE_PATH, STARS_CACHE_PATH, CREATE_NO_WINDOW, get_resource_path, safe_remove
)

DEFAULT_REPOSITORIES = [
    {
        "name": "agentic-awesome-skills",
        "url": "https://github.com/sickn33/agentic-awesome-skills.git",
        "path": "cloned_repos/agentic-awesome-skills",
        "is_default": True
    },
    {
        "name": "caveman-skills",
        "url": "https://github.com/JuliusBrussee/skills.git",
        "path": "cloned_repos/JuliusBrussee-caveman"
    },
    {
        "name": "taste-skills",
        "url": "https://github.com/Leonxlnx/taste-skill.git",
        "path": "cloned_repos/taste-skill"
    },
    {
        "name": "antrophics-oficial-skills",
        "url": "https://github.com/anthropics/skills.git",
        "path": "cloned_repos/antrophics_oficial"
    },
    {
        "name": "ui-ux-pro-max-skills",
        "url": "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill",
        "path": "cloned_repos/ui-ux-pro-max-skill"
    },
    {
        "name": "mattpocock-skills",
        "url": "https://github.com/mattpocock/skills.git",
        "path": "cloned_repos/mattpocock-skills"
    },
    {
        "name": "obra-superpowers-skills",
        "url": "https://github.com/obra/superpowers.git",
        "path": "cloned_repos/obra-superpowers-skills"
    },
    {
        "name": "coreyhaines31-marketing-skills",
        "url": "https://github.com/coreyhaines31/marketingskills.git",
        "path": "cloned_repos/coreyhaines31-marketing-skills"
    },
    {
        "name": "davila7-skills",
        "url": "https://github.com/davila7/claude-code-templates.git",
        "path": "cloned_repos/davila7-skills"
    },
    {
        "name": "mvanhorn-last30days",
        "url": "https://github.com/mvanhorn/last30days-skill.git",
        "path": "cloned_repos/mvanhorn-last30days"
    },
    {
        "name": "handoff-skill",
        "url": "https://github.com/simplybychris/handoff-skill.git",
        "path": "cloned_repos/handoff-skill"
    },
    {
        "name": "davidondrej-skills",
        "url": "https://github.com/davidondrej/skills.git",
        "path": "cloned_repos/davidondrej-skills"
    },
    {
        "name": "impeccable-skills",
        "url": "https://github.com/pbakaus/impeccable.git",
        "path": "cloned_repos/impeccable-skills"
    },
    {
        "name": "eigent-skills",
        "url": "https://github.com/eigent-ai/eigent.git",
        "path": "cloned_repos/eigent-skills"
    },
    {
        "name": "agent-skills-for-context-engineering",
        "url": "https://github.com/muratcankoylan/Agent-Skills-for-Context-Engineering.git",
        "path": "cloned_repos/agent-skills-for-context-engineering"
    }
]

def resolve_repo_path(repo_name: str, configured_path: str = None) -> str:
    """Rozwiązuje ścieżkę do repozytorium wyłącznie w obrębie własnego katalogu roboczego aplikacji (BASE_DIR / REPOS_DIR)."""
    clean_configured = configured_path.rstrip("/\\") if configured_path else ""
    base_name = os.path.basename(clean_configured) if clean_configured else repo_name

    # 1. W trybie EXE (sys.frozen) aplikacja jest w 100% niezależna od środowiska dev/web.
    # Repozytoria ZAWSZE znajdują się we własnym folderze cloned_repos aplikacji.
    if getattr(sys, "frozen", False):
        return os.path.abspath(os.path.join(REPOS_DIR, base_name))

    # 2. W trybie deweloperskim / serwerowym:
    # Priorytet ma lokalny folder cloned_repos bieżącego projektu
    local_path = os.path.join(REPOS_DIR, base_name)
    if os.path.exists(local_path) and os.path.isdir(local_path):
        return os.path.abspath(local_path)

    candidates = []
    if configured_path:
        if os.path.isabs(configured_path):
            try:
                rel = os.path.relpath(configured_path, BASE_DIR)
                if not rel.startswith(".."):
                    candidates.append(configured_path)
            except Exception:
                pass
        else:
            candidates.append(os.path.join(BASE_DIR, configured_path))

    candidates.append(local_path)
    candidates.append(os.path.join(BASE_DIR, "repositories", base_name))

    for cand in candidates:
        if cand and os.path.exists(cand) and os.path.isdir(cand):
            return os.path.abspath(cand)

    return os.path.abspath(local_path)

def ensure_repository_cloned(url: str, repo_dest: str) -> bool:
    """Upewnia się, że repozytorium jest pobrane/sklonowane lokalnie do repo_dest."""
    exclusions = get_repo_exclusions(url)
    if os.path.exists(repo_dest) and os.listdir(repo_dest):
        if exclusions:
            apply_repo_exclusions_if_needed(repo_dest, url)
        return True
        
    os.makedirs(os.path.dirname(repo_dest), exist_ok=True)
    cloned_ok = False
    if is_git_available():
        cloned_ok = clone_repository_with_exclusions(url, repo_dest, exclusions=exclusions)

    if not cloned_ok:
        owner, repo_name_gh = parse_github_repo_info(url)
        if owner and repo_name_gh:
            try:
                remote_sha, branch = get_remote_github_commit_sha(owner, repo_name_gh)
                download_and_extract_github_zip(owner, repo_name_gh, repo_dest, branch=branch or "main")
                if remote_sha:
                    try:
                        atomic_write_json(
                            os.path.join(repo_dest, "repo_info.json"),
                            {"commit_sha": remote_sha, "updated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")}
                        )
                    except Exception:
                        pass
                cloned_ok = True
            except Exception:
                return False
        else:
            return False
            
    if cloned_ok and exclusions:
        apply_repo_exclusions_if_needed(repo_dest, url)

    return True

SYNC_STATUS = {
    "is_syncing": False,
    "current_repo": "",
    "completed": 0,
    "total": 0
}
_SYNC_STATUS_LOCK = threading.Lock()

def _update_sync_status(**kwargs) -> None:
    with _SYNC_STATUS_LOCK:
        SYNC_STATUS.update(kwargs)

def get_sync_status() -> dict:
    with _SYNC_STATUS_LOCK:
        return dict(SYNC_STATUS)

def auto_sync_repositories_in_background():
    """
    W tle upewnia się, że domyślne repozytorium jest pobrane lokalnie oraz że wykluczenia są zaaplikowane.
    Optymalizacja rozruchu (REQ-REPO-05):
    Automatyczny bootstrap pobiera tylko domyślne repozytorium ('is_default': True, np. agentic-awesome-skills).
    Pozostałe zarejestrowane repozytoria społeczności pozostają dostępne do pobrania na żądanie (on-demand),
    co eliminuje długie kolejki klonowania i niepotrzebne zużycie pasma sieciowego przy pierwszym starcie.
    """
    os.makedirs(REPOS_DIR, exist_ok=True)
    repos = get_repositories()
    
    # 1. Zastosuj wykluczenia bezpieczeństwa dla już istniejących repozytoriów
    for r in repos:
        p = r.get("path")
        target_path = resolve_repo_path(r.get("name"), p)
        if target_path and os.path.exists(target_path) and os.path.isdir(target_path):
            url = r.get("url") or r.get("name")
            if get_repo_exclusions(url):
                apply_repo_exclusions_if_needed(target_path, url)

    # 2. Wyznacz domyślne repozytorium do rozruchu pierwszego uruchomienia
    default_repos = [r for r in repos if r.get("is_default") is True]
    if not default_repos and repos:
        default_repos = [repos[0]]

    missing_defaults = []
    for r in default_repos:
        p = r.get("path")
        target_path = resolve_repo_path(r.get("name"), p)
        if not target_path or not os.path.exists(target_path) or not os.path.isdir(target_path) or not os.listdir(target_path):
            if r.get("url"):
                missing_defaults.append((r, target_path))

    if not missing_defaults:
        _update_sync_status(is_syncing=False)
        return

    _update_sync_status(is_syncing=True, total=len(missing_defaults), completed=0)

    for idx, (r, target_path) in enumerate(missing_defaults):
        repo_name = r.get("name", "repo")
        _update_sync_status(current_repo=repo_name, completed=idx)
        url = r.get("url")
        if url:
            cloned = ensure_repository_cloned(url, target_path)
            try:
                from backend.skills import rebuild_repo_index, invalidate_skills_cache
                if cloned and os.path.exists(target_path):
                    rebuild_repo_index(target_path, repo_name)
                invalidate_skills_cache()
            except Exception:
                pass

    _update_sync_status(completed=len(missing_defaults), is_syncing=False, current_repo="")
    try:
        from backend.skills import invalidate_skills_cache
        invalidate_skills_cache()
    except Exception:
        pass

def _detect_repo_url(repo_dir: str) -> str:
    """Wykrywa URL repozytorium z .git/config, repo_info.json lub git remote."""
    if not os.path.isdir(repo_dir):
        return ""
    # 1. Sprawdź .git/config
    git_config = os.path.join(repo_dir, ".git", "config")
    if os.path.isfile(git_config):
        try:
            with open(git_config, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
            m = re.search(r'url\s*=\s*(https?://[^\s\r\n]+|git@[^\s\r\n]+)', content)
            if m:
                return m.group(1).strip()
        except Exception:
            pass

    # 2. Sprawdź repo_info.json
    info_json = os.path.join(repo_dir, "repo_info.json")
    if os.path.isfile(info_json):
        try:
            with open(info_json, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data.get("url"):
                    return data["url"]
        except Exception:
            pass

    # 3. Jeśli git jest dostępny
    if is_git_available() and os.path.isdir(os.path.join(repo_dir, ".git")):
        try:
            res = subprocess.run(
                ["git", "remote", "get-url", "origin"],
                cwd=repo_dir,
                capture_output=True,
                text=True,
                timeout=5,
                creationflags=CREATE_NO_WINDOW
            )
            if res.returncode == 0 and res.stdout.strip():
                return res.stdout.strip()
        except Exception:
            pass

    return ""

def _format_repos_for_save(repo_list: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Przygotowuje listę repozytoriów do bezpiecznego zapisu w pliku JSON z zachowaniem relatywnych ścieżek."""
    repos_to_save = []
    for r in repo_list:
        r_copy = dict(r)
        p = r_copy.get("path")
        name = r_copy.get("name", "")
        if p and os.path.isabs(p):
            try:
                rel = os.path.relpath(p, BASE_DIR).replace("\\", "/")
                if not rel.startswith(".."):
                    r_copy["path"] = rel
                else:
                    r_copy["path"] = f"cloned_repos/{name}"
            except Exception:
                r_copy["path"] = f"cloned_repos/{name}"
        elif not p:
            r_copy["path"] = f"cloned_repos/{name}"
        r_copy.pop("stars", None)
        repos_to_save.append(r_copy)
    return repos_to_save

def get_repositories() -> List[Dict[str, Any]]:
    with _REPOS_LOCK:
        repos = None
        need_save = False
        
        # 1. Sprawdź REPOS_CONFIG_PATH w DATA_DIR
        if os.path.exists(REPOS_CONFIG_PATH):
            try:
                with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if isinstance(data, list):
                        repos = data
            except Exception as e:
                logger.warning(f"Błąd odczytu {REPOS_CONFIG_PATH}: {e}")
                repos = None

        # 2. Jeśli brak, sprawdź bundled repositories.json lub w BASE_DIR
        if not repos:
            fallback_candidates = [
                get_resource_path("repositories.json"),
                os.path.join(BASE_DIR, "repositories.json"),
            ]
            if not getattr(sys, "frozen", False):
                fallback_candidates.append(os.path.join(os.path.dirname(BASE_DIR), "repositories.json"))

            for candidate in fallback_candidates:
                if os.path.exists(candidate):
                    try:
                        with open(candidate, "r", encoding="utf-8") as f:
                            data = json.load(f)
                            if isinstance(data, list) and data:
                                repos = data
                                need_save = True
                                break
                    except Exception:
                        pass

        if not repos:
            repos = [dict(r) for r in DEFAULT_REPOSITORIES]
            need_save = True

        # 3. Scal brakujące repozytoria z domyślnych (aby żadne nie zniknęło)
        existing_names = {r.get("name") for r in repos if r.get("name")}
        existing_urls = {r.get("url") for r in repos if r.get("url")}
        
        for def_r in DEFAULT_REPOSITORIES:
            if def_r.get("name") not in existing_names and def_r.get("url") not in existing_urls:
                repos.append(dict(def_r))
                existing_names.add(def_r.get("name"))
                if def_r.get("url"):
                    existing_urls.add(def_r.get("url"))
                need_save = True

        # 4. Automatyczne wykrywanie i odzyskiwanie osieroconych katalogów w REPOS_DIR
        if os.path.exists(REPOS_DIR) and os.path.isdir(REPOS_DIR):
            def _normalize_repo_url(raw_url: str) -> str:
                norm = (raw_url or "").strip().rstrip("/").lower()
                if norm.endswith(".git"):
                    norm = norm[:-4]
                return norm

            existing_dir_names = {
                os.path.basename(os.path.normpath(r.get("path", "")))
                for r in repos if r.get("path")
            }
            existing_norm_urls = {
                _normalize_repo_url(r.get("url", ""))
                for r in repos if r.get("url")
            }
            try:
                for entry in os.scandir(REPOS_DIR):
                    if entry.is_dir() and entry.name not in existing_names and entry.name not in existing_dir_names:
                        try:
                            sub_items = os.listdir(entry.path)
                        except Exception:
                            sub_items = []
                        if sub_items:
                            recovered_url = _detect_repo_url(entry.path)
                            norm_rec_url = _normalize_repo_url(recovered_url) if recovered_url else ""
                            if norm_rec_url and norm_rec_url in existing_norm_urls:
                                continue
                            repos.append({
                                "name": entry.name,
                                "url": recovered_url,
                                "path": f"cloned_repos/{entry.name}"
                            })
                            existing_names.add(entry.name)
                            existing_dir_names.add(entry.name)
                            if norm_rec_url:
                                existing_norm_urls.add(norm_rec_url)
                            need_save = True
                            logger.info(f"Odzyskano osierocone repozytorium z dysku: {entry.name} ({recovered_url})")
            except Exception as e:
                logger.warning(f"Błąd podczas skanowania katalogu REPOS_DIR pod kątem osieroconych repozytoriów: {e}")

        # 5. Bezpieczny zapis do pliku konfiguracyjnego TYLKO jeśli zaszła zmiana lub plik nie istnieje
        if need_save or not os.path.exists(REPOS_CONFIG_PATH):
            try:
                repos_to_save = _format_repos_for_save(repos)
                atomic_write_json(REPOS_CONFIG_PATH, repos_to_save)
            except Exception as e:
                logger.error(f"Nie udało się zapisać zaktualizowanego {REPOS_CONFIG_PATH}: {e}")

        # 6. W pamięci runtime udostępniamy w pełni rozwiązane ścieżki absolutne, gwiazdki oraz ostatni commit
        result = []
        for r in repos:
            r_runtime = dict(r)
            resolved_p = resolve_repo_path(r_runtime.get("name"), r_runtime.get("path"))
            r_runtime["path"] = resolved_p
            r_runtime["stars"] = get_cached_stars_for_repo(r_runtime.get("url", ""))
            r_runtime["last_commit"] = get_repo_last_commit(resolved_p)
            result.append(r_runtime)
                
        return result

def add_repository(url: str, name: Optional[str] = None) -> str:
    with _REPOS_LOCK:
        if not url or not url.strip():
            raise ValueError("URL repozytorium nie może być pusty.")
            
        url = url.strip()
        if not name:
            clean_url = url.rstrip("/")
            if clean_url.endswith(".git"):
                clean_url = clean_url[:-4]
            name = clean_url.split("/")[-1]
            
        name = "".join([c for c in name if c.isalnum() or c in ["-", "_"]]).strip()
        if not name:
            name = f"repo_{int(datetime.datetime.now().timestamp())}"
            
        repos = get_repositories()
        existing_repo = next((r for r in repos if r.get("name") == name or (r.get("url") and r.get("url").rstrip("/") == url.rstrip("/"))), None)
        if existing_repo:
            same_url = bool(existing_repo.get("url") and existing_repo.get("url").rstrip("/") == url.rstrip("/"))
            if same_url or (existing_repo.get("name") == name and not existing_repo.get("url")):
                existing_repo["url"] = url
                repos_to_save = _format_repos_for_save(repos)
                atomic_write_json(REPOS_CONFIG_PATH, repos_to_save)
                repo_dest = os.path.join(REPOS_DIR, existing_repo.get("name"))
                if os.path.exists(repo_dest):
                    write_initial_scan_status(repo_dest, "scanning")
                    threading.Thread(target=run_snyk_scan, args=(repo_dest,), daemon=True).start()
                try:
                    from backend.skills import invalidate_skills_cache
                    invalidate_skills_cache()
                except Exception:
                    pass
                return existing_repo.get("name")
            else:
                if existing_repo.get("name") == name:
                    raise ValueError(f"Repozytorium o nazwie '{name}' jest już zarejestrowane z innym adresem URL ({existing_repo.get('url')}).")
                else:
                    raise ValueError(f"Repozytorium o adresie '{url}' jest już zarejestrowane (jako '{existing_repo.get('name')}').")
                
        repo_dest = os.path.join(REPOS_DIR, name)
        os.makedirs(REPOS_DIR, exist_ok=True)
        
        # Jeśli folder docelowy już istnieje na dysku:
        # Może to być folder z poprzedniej próby lub osierocony klon.
        # Jeśli zawiera pliki, używamy go i nie rzucamy błędu blokującego. Jeśli jest pusty, czyścimy go.
        if os.path.exists(repo_dest):
            try:
                contents = os.listdir(repo_dest)
            except Exception:
                contents = []
            if not contents:
                safe_remove(repo_dest)

        cloned_ok = False
        exclusions = get_repo_exclusions(url or name)
        
        if not os.path.exists(repo_dest) or not os.listdir(repo_dest):
            if is_git_available():
                cloned_ok = clone_repository_with_exclusions(url, repo_dest, exclusions=exclusions)
                
            if not cloned_ok:
                owner, repo_name_gh = parse_github_repo_info(url)
                if owner and repo_name_gh:
                    remote_sha, branch = get_remote_github_commit_sha(owner, repo_name_gh)
                    download_and_extract_github_zip(owner, repo_name_gh, repo_dest, branch=branch or "main")
                    if remote_sha:
                        try:
                            atomic_write_json(
                                os.path.join(repo_dest, "repo_info.json"),
                                {"commit_sha": remote_sha, "updated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")}
                            )
                        except Exception:
                            pass
                else:
                    raise RuntimeError("Klonowanie repozytorium nie powiodło się i brak obsługi pobierania ZIP dla podanego URL.")
        else:
            if exclusions:
                apply_repo_exclusions_if_needed(repo_dest, url or name)

        if exclusions and os.path.exists(repo_dest):
            apply_repo_exclusions_if_needed(repo_dest, url or name)

        repos.append({
            "name": name,
            "url": url,
            "path": f"cloned_repos/{name}"
        })
        
        repos_to_save = _format_repos_for_save(repos)
        atomic_write_json(REPOS_CONFIG_PATH, repos_to_save)
        
        write_initial_scan_status(repo_dest, "scanning")
        threading.Thread(target=run_snyk_scan, args=(repo_dest,), daemon=True).start()

        try:
            refresh_repository_stars(url, force=True)
        except Exception:
            pass

        try:
            from backend.skills import rebuild_repo_index, invalidate_skills_cache
            rebuild_repo_index(repo_dest, name)
            invalidate_skills_cache()
        except Exception:
            pass
            
        return name

def remove_repository(name: str) -> None:
    with _REPOS_LOCK:
        repos = get_repositories()
        target_repo = next((r for r in repos if r.get("name") == name), None)
        if not target_repo:
            raise ValueError(f"Repozytorium '{name}' nie zostało znalezione.")
            
        new_repos = [r for r in repos if r.get("name") != name]
        
        p = resolve_repo_path(name, target_repo.get("path"))
        if p and os.path.exists(p) and os.path.isdir(p):
            safe_remove(p)
                
        repos_to_save = _format_repos_for_save(new_repos)
        atomic_write_json(REPOS_CONFIG_PATH, repos_to_save)

        try:
            from backend.skills import invalidate_skills_cache
            invalidate_skills_cache()
        except Exception:
            pass

def update_repository(name):
    repos = get_repositories()
    repo = next((r for r in repos if r.get("name") == name), None)
            
    if not repo:
        raise ValueError("Repozytorium nie zostało znalezione.")
        
    repo_path = resolve_repo_path(name, repo.get("path"))
    repo_url = repo.get("url")

    git_dir = os.path.join(repo_path, ".git")
    use_git = is_git_available()
    output_msg = ""
    git_env = os.environ.copy()
    git_env["GIT_TERMINAL_PROMPT"] = "0"
    exclusions = get_repo_exclusions(repo_url or name)

    if use_git:
        if not os.path.exists(repo_path) or not os.path.exists(git_dir):
            if repo_url:
                os.makedirs(os.path.dirname(repo_path), exist_ok=True)
                if os.path.exists(repo_path) and not os.path.exists(git_dir):
                    safe_remove(repo_path)
                    
                if clone_repository_with_exclusions(repo_url, repo_path, exclusions=exclusions):
                    output_msg = f"Repozytorium '{name}' zostało pomyślnie pobrane (git clone)."
                    if exclusions:
                        apply_repo_exclusions_if_needed(repo_path, repo_url or name)
                else:
                    use_git = False
            else:
                use_git = False
        else:
            try:
                if exclusions:
                    apply_repo_exclusions_if_needed(repo_path, repo_url or name)
                res = subprocess.run(["git", "pull"], cwd=repo_path, capture_output=True, text=True, check=True, env=git_env, timeout=25, creationflags=CREATE_NO_WINDOW)
                output_msg = res.stdout.strip()
                if exclusions:
                    apply_repo_exclusions_if_needed(repo_path, repo_url or name)
            except Exception:
                use_git = False

    if not use_git or not output_msg:
        owner, repo_name_gh = parse_github_repo_info(repo_url)
        if not owner or not repo_name_gh:
            raise RuntimeError(f"Brak połączenia Git i nieprawidłowy URL do pobrania ZIP: '{repo_url}'")

        remote_sha, branch = get_remote_github_commit_sha(owner, repo_name_gh)
        info_file = os.path.join(repo_path, "repo_info.json")
        local_sha = None

        if os.path.exists(info_file):
            try:
                with open(info_file, "r", encoding="utf-8") as f:
                    local_sha = json.load(f).get("commit_sha")
            except Exception:
                pass

        if remote_sha and local_sha and remote_sha == local_sha and os.path.exists(repo_path):
            output_msg = f"Repozytorium '{name}' jest już aktualne (SHA: {remote_sha[:7]})."
        else:
            download_and_extract_github_zip(owner, repo_name_gh, repo_path, branch=branch or "main")
            if remote_sha:
                try:
                    atomic_write_json(info_file, {
                        "commit_sha": remote_sha,
                        "updated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    })
                except Exception:
                    pass
            output_msg = f"Repozytorium '{name}' zostało pomyślnie zaktualizowane (pobrano ZIP z GitHub API)."

        if exclusions:
            apply_repo_exclusions_if_needed(repo_path, repo_url or name)
        
    write_initial_scan_status(repo_path, "scanning")
    threading.Thread(target=run_snyk_scan, args=(repo_path,), daemon=True).start()
    invalidate_repo_commit_cache(repo_path)
    
    cache_path = VERSIONS_CACHE_PATH
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                cache = json.load(f)
            prefix = f"{name}:"
            keys_to_remove = [k for k in cache.keys() if k.startswith(prefix)]
            for k in keys_to_remove:
                del cache[k]
            atomic_write_json(cache_path, cache)
        except Exception:
            pass

    if repo_url:
        try:
            refresh_repository_stars(repo_url, force=True)
        except Exception:
            pass

    try:
        from backend.skills import rebuild_repo_index, invalidate_skills_cache
        rebuild_repo_index(repo_path, name)
        invalidate_skills_cache()
    except Exception:
        pass
            
    return output_msg

def rename_repository(old_name: str, new_name: str) -> None:
    with _REPOS_LOCK:
        if not new_name:
            raise ValueError("Nowa nazwa nie może być pusta.")
            
        new_name = "".join([c for c in new_name if c.isalnum() or c in ["-", "_"]]).strip()
        if not new_name:
            raise ValueError("Nowa nazwa zawiera niedozwolone znaki.")
            
        repos = get_repositories()
        repo_found = False
        
        # 1. Update repositories.json
        for r in repos:
            if r.get("name") == new_name and old_name != new_name:
                raise ValueError(f"Repozytorium o nazwie '{new_name}' już istnieje.")
            if r.get("name") == old_name:
                r["name"] = new_name
                repo_found = True
                
        if not repo_found:
            raise ValueError("Repozytorium nie zostało znalezione.")
            
        old_folder = os.path.join(REPOS_DIR, old_name)
        new_folder = os.path.join(REPOS_DIR, new_name)
        if os.path.exists(old_folder) and not os.path.exists(new_folder):
            try:
                os.rename(old_folder, new_folder)
            except Exception:
                pass

        repos_to_save = _format_repos_for_save(repos)
        atomic_write_json(REPOS_CONFIG_PATH, repos_to_save)
            
        # 2. Update installed_metadata.json
        from backend.config import CLI_PATH
        meta_path = os.path.join(CLI_PATH, "installed_metadata.json")
        if os.path.exists(meta_path):
            try:
                with open(meta_path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                meta_updated = False
                for sk_name, sk_data in meta.items():
                    if sk_data.get("repo_name") == old_name:
                        sk_data["repo_name"] = new_name
                        meta_updated = True
                if meta_updated:
                    atomic_write_json(meta_path, meta)
            except Exception as e:
                logger.error(f"Error updating installed_metadata.json on rename: {e}")
                
        # 3. Update versions_cache.json
        cache_path = VERSIONS_CACHE_PATH
        if os.path.exists(cache_path):
            try:
                with open(cache_path, "r", encoding="utf-8") as f:
                    cache = json.load(f)
                new_cache = {}
                old_prefix = f"{old_name}:"
                new_prefix = f"{new_name}:"
                for k, v in cache.items():
                    if k.startswith(old_prefix):
                        new_key = k.replace(old_prefix, new_prefix, 1)
                        new_cache[new_key] = v
                    else:
                        new_cache[k] = v
                atomic_write_json(cache_path, new_cache)
            except Exception as e:
                logger.error(f"Error updating versions_cache.json on rename: {e}")

        try:
            from backend.skills import invalidate_skills_cache
            invalidate_skills_cache()
        except Exception:
            pass
