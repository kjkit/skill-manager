@echo off
title Antigravity Skills Manager
echo ====================================================
echo Uruchamianie Antigravity Skills Manager...
echo ====================================================

:: Sprawdzenie czy Python jest zainstalowany
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [BLAD] Python nie jest zainstalowany lub nie zostal dodany do zmiennej srodowiskowej PATH!
    echo Zainstaluj Python i sprobuj ponownie.
    pause
    exit /b 1
)

:: Sprawdzenie czy uv jest zainstalowany
uv --version >nul 2>&1
if %errorlevel% equ 0 (
    echo Wykryto narzedzie uv! Szybkie instalowanie zaleznosci...
    uv pip install --system -r requirements.txt
) else (
    echo Narzedzie uv nie jest zainstalowane. Instalowanie tradycyjne (pip)...
    python -m pip install -r requirements.txt
)

echo ====================================================
echo Serwer startuje pod adresem: http://localhost:8000
echo ====================================================
python -m backend.app

pause
