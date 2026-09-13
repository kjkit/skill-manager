# Plan Wdrożenia: Produkcyjne Wydanie EXE, GitHub Releases & .gitignore

## Cel i Odpowiedź na Pytanie Użytkownika

### Jak to będzie widziane od strony GitHub?

#### 1. W Kodzie Źródłowym (Repozytorium Git)
- Plik `.exe` oraz produkty kompilacji (`release/`, `build/`, `dist/`, `.spec`) **NIE trafiają do repozytorium kody źródłowego**.
- Zgodnie z najlepszymi praktykami Git, pliki binarne i budowane generatory dodajemy do pliku **`.gitignore`**. Dzięki temu repozytorium pozostaje lekkie (kilka kilobajtów czystego kodu).

#### 2. Dla Użytkowników (Zakładka "Releases" na GitHubie)
- Plik `AntigravitySkillsManager.exe` publikuje się w sekcji **GitHub Releases** (np. pod tagiem `v1.0.0`).
- Użytkownicy pobierają gotowy plik `AntigravitySkillsManager.exe` bezpośrednio ze strony wydań na GitHubie jako załączony zasób (Release Asset).

#### 3. Automatyzacja (GitHub Actions CI/CD)
- Możemy dodać przepływ `.github/workflows/build-release.yml`, który po stworzeniu nowego tagu automatycznie skompiluje `.exe` na maszynie wirtualnej Windows w chmurze i dołączy go do wydania na GitHubie!

---

## Architektura Pracy z Git i GitHub

```mermaid
flowchart TD
    SubGraph1[Repozytorium Git (Source Code)] -->|Pchnięcie kodu| GitHub[GitHub Repo]
    SubGraph2[Dedykowany Folder .gitignore] -->|Ignoruje| BuildArtifacts[release/ dist/ build/ data/]
    
    GitHub -->|Tworzenie Taga v1.0.0| GHActions[GitHub Actions Windows Runner]
    GHActions -->|Automatyczna Kompilacja| Exe[AntigravitySkillsManager.exe]
    Exe -->|Załączenie Pliku| GHReleases[Sekcja GitHub Releases]
    GHReleases -->|Download| EndUser[Użytkownik końcowy bez Pythona]
```

---

## Projekt Struktury Folderów & .gitignore

### 1. Dedykowane Wpisy w `.gitignore`

#### [MODIFY] `.gitignore`
```gitignore
# Pliki binarne i katalogi kompilacji PyInstaller
/release/
/dist/
/build/
*.spec

# Dane tymczasowe runtime
/data/
cloned_repos/
*.log
*.json_cache
```

---

### 2. Projekt Struktury Folderów Wydania (Release Bundle)

Po pobraniu przez użytkownika i pierwszym uruchomieniu `AntigravitySkillsManager.exe`:

```text
📁 [Lokalny Katalog Użytkownika] /
├── 📄 AntigravitySkillsManager.exe    <-- Pobrano z GitHub Releases
└── 📁 data/                           <-- Tworzone automatycznie przy start-upie
    ├── 📄 repositories.json
    ├── 📄 versions_cache.json
    ├── 📄 installed_metadata.json
    ├── 📄 snyk_scan.json
    ├── 📄 snyk_scan.log
    └── 📁 cloned_repos/
```

---

## Proponowane Zmiany w Kodzie

### 1. Centralna Obsługa Ścieżek Danych w `backend/config.py`

#### [MODIFY] `backend/config.py`
```python
import sys
import os
import shutil
import stat

def get_base_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BASE_DIR = get_base_dir()

# W trybie Release EXE pliki tymczasowe lądują w folderze data/ obok .exe
if getattr(sys, 'frozen', False):
    DATA_DIR = os.path.join(BASE_DIR, "data")
else:
    DATA_DIR = BASE_DIR

os.makedirs(DATA_DIR, exist_ok=True)

REPOS_CONFIG_PATH = os.path.join(DATA_DIR, "repositories.json")
VERSIONS_CACHE_PATH = os.path.join(DATA_DIR, "versions_cache.json")
INSTALLED_META_PATH = os.path.join(DATA_DIR, "installed_metadata.json")
SNYK_SCAN_PATH = os.path.join(DATA_DIR, "snyk_scan.json")
SNYK_LOG_PATH = os.path.join(DATA_DIR, "snyk_scan.log")
REPOS_DIR = os.path.join(DATA_DIR, "cloned_repos")
os.makedirs(REPOS_DIR, exist_ok=True)
```

---

### 2. Skrypt Kompilacji Release do Folderu `release/`

#### [NEW] `build_exe.py`
```python
import os
import sys
import subprocess
import shutil

def build():
    print("[BUILD] Rozpoczynanie kompilacji produkcyjnej (.exe) do folderu release/...")
    
    base_dir = os.path.dirname(os.path.abspath(__file__))
    release_dir = os.path.join(base_dir, "release")
    frontend_dir = os.path.join(base_dir, "frontend")
    icon_path = os.path.join(frontend_dir, "icon-512.png")
    
    build_temp_dir = os.path.join(base_dir, "build")
    
    add_data_param = f"{frontend_dir};frontend"
    
    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--name=AntigravitySkillsManager",
        "--onefile",
        "--noconsole",
        f"--distpath={release_dir}",
        f"--add-data={add_data_param}",
        f"--icon={icon_path}" if os.path.exists(icon_path) else "",
        "--hidden-import=uvicorn.logging",
        "--hidden-import=uvicorn.loops",
        "--hidden-import=uvicorn.loops.auto",
        "--hidden-import=uvicorn.protocols",
        "--hidden-import=uvicorn.protocols.http",
        "--hidden-import=uvicorn.protocols.http.auto",
        "--hidden-import=uvicorn.lifespan",
        "--hidden-import=uvicorn.lifespan.on",
        "--hidden-import=engineio.async_drivers.asgi",
        "desktop.py"
    ]
    
    cmd = [c for c in cmd if c]
    
    result = subprocess.run(cmd)
    
    if os.path.exists(build_temp_dir):
        shutil.rmtree(build_temp_dir, ignore_errors=True)
    spec_file = os.path.join(base_dir, "AntigravitySkillsManager.spec")
    if os.path.exists(spec_file):
        os.remove(spec_file)

    if result.returncode == 0:
        exe_path = os.path.join(release_dir, "AntigravitySkillsManager.exe")
        print("\n====================================================")
        print("[SUKCES] Produkcyjna wersja .EXE gotowa!")
        print(f"-> Lokalizacja: {exe_path}")
        print("-> Przy pierwszym uruchomieniu utworzy folder 'data/'")
        print("====================================================\n")
    else:
        print("[BŁĄD] Kompilacja nie powiodła się.")

if __name__ == "__main__":
    build()
```

#### [NEW] `build.bat`
```cmd
@echo off
title Budowanie Release EXE - Antigravity Skills Manager
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo ====================================================
echo Kompilacja wersji produkcyjnej w folderze release/
echo ====================================================

uv --version >nul 2>&1
if %errorlevel% equ 0 (
    uv pip install --system pyinstaller "pywebview>=5.0.0" 2>nul || python -m pip install pyinstaller "pywebview>=5.0.0"
) else (
    python -m pip install pyinstaller "pywebview>=5.0.0"
)

python build_exe.py

pause
```

---

## Plan Weryfikacji

1. **Weryfikacja .gitignore**: Upewnienie się, że plik `release/AntigravitySkillsManager.exe` oraz folder `data/` nie są śledzone przez Git (`git status`).
2. **Kompilacja Release**: Wykonanie `python build_exe.py` -> Powstanie pliku `release/AntigravitySkillsManager.exe`.
3. **Test Uruchomienia Release EXE**: Wywołanie `release/AntigravitySkillsManager.exe` -> Weryfikacja automatycznego utworzenia struktury `data/` oraz pełnej funkcjonalności aplikacji bez obecności wiersza poleceń Pythona.
