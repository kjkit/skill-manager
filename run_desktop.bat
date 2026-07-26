@echo off
title Antigravity Skills Manager (Desktop Mode)
setlocal enabledelayedexpansion

cd /d "%~dp0"
set "PYTHONPATH=%~dp0"

echo ====================================================
echo Uruchamianie Antigravity Skills Manager (Tryb Desktop)
echo ====================================================

python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [BLAD] Python nie jest zainstalowany lub brak go w zmiennej PATH!
    pause
    exit /b 1
)

uv --version >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] Weryfikowanie zaleznosci przez uv...
    uv pip install --system "pywebview>=5.0.0" -r requirements.txt 2>nul || uv pip install --system --break-system-packages "pywebview>=5.0.0" -r requirements.txt 2>nul || python -m pip install -r requirements.txt
) else (
    echo [INFO] Brak uv. Instalacja przez pip...
    python -m pip install -r requirements.txt
)

echo ====================================================
echo Startowanie okna natywnego aplikacji...
echo ====================================================

python desktop.py

if %errorlevel% neq 0 (
    echo [BLAD] Wystapil blad podczas dzialania aplikacji desktopowej.
    pause
)
