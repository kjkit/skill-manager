@echo off
title Antigravity Skills Manager
setlocal enabledelayedexpansion

:: Ustawienie katalogu roboczego i PYTHONPATH
cd /d "%~dp0"
set "PYTHONPATH=%~dp0"

echo ====================================================
echo Uruchamianie Antigravity Skills Manager...
echo ====================================================

:: Sprawdzenie czy Python jest zainstalowany
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [BLAD] Python nie jest zainstalowany lub brak go w zmiennej PATH!
    echo Zainstaluj Python 3.10+ i sprobuj ponownie.
    pause
    exit /b 1
)

:: Sprawdzenie i uzycie uv lub pip
uv --version >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] Wykryto uv! Synchronizacja zaleznosci...
    uv pip install --system -r requirements.txt 2>nul || uv pip install --system --break-system-packages -r requirements.txt 2>nul || python -m pip install -r requirements.txt
) else (
    echo [INFO] Brak uv. Instalacja przez pip...
    python -m pip install -r requirements.txt
)

echo ====================================================
echo Serwer startuje pod adresem: http://127.0.0.1:8000
echo ====================================================

python -m backend.app

if %errorlevel% neq 0 (
    echo [BLAD] Wystapil blad podczas uruchamiania aplikacji.
    pause
)
