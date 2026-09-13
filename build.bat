@echo off
title Budowanie Release EXE - Antigravity Skills Manager
setlocal enabledelayedexpansion

cd /d "%~dp0"

echo ====================================================
echo Kompilacja wersji produkcyjnej w folderze release/
echo ====================================================

uv --version >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] Uzywanie uv do instalacji PyInstaller...
    uv pip install --system pyinstaller "pywebview>=5.0.0" 2>nul || uv pip install --system --break-system-packages pyinstaller "pywebview>=5.0.0" 2>nul || python -m pip install pyinstaller "pywebview>=5.0.0"
) else (
    echo [INFO] Brak uv. Instalacja przez pip...
    python -m pip install pyinstaller "pywebview>=5.0.0"
)

python scripts\build_exe.py

if %errorlevel% neq 0 (
    echo [BLAD] Wystapil blad podczas budowania pliku EXE.
)

pause
