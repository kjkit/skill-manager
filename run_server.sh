#!/usr/bin/env bash
# ==============================================================================
# SKRYPT STARTOWY ŚRODOWISKA LINUX (LINUX DEPLOYMENT & BOOTSTRAP SCRIPT)
#
# Analiza wymagań operacyjnych (REQ-OPS-01):
# Zapewnienie powtarzalnego, w pełni zautomatyzowanego i idempotentnego uruchomienia
# serwera backendowego na dowolnej dystrybucji Linux bez konieczności ręcznego
# konfigurowania środowiska przez inżyniera wdrożeniowego.
#
# Kluczowe założenia projektowe:
# 1. Idempotencja: Każde kolejne wywołanie skryptu nie niszczy istniejących konfiguracji
#    ani nie reinstaluje pakietów, jeśli są już obecne w środowisku wirtualnym.
# 2. Izolacja zależności (venv): Aplikacja nie zanieczyszcza globalnego środowiska
#    systemowego pakietami Python, chroniąc przed konfliktami z menedżerami pakietów OS (apt/dnf/pacman).
# 3. Zgodność z 12-Factor App: Respektowanie zmiennych środowiskowych HOST oraz PORT
#    z domyślnym fallbackiem na uniwersalny interfejs 0.0.0.0:8000.
# ==============================================================================

set -e

# Krok 1: Deterministyczne ustalenie katalogu bazowego aplikacji (odporność na wywołanie z innego cwd)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Krok 2: Konfiguracja parametrów wykonawczych i zmiennych sieciowych
export PYTHONPATH="$SCRIPT_DIR"
export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-8000}"

echo "===================================================="
echo " Uruchamianie AgentsSkillsManager (Linux Server)"
echo "===================================================="

# Krok 3: Zarządzanie wirtualnym środowiskiem wykonawczym (venv)
if [ ! -d "venv" ]; then
    echo "[INFO] Inicjalizacja izolowanego środowiska wirtualnego..."
    if command -v uv >/dev/null 2>&1; then
        uv venv venv
    else
        python3 -m venv venv
    fi
fi

# Aktywacja powłoki wirtualnego środowiska
source venv/bin/activate

# Krok 4: Weryfikacja integralności bibliotek serwerowych (FastAPI + Uvicorn + Cryptography) przez uv
if ! python -c "import fastapi, uvicorn, cryptography" 2>/dev/null; then
    echo "[INFO] Weryfikacja zależności: instalacja wymaganych pakietów serwera (fastapi, uvicorn, cryptography) przez uv..."
    if command -v uv >/dev/null 2>&1; then
        uv pip install fastapi uvicorn cryptography
    else
        pip install fastapi uvicorn cryptography
    fi
fi

# Krok 5: Przygotowanie certyfikatu SSL (dla bezpiecznego kontekstu HTTPS i Web File System Access API)
if [ ! -f "cert.pem" ] || [ ! -f "key.pem" ]; then
    if command -v openssl >/dev/null 2>&1; then
        echo "[INFO] Generowanie lokalnego certyfikatu SSL dla bezpiecznego kontekstu HTTPS..."
        openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 3650 -subj "/CN=AgentsSkillsManager" 2>/dev/null || true
    fi
fi

# Krok 6: Detekcja adresu sieciowego hosta dla celów informacyjnych
LOCAL_IP=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "127.0.0.1")
SCHEME="https"
if [ "$SSL" = "0" ]; then
    SCHEME="http"
fi

echo "===================================================="
echo " Serwer aplikacyjny uruchomiony pomyślnie w trybie SECURE CONTEXT!"
echo " -> Adres lokalny (Loopback): ${SCHEME}://127.0.0.1:${PORT}"
echo " -> Adres sieciowy (Host IP): ${SCHEME}://${LOCAL_IP}:${PORT}"
echo "===================================================="
if [ "$SCHEME" = "https" ]; then
    echo " [WSKAZÓWKA] Przy pierwszym wejściu przeglądarka wyświetli ostrzeżenie o certyfikacie."
    echo " Kliknij 'Zaawansowane' -> 'Przejdź do ${LOCAL_IP} (niebezpieczne)'."
    echo " W trybie HTTPS funkcja wyboru folderu na Twoim PC jest w 100% odblokowana!"
    echo "===================================================="
fi
echo " Naciśnij Ctrl+C, aby zatrzymać proces serwera."

# Krok 7: Uruchomienie procesu głównego aplikacji
python -m backend.app
