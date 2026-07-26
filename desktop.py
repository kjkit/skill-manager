import sys
import os
import socket
import time
import threading
import urllib.request
import uvicorn
import webview

# Ustawienie ścieżek bazowych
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
        """Znajduje wolny port TCP dla serwera FastAPI."""
        for port in range(start_port, start_port + 50):
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                if s.connect_ex((self.host, port)) != 0:
                    return port
        return start_port

    def _run_server(self):
        """Uruchamia Uvicorn w osobnym wątku."""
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
        """Czeka na pełne uruchomienie FastAPI przed otwarciem okna."""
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
        """Startuje serwer w tle oraz otwiera okno pywebview."""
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
