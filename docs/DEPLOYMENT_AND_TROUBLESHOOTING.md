# 📘 Kompendium Wiedzy i Przewodnik Operacyjny (Deployment & Troubleshooting)
> **AgentsSkillsManager (v2.2.3)**  
> *Data aktualizacji: 2026-10-05*  
> *Cel dokumentu: Przenośna baza wiedzy dla sesji z innych maszyn, instrukcje wdrożeniowe i rejestr rozwiązanych problemów.*

---

## 1. 🏗️ Architektura Systemu i Główne Koncepcje

- **Rola projektu**: Zaawansowany menedżer umiejętności (**AgentsSkillsManager**) dla agentów AI:
  - **Google Antigravity / Gemini CLI (`agy`)** – globalnie w `%USERPROFILE%/.gemini/antigravity-cli/skills` lub lokalnie w `<projekt>/.agents/skills`.
  - **Claude Code / Desktop (`claude`)** – globalnie w `%USERPROFILE%/.claude/skills` lub lokalnie w `<projekt>/.claude/skills`.
- **Wymiary działania**:
  - **Tryb Desktop (GUI Windows)**: `python desktop.py` / `run_desktop.bat` (silnik `pywebview`).
  - **Tryb Web Localhost**: `python backend/app.py` / `run.bat` (`http://localhost:8000`).
  - **Tryb Serwerowy Linux (Headless)**: `run_server.sh` (`http://0.0.0.0:8000`), zaprojektowany pod serwery domowe / Raspberry Pi / kontenery.
- **SDD (Spec-Driven Development)**:
  - Głównym źródłem prawdy (SSOT) jest plik [`docs/LIVE_SPECS.md`](LIVE_SPECS.md).
  - Wszelkie zmiany architektoniczne, nowe endpointy i reguły bezpieczeństwa **muszą** być rejestrowane w tym pliku.

---

## 2. 🍓 Wdrożenie Serwerowe na Ubuntu (Raspberry Pi ARM64)

### 2.1. Środowisko Uruchomieniowe (Host Reference)
- **Użytkownik na serwerze**: `konrad`
- **Ścieżka instalacji**: `/home/konrad/skill-manager`
- **Wersja Pythona**: Python 3.8+ (pełna kompatybilność dzięki `from __future__ import annotations` i `typing`)
- **Port domyślny**: `8000` (konfigurowalny przez zmienną środowiskową `PORT`)
- **Interfejs sieciowy**: `0.0.0.0` (dostępny w sieci lokalnej pod adresem IP malinki, np. `http://192.168.1.119:8000`)

### 2.2. Klonowanie Prywatnego Repozytorium z GitHub
Ponieważ repozytorium jest prywatne, GitHub wymaga autoryzacji tokenem Personal Access Token (PAT) lub kluczem SSH:
```bash
git clone https://<TWÓJ_TOKEN_GH>@github.com/kjkit/skill-manager.git
cd skill-manager
```

### 2.3. Uruchomienie Serwera (`run_server.sh`)
Skrypt [`run_server.sh`](../run_server.sh) jest idempotentny i automatyczny:
1. Sprawdza obecność wirtualnego środowiska `venv` (tworzy je za pomocą `uv` lub `python3 -m venv`).
2. Instaluje zależności: `fastapi` oraz `uvicorn`.
3. Wykrywa IP lokalne hosta w sieci LAN.
4. Uruchamia backend poleceniem `python -m backend.app` nasłuchując na `0.0.0.0:8000`.

```bash
chmod +x run_server.sh
./run_server.sh
```

### 2.4. Konfiguracja Usługi Systemowej (`systemd`) dla Pracy 24/7
Plik konfiguracyjny: `/etc/systemd/system/skill-manager.service`

```ini
[Unit]
Description=AgentsSkillsManager Headless Server
After=network.target

[Service]
Type=simple
User=konrad
WorkingDirectory=/home/konrad/skill-manager
ExecStart=/home/konrad/skill-manager/run_server.sh
Restart=always
RestartSec=5
Environment=PYTHONPATH=/home/konrad/skill-manager
Environment=HOST=0.0.0.0
Environment=PORT=8000

[Install]
WantedBy=multi-user.target
```

**Komendy zarządzania usługą:**
```bash
# Przeładowanie i start
sudo systemctl daemon-reload
sudo systemctl enable --now skill-manager

# Weryfikacja stanu
sudo systemctl status skill-manager

# Logi na żywo
journalctl -u skill-manager -f

# Restart po aktualizacji kodu
cd /home/konrad/skill-manager && git pull origin main
sudo systemctl restart skill-manager
```

---

## 3. 🛡️ Baza Rozwiązanych Problemów (Troubleshooting Log)

### Problem 1: `TypeError: 'type' object is not subscriptable` na Pythonie 3.8
- **Objaw**: Podczas uruchamiania serwera na maszynie z Pythonem 3.8 (np. Ubuntu 20.04 LTS) w `config.py` wywalało błąd przy `list[str]` i `str | Path`.
- **Przyczyna**: Zapis generyków `list[...]` i unii `|` bez modułu `typing` został wprowadzony dopiero w Pythonie 3.9/3.10+.
- **Rozwiązanie**:
  - We wszystkich plikach backendu dodano `from __future__ import annotations`.
  - Użyto standardowych typów z modułu `typing`: `List[str]`, `Optional[str]`, `Union[str, Path]`, `Dict[str, Any]`.
  - W modelach Pydantic (np. `CreateProfileRequest`) zmieniono `skills: list[str]` na `skills: List[str]`.

### Problem 2: Błąd `500 NameError: name 'resolve_repo_path' is not defined`
- **Objaw**: Endpoint `GET /api/repositories` rzucał błąd 500 przy próbie pobrania listy repozytoriów.
- **Przyczyna**: W `backend/app.py` brakowało importu funkcji `resolve_repo_path` z `backend.repositories`.
- **Rozwiązanie**: Zaimportowano `resolve_repo_path` w `backend/app.py` i dodano test regresyjny `test_repositories_endpoint` w `tests/test_skills_manager.py`.

### Problem 3: Blokady antywirusa (Windows Defender / EDR - `WinError 225`) i błędy Git
- **Objaw**: Pliki znikały z dysku (w `git status` widoczne jako `deleted`), a próby ich odczytania powodowały błędy uprawnień lub `ERROR_VIRUS_INFECTED`.
- **Zidentyfikowane źródła**:
  1. `skills/attack-chain/references/evasion-cheatsheet.md` w `agentic-awesome-skills`: zawierało jawne procedury omijania EDR/AV (`SysWhispers3`, `HellsGate`, `Patch EtwEventWrite`, `AMSI bypass`).
  2. `dashboard/public/component-content/mods/security/jev-vercel-sandbox.json` w `davila7-skills`: zawierało testowe payloady (koparki `miner`, command injection `rm -rf /`, pocięte w base64 binarki).
- **Rozwiązanie (REQ-REPO-06)**:
  - Rozszerzono `REPO_EXCLUDED_PATTERNS` w `backend/repositories.py` o `attack-chain`, `evasion-cheatsheet` oraz `jev-vercel-sandbox`.
  - Wdrożono maski wielopoziomowe w `git sparse-checkout` (`!**/*{ex}*/**`, `!**/*{ex}*`) + `git sparse-checkout reapply`.
  - Rozszerzono filtr rozpakowywania strumienia ZIP (fallback) oraz fizyczne czyszczenie plików i katalogów na dysku.
  - Zaktualizowano silnik skanowania i blokadę instalacji w `backend/skills.py`.

---

## 4. 🧪 Weryfikacja Jakości i Testy

Przed każdym pushem i po wdrożeniu zmian należy zweryfikować stan projektu:
```bash
# Uruchomienie pełnego pakietu 25 testów jednostkowych
python -m unittest discover tests

# Weryfikacja składni JavaScript
node --check frontend/js/app.js
node --check frontend/js/i18n.js
```
Wszystkie testy powinny kończyć się wynikiem `OK`.
