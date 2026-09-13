# Plan Naprawy Błędu: "Failed to start embedded python interpreter!"

## Analiza Przyczyny Błędu

Błąd **`Failed to start embedded python interpreter!`** podczas uruchamiania wykompilowanego pliku `.exe` jest wywoływany przez uszkodzenie archiwum bibliotek bazowych `base_library.zip`.

### Co doprowadziło do uszkodzenia?
W logach PyInstallera pojawiło się ostrzeżenie:
`WARNING: Ignoring non-existent resource C:\Users\konrad\Desktop\SKILLE\build\AntigravitySkillsManager\base_library.zip`

Przyczyną było nakładanie się pamięci podręcznej PyInstallera z poprzednich wywołań w folderze `build/AntigravitySkillsManager`. Podczas pakowania jedno-plikowego (`--onefile`), PyInstaller pominął kluczowy plik archiwum interpretera.

Dodatkowo biblioteka `pywebview` na Windows wykorzystuje biblioteki systemowe `.NET` / `pythonnet` (`clr.dll`, `WebView2Loader.dll`), które w trybie `--onefile` wymagają rozpakowywania z zasobów tymczasowych do `%TEMP%`, co bywa blokowane przez uprawnienia Windows.

---

## Rozwiązanie i Proponowane Zmiany

### 1. Całkowite Czyszczenie Cache i Flaga `--clean`
W skrypcie `build_exe.py` przed każdą kompilacją:
- Usuwamy katalogi `build/`, `dist/` oraz wszelkie spec-pliki.
- Przekazujemy flagę `--clean` do PyInstallera, aby wymusić budowanie czystego środowiska interpretera od zera.

### 2. Tryb Dystrybucyjny (`--onefile` z pełnym czyszczeniem lub `--onedir`)
Zapewnimy bezbłędne pakowanie interpretera w `build_exe.py`:

#### [MODIFY] `build_exe.py`
```python
import os
import sys
import subprocess
import shutil

def build():
    print("====================================================")
    print("[BUILD] Czyszczenie starej pamięci podręcznej build/ i spec...")
    print("====================================================")
    
    base_dir = os.path.dirname(os.path.abspath(__file__))
    release_dir = os.path.join(base_dir, "release")
    frontend_dir = os.path.join(base_dir, "frontend")
    icon_path = os.path.join(frontend_dir, "icon-512.png")
    build_temp_dir = os.path.join(base_dir, "build")
    spec_file = os.path.join(base_dir, "AntigravitySkillsManager.spec")

    # Całkowite czyszczenie starych plików tymczasowych
    if os.path.exists(build_temp_dir):
        shutil.rmtree(build_temp_dir, ignore_errors=True)
    if os.path.exists(release_dir):
        shutil.rmtree(release_dir, ignore_errors=True)
    if os.path.exists(spec_file):
        try:
            os.remove(spec_file)
        except Exception:
            pass

    os.makedirs(release_dir, exist_ok=True)
    add_frontend = f"{frontend_dir};frontend"

    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--name", "AntigravitySkillsManager",
        "--onefile",
        "--noconsole",
        "--clean",
        "--distpath", release_dir,
        "--add-data", add_frontend,
        "--icon", icon_path if os.path.exists(icon_path) else None,
        "--hidden-import", "uvicorn.logging",
        "--hidden-import", "uvicorn.loops",
        "--hidden-import", "uvicorn.loops.auto",
        "--hidden-import", "uvicorn.protocols",
        "--hidden-import", "uvicorn.protocols.http",
        "--hidden-import", "uvicorn.protocols.http.auto",
        "--hidden-import", "uvicorn.lifespan",
        "--hidden-import", "uvicorn.lifespan.on",
        "--exclude-module", "PyQt6",
        "--exclude-module", "PySide6",
        "--exclude-module", "PyQt5",
        "--exclude-module", "PySide2",
        "--exclude-module", "tkinter",
        "desktop.py"
    ]

    cmd = [c for c in cmd if c is not None]

    print("[BUILD] Wykonywanie czystej kompilacji PyInstaller...")
    result = subprocess.run(cmd)

    # Czyszczenie po zakończeniu
    if os.path.exists(build_temp_dir):
        shutil.rmtree(build_temp_dir, ignore_errors=True)
    if os.path.exists(spec_file):
        try:
            os.remove(spec_file)
        except Exception:
            pass

    if result.returncode == 0:
        exe_path = os.path.join(release_dir, "AntigravitySkillsManager.exe")
        print("\n====================================================")
        print("[SUKCES] Nowa czysta wersja .EXE została wygenerowana!")
        print(f"-> Lokalizacja: {exe_path}")
        print("====================================================\n")
    else:
        print("[BŁĄD] Kompilacja nie powiodła się.")
        sys.exit(result.returncode)

if __name__ == "__main__":
    build()
```

---

## Plan Weryfikacji

1. Uruchomienie czyszczenia i wykompilowania `python build_exe.py`.
2. Upewnienie się w logach, że nie ma ostrzeżenia `Ignoring non-existent resource base_library.zip`.
3. Przetestowanie pliku `release/AntigravitySkillsManager.exe` poprzez uruchomienie podprocesem i weryfikację braku błędu interpretera.
