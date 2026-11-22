import os
import sys
import subprocess
import shutil
import stat

def build():
    print("====================================================")
    print("[BUILD] Czyszczenie starej pamięci podręcznej i plików tymczasowych...")
    print("====================================================")
    
    current_dir = os.path.dirname(os.path.abspath(__file__))
    if os.path.basename(current_dir) == "scripts":
        base_dir = os.path.dirname(current_dir)
    else:
        base_dir = current_dir

    release_dir = os.path.join(base_dir, "release")
    frontend_dir = os.path.join(base_dir, "frontend")
    
    icon_candidate = os.path.join(frontend_dir, "assets", "icon-512.png")
    icon_path = icon_candidate if os.path.exists(icon_candidate) else os.path.join(frontend_dir, "icon-512.png")
    desktop_entry = os.path.join(base_dir, "desktop.py")
    
    build_temp_dir = os.path.join(base_dir, "build")
    spec_file = os.path.join(base_dir, "AgentsSkillsManager.spec")

    def remove_readonly(func, p, excinfo):
        try:
            os.chmod(p, stat.S_IWRITE)
            func(p)
        except Exception:
            pass

    # Całkowite czyszczenie starych plików tymczasowych
    if os.path.exists(build_temp_dir):
        shutil.rmtree(build_temp_dir, onerror=remove_readonly)
    if os.path.exists(release_dir):
        shutil.rmtree(release_dir, onerror=remove_readonly)
    if os.path.exists(spec_file):
        try:
            os.remove(spec_file)
        except Exception:
            pass

    os.makedirs(release_dir, exist_ok=True)
    add_frontend = f"{frontend_dir};frontend"
    repos_json_path = os.path.join(base_dir, "repositories.json")
    add_repos = f"{repos_json_path};." if os.path.exists(repos_json_path) else None
    profiles_json_path = os.path.join(base_dir, "profiles.json")
    add_profiles = f"{profiles_json_path};." if os.path.exists(profiles_json_path) else None

    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--name", "AgentsSkillsManager",
        "--onefile",
        "--noconsole",
        "--distpath", release_dir,
        "--add-data", add_frontend,
        "--add-data", add_repos if add_repos else None,
        "--add-data", add_profiles if add_profiles else None,
        "--icon", icon_path if os.path.exists(icon_path) else None,
        "--hidden-import", "uvicorn",
        "--hidden-import", "uvicorn.logging",
        "--hidden-import", "uvicorn.loops",
        "--hidden-import", "uvicorn.loops.auto",
        "--hidden-import", "uvicorn.protocols",
        "--hidden-import", "uvicorn.protocols.http",
        "--hidden-import", "uvicorn.protocols.http.auto",
        "--hidden-import", "uvicorn.lifespan",
        "--hidden-import", "uvicorn.lifespan.on",
        "--hidden-import", "uvicorn.lifespan.off",
        "--hidden-import", "backend",
        "--hidden-import", "backend.config",
        "--hidden-import", "backend.skills",
        "--hidden-import", "backend.repositories",
        "--hidden-import", "backend.fs_explorer",
        "--hidden-import", "backend.adapters",
        "--hidden-import", "backend.profiles",
        "--hidden-import", "backend.rules_guard",
        "--hidden-import", "backend.security",
        "--hidden-import", "backend.security_scanner",
        "--hidden-import", "backend.installation_targets",
        "--hidden-import", "backend.skill_identity",
        "--hidden-import", "backend.select_folder",
        "--hidden-import", "backend.app",
        "--hidden-import", "cryptography",
        "--hidden-import", "webview.platforms.winforms",
        "--hidden-import", "clr",
        "--hidden-import", "pythonnet",
        "--exclude-module", "PyQt6",
        "--exclude-module", "PySide6",
        "--exclude-module", "PyQt5",
        "--exclude-module", "PySide2",
        "--exclude-module", "tkinter",
        desktop_entry
    ]

    cmd = [c for c in cmd if c is not None]

    print("[BUILD] Wykonywanie czystej kompilacji PyInstaller...")
    result = subprocess.run(cmd, cwd=base_dir)

    # Czyszczenie po zakończeniu
    if os.path.exists(build_temp_dir):
        shutil.rmtree(build_temp_dir, ignore_errors=True)
    if os.path.exists(spec_file):
        try:
            os.remove(spec_file)
        except Exception:
            pass

    if result.returncode == 0:
        exe_path = os.path.join(release_dir, "AgentsSkillsManager.exe")
        print("\n====================================================")
        print("[SUKCES] Nowa czysta wersja .EXE została pomyślnie wygenerowana!")
        print(f"-> Lokalizacja: {exe_path}")
        print("====================================================\n")
    else:
        print("[BŁĄD] Kompilacja nie powiodła się.")
        sys.exit(result.returncode)

if __name__ == "__main__":
    build()
