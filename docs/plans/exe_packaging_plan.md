# Plan Wdrożenia: Autonomiczny Plik Wykonywalny Windows (.EXE)

## Cel i Odpowiedź na Pytanie Użytkownika

### Jak zrealizować aplikację jako samowystarczalny plik `.exe`?
Użyjemy narzędzia **PyInstaller**, które kompiluje aplikację Python (wraz ze wszystkimi zależnościami `fastapi`, `uvicorn`, `pywebview`, własnym bezobsługowym interpretem Pythona oraz plikami statycznymi HTML/CSS/JS) do **jednego pliku `.exe`**.

### Co to oznacza dla użytkownika końcowego?
- **Zero wymagań wstępnych:** Użytkownik nie musi mieć zainstalowanego Pythona, `pip`, `uv` ani żadnych bibliotek.
- **Jednoklikowe uruchamianie:** Podwójne kliknięcie na `AntigravitySkillsManager.exe` od razu otwiera natywne okno desktopowe.
- **Przenośność (Portable):** Plik `.exe` można przenieść w dowolne miejsce w systemie lub na pendrive.

---

## Architektura Pakowania i Obsługi Ścieżek (PyInstaller `_MEIPASS`)

Gdy PyInstaller uruchamia skompilowany plik `.exe` w trybie single-file (`--onefile`), rozpakowuje tymczasowe zasoby (pliki HTML/CSS/JS/Backend) do katalogu tymczasowego zapisanego w zmiennej `sys._MEIPASS`.

```mermaid
flowchart TD
    EXE[AntigravitySkillsManager.exe] -->|Uruchomienie| Temp[Tymczasowy folder sys._MEIPASS]
    Temp -->|Wczytanie| EmbeddedPython[Wbudowany Interpreter Python]
    Temp -->|Wczytanie| Assets[Frontend HTML/CSS/JS + Ikony]
    Temp -->|Start| Server[FastAPI Uvicorn Serwer w Tle]
    Server -->|Otwarcie| Window[Okno Natywne MS WebView2]
```

---

## Proponowane Zmiany

### 1. Obsługa Dynamicznych Ścieżek Zasobów

#### [MODIFY] `desktop.py` & `backend/app.py`
Dodanie uniwersalnej funkcji `get_resource_path()` obsługującej zarówno tryb deweloperski, jak i rozpakowany pakiet PyInstaller (`sys._MEIPASS`):

```python
def get_resource_path(relative_path: str) -> str:
    """Zwraca bezwzględną ścieżkę do zasobu, uwzględniając tryb zamrożony PyInstaller (_MEIPASS)."""
    if hasattr(sys, '_MEIPASS'):
        return os.path.join(sys._MEIPASS, relative_path)
    return os.path.abspath(relative_path)
```

---

### 2. Automatyczny Skrypt Kompilacji `.exe`

#### [NEW] `build_exe.py`
Skrypt Python konfigurujący i wywołujący PyInstaller z odpowiednimi parametrami:
- `--onefile` (jeden zwarty plik `.exe`)
- `--noconsole` (brak czarnego okna wiersza poleceń w tle)
- `--add-data "frontend;frontend"` (dołączenie styli, widoków HTML i ikon)
- `--hidden-import` dla modułów dynamicznych `uvicorn` (logging, loops, protocols, lifespan)
- `--name "AntigravitySkillsManager"`

```python
import os
import sys
import subprocess

def build():
    print("[BUILD] Rozpoczynanie kompilacji do pliku .exe za pomocą PyInstaller...")
    
    base_dir = os.path.dirname(os.path.abspath(__file__))
    frontend_dir = os.path.join(base_dir, "frontend")
    icon_path = os.path.join(frontend_dir, "icon-512.png")
    
    # Separator dla --add-data na Windows to ';'
    add_data_param = f"{frontend_dir};frontend"
    
    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--name=AntigravitySkillsManager",
        "--onefile",
        "--noconsole",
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
    
    # Usunięcie pustych argumentów
    cmd = [c for c in cmd if c]
    
    print(f"[BUILD] Wykonywanie polecenia: {' '.join(cmd)}")
    result = subprocess.run(cmd)
    
    if result.returncode == 0:
        exe_path = os.path.join(base_dir, "dist", "AntigravitySkillsManager.exe")
        print("====================================================")
        print(f"[SUKCES] Plik .exe został pomyślnie wygenerowany:")
        print(f"-> {exe_path}")
        print("====================================================")
    else:
        print("[BŁĄD] Kompilacja nie powiodła się.")

if __name__ == "__main__":
    build()
```

---

### 3. Skryptwsadowy Uruchamiający Budowanie

#### [NEW] `build.bat`
Jeden klik do zbudowania pliku `.exe`:

```cmd
@echo off
title Budowanie pliku EXE - Antigravity Skills Manager
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo ====================================================
echo Instalacja PyInstaller i budowanie pliku .exe...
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

1. **Instalacja PyInstaller**: Instalacja paczki PyInstaller.
2. **Modyfikacja ścieżek**: Zapewnienie, że `backend/app.py` oraz `desktop.py` poprawnie zliczają ścieżkę do `frontend/` za pomocą `get_resource_path()`.
3. **Kompilacja**: Wykonanie `python build_exe.py` i wygenerowanie pliku `dist/AntigravitySkillsManager.exe`.
4. **Test Uruchomienia pliku EXE**: Test wywołania pliku `dist/AntigravitySkillsManager.exe` na czysto.
