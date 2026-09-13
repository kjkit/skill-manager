# Plan Wdrożenia: Natywna Aplikacja Desktopowa z Usunięciem PWA (Desktop Application & Cleanup Plan)

## Cel
Stworzenie dedykowanej **aplikacji desktopowej Windows** (`pywebview` + MS WebView2 Chromium) oraz **usunięcie elementów PWA** (`sw.js`, `manifest.json`), aby uniknąć konfliktów pamięci podręcznej Service Workera z natywnym oknem oraz wyeliminować zamieszanie.

---

## 1. Usunięcie Podejścia PWA (PWA Cleanup)

### Zrozumienie potrzeby usunięcia PWA:
1. **Konflikt Service Workera w okienku natywnym:** Service Worker (`sw.js`) buforuje statyczne pliki (HTML/CSS/JS) w pamięci podręcznej przeglądarki. Podczas uruchamiania okna natywnego `pywebview` może to powodować wyświetlanie nieaktualnego widoku.
2. **Czystość architektury:** Aplikacja ma teraz dedykowany launcher desktopowy `desktop.py` oraz `run_desktop.bat`, więc rejestracja manifestu PWA i Service Workera jest zbędna.

### Pliki do Usunięcia / Modyfikacji w ramach czyszczenia PWA:
- **[DELETE] `frontend/sw.js`**
- **[DELETE] `frontend/manifest.json`**
- **[MODIFY] `frontend/index.html`**: Usunięcie tagów `<link rel="manifest">`, `<meta name="theme-color">` oraz skryptu `navigator.serviceWorker.register('/sw.js')`.
- **[MODIFY] `backend/app.py`**: Usunięcie tras `@app.get("/manifest.json")` oraz `@app.get("/sw.js")`.
- **Zachowanie ikon (`icon-192.png`, `icon-512.png`)**: Zostają wykorzystane jako oficjalne ikony okna i aplikacji desktopowej!

---

## 2. Architektura Natywnej Aplikacji Desktopowej

```mermaid
flowchart TD
    Launcher[run_desktop.bat] -->|Uruchamia| Python[python desktop.py]
    Python -->|1. Wątek Tła Daemon| FastAPI[FastAPI Uvicorn Serwer]
    Python -->|2. Health-check Polling| Wait[Czekanie na 200 OK]
    Wait -->|3. Otwarcie Okna| WebView[Natywne Okno pywebview / MS WebView2]
    WebView -->|Wyświetla UI| UI[Dark Glassmorphic Web UI]
    WebView -->|4. Zamknięcie Okna| Clean[Zatrzymanie Serwera FastAPI + Zwolnienie Portu]
```

---

## 3. Szczegółowe Zmiany w Kodzie

### A. Zależności

#### [MODIFY] `requirements.txt`
```text
fastapi
uvicorn
pywebview>=5.0.0
```

---

### B. Moduł Desktopowy

#### [NEW] `desktop.py`
```python
import sys
import os
import socket
import time
import threading
import urllib.request
import uvicorn
import webview

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

from backend.app import app

class DesktopApp:
    def __init__(self, host="127.0.0.1", default_port=8000):
        self.host = host
        self.port = self._find_free_port(default_port)
        self.server = None
        self.server_thread = None

    def _find_free_port(self, start_port: int) -> int:
        for port in range(start_port, start_port + 50):
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                if s.connect_ex((self.host, port)) != 0:
                    return port
        return start_port

    def _run_server(self):
        config = uvicorn.Config(
            app=app,
            host=self.host,
            port=self.port,
            log_level="warning",
            access_log=False
        )
        self.server = uvicorn.Server(config)
        self.server.run()

    def _wait_for_server(self, timeout=10.0):
        start_time = time.time()
        url = f"http://{self.host}:{self.port}/api/skills"
        while time.time() - start_time < timeout:
            try:
                with urllib.request.urlopen(url, timeout=1.0) as resp:
                    if resp.status == 200:
                        return True
            except Exception:
                time.sleep(0.1)
        return False

    def start(self):
        print(f"[Desktop] Uruchamianie serwera na http://{self.host}:{self.port}...")
        self.server_thread = threading.Thread(target=self._run_server, daemon=True)
        self.server_thread.start()

        if not self._wait_for_server():
            print("[BŁĄD] Serwer FastAPI nie odpowiedział w wyznaczonym czasie.")
            sys.exit(1)

        print("[Desktop] Otwieranie natywnego okna aplikacji...")
        
        window = webview.create_window(
            title="Antigravity Skills Manager",
            url=f"http://{self.host}:{self.port}",
            width=1280,
            height=850,
            min_size=(1024, 720),
            background_color="#06050b",
            resizable=True
        )

        def on_closed():
            print("[Desktop] Zamykanie okna. Zatrzymywanie serwera...")
            if self.server:
                self.server.should_exit = True

        window.events.closed += on_closed
        webview.start(private_mode=False)

if __name__ == "__main__":
    desktop_app = DesktopApp()
    desktop_app.start()
```

---

### C. Launcher Windows

#### [NEW] `run_desktop.bat`
```cmd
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
    echo [BLAD] Python nie jest zainstalowany!
    pause
    exit /b 1
)

uv --version >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] Uzywanie uv do instalacji pywebview...
    uv pip install --system "pywebview>=5.0.0" -r requirements.txt 2>nul || uv pip install --system --break-system-packages "pywebview>=5.0.0" -r requirements.txt 2>nul || python -m pip install -r requirements.txt
) else (
    python -m pip install -r requirements.txt
)

python desktop.py

if %errorlevel% neq 0 (
    echo [BLAD] Wystapil blad podczas dzialania aplikacji desktopowej.
    pause
)
```

---

## Plan Weryfikacji

1. **Usunięcie plików PWA**: Weryfikacja braku `frontend/sw.js` oraz `frontend/manifest.json`.
2. **Kompilacja i Instalacja**: Instalacja `pywebview` oraz sprawdzian `python -m py_compile desktop.py backend/app.py`.
3. **Test Uruchomieniowy**: Uruchomienie `run_desktop.bat` -> Otwarcie natywnego okna `1280x850` z 100% zachowaniem stylistyki WWW.
4. **Test Zamknięcia**: Wyłączenie okna (X) -> Zwolnienie portu i zatrzymanie serwera FastAPI.
