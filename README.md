# 🚀 AgentsSkillsManager

> **Zaawansowany Menedżer Umiejętności (Supermanager & SecOps)** dla asystentów agentowych AI — **Google Antigravity CLI (`agy`)** oraz **Claude AI (`Claude Code` / `Claude Desktop`)**.
> 
> *Full-featured dual-agent skill catalog, security guardrails, custom stacks, and 3-way merge updater.*

[![License: MIT](https://img.shields.io/badge/License-MIT-purple.svg)](LICENSE)
[![Python 3.10+](https://img.shields.io/badge/python-3.10+-blue.svg)](https://www.python.org/downloads/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688.svg)](https://fastapi.tiangolo.com)
[![Spec-Driven Development](https://img.shields.io/badge/Spec--Driven%20Development-LIVE__SPECS.md-orange.svg)](docs/LIVE_SPECS.md)
[![i18n: PL & EN](https://img.shields.io/badge/i18n-PL%20%7C%20EN-green.svg)](#-pełna-dwujęzyczność-i18n--internationalization)

> 📖 **Spec-Driven Development (SDD)**: Projekt rozwijany jest w oparciu o żywą specyfikację będącą pojedynczym źródłem prawdy (SSOT). Pełną architekturę techniczną, kontrakty API oraz wymagania znajdziesz w dokumencie [docs/LIVE_SPECS.md](docs/LIVE_SPECS.md).

Aplikacja pozwala na błyskawiczne przeglądanie, wyszukiwanie (scoring wielosłowny AND), instalację jednym kliknięciem, audyt bezpieczeństwa (Snyk & Trust Score), zarządzanie regułami agentów (Guardrails), instalację zestawów narzędzi (Skill Bundles) oraz bezpieczną aktualizację z zachowaniem autorskich zmian użytkownika (3-Way Merge).

---

## ⚡ Główne Funkcje

### 🤖 Podwójne Wsparcie dla Ekosystemów AI
- **Google Gemini / Antigravity CLI (`agy`)**: Instalacja skilli w katalogu `%USERPROFILE%\.gemini\antigravity-cli\skills\`.
- **Claude AI (`Claude Code` & Desktop)**: Instalacja skilli w katalogu `%USERPROFILE%\.claude\skills\`.
- Szybki przełącznik systemów `[Gemini (agy)]` / `[Claude (Claude Code)]` na bieżąco filtruje i wizualizuje stan instalacji.

### 🌐 Pełna Dwujęzyczność (i18n / PL & EN)
- **Automatyczna detekcja języka**: Aplikacja wykrywa język przeglądarki (`navigator.language`) — dla języka polskiego uruchamia się w wersji `PL`, dla pozostałych domyślnie w wersji `EN`.
- **Przełącznik w nagłówku**: Wygodny selektor `[PL] [EN]` z trwałym zapisem wyboru w `localStorage`.
- **Prezentacja kategorii**: Automatyczne tłumaczenie kategorii w widoku (np. *Programowanie & Kod* ➔ *Programming & Code*, *AI & Agentowe* ➔ *AI & Agentic*).
- **100% przetłumaczonego interfejsu**: Etykiety, filtry, odznaki, 7 okien modalnych, komunikaty o błędach i powiadomienia Toast.

### 📁 Wsparcie dla Projektów Lokalnych (Project Context)
- Przełączanie między instalacją **globalną** a **wskazanym projektem lokalnym** (`.agents/skills` lub `.claude/skills`).
- Wbudowany eksplorator folderów z szybkimi skrótami (Desktop, Dokumenty, Dyski, Projekty) i walidacją ścieżek.
- Filtry statusów: *Wszystkie*, *Zainstalowane*, *W projekcie*, *Globalnie*, *Niezainstalowane*, *Do aktualizacji*, *Uwaga: podatność!*, *Skille bez podatności*.

### 🛡️ Bezpieczeństwo, Trust Score & SecOps Guardrails
- **Wskaźnik Zaufania (Trust Score)**: Każdy skill otrzymuje punktową ocenę bezpieczeństwa (🟢 Bezpieczny `0-15`, 🟡 Skrypty powłoki `16-45`, 🔴 Zagrożenie `46+`).
- **Detekcja Zagrożeń (Static Security Audit)**: Wykrywanie prompt injection, jailbreaków, wycieków tokenów API/sekretów oraz ryzykownych poleceń powłoki (`rm -rf`, `curl | sh`, `powershell IEX`).
- **Integracja ze skanerem Snyk®**: Automatyczne skanowanie repozytoriów w tle (`uvx snyk-agent-scan@latest`) z podglądem wykrytych podatności CVE.
- **Strażnik Reguł (Guardrails)**: Zarządzanie twardymi politykami pracy agentów AI (np. blokada samowolnego `git commit/push`, zamykanie procesów serwerowych, bezpieczne renderowanie szablonów).

### 📦 Pakiety i Stosy Narzędzi (Skill Bundles)
- Predefiniowane pakiety narzędzi gotowe do instalacji jednym kliknięciem:
  - **Fullstack Web & UI Stack** (`frontend-design`, `impeccable`, `ui-ux-pro-max-skills`)
  - **Python 3.12+ & AI Agent Stack** (`python-pro`, `007`, `taste-skills`)
  - **DevOps & Cloud Superpowers** (`obra-superpowers-skills`, `security-auditor`)
- **Zapisywanie własnych stosów**: Możliwość zapisania aktualnie aktywnego zestawu narzędzi jako profil wielokrotnego użytku.

### ➕ Kreator Skilli (Skill Crafter) & Edytor SKILL.md
- **Skill Crafter**: Formularz tworzenia nowych skilli z automatycznym generowaniem nagłówka YAML frontmatter, kategoryzacją, triggerami i instrukcjami.
- **Wbudowany edytor Markdown**: Bezpośrednia edycja plików `SKILL.md` w aplikacji ze skrótem `Ctrl+S`, licznikiem znaków i kopiowaniem ścieżki.

### ✏️ 3-Way Merge i Masowe Operacje (Batch Actions)
- **3-Way Merge Updater**: Podczas aktualizacji skilla algorytm scalający (`difflib.SequenceMatcher`) automatycznie integruje nowości z repozytorium, chroniąc autorskie modyfikacje użytkownika.
- **Masowa Deinstalacja (Batch Uninstall)**: Zaznaczanie wielu skilli jednocześnie za pomocą checkboxów z animowanym paskiem postępu.

---

## 🛠️ Jak uruchomić aplikację?

### 1. Wymagania
* **Python 3.10+** (zaznacz opcję *Add Python to PATH* podczas instalacji).
* Opcjonalnie: `uv` (błyskawiczny menedżer pakietów Python).

### 2. Uruchomienie

#### A. Wersja Desktop (Natywne okno Windows)
Uruchom plik `run_desktop.bat` lub wpisz w konsoli:
```bash
python desktop.py
```
Aplikacja znajdzie wolny port TCP, uruchomi w tle serwer FastAPI i wyświetli eleganckie okno `pywebview`.

#### B. Wersja Przeglądarkowa (Web Server)
Uruchom plik `run.bat` lub wpisz:
```bash
python backend/app.py
```
Następnie otwórz w przeglądarce:  
👉 **[http://localhost:8000](http://localhost:8000)**

---

## ⌨️ Skróty Klawiszowe

| Skrót | Akcja |
| :--- | :--- |
| `/` | Błyskawiczne przejście do pola wyszukiwania |
| `Escape` | Zamknięcie aktywnego okna modalnego lub wyczyszczenie wyszukiwania |
| `Ctrl + S` | Szybki zapis zmian w edytorze `SKILL.md` |

---

## 🏛️ Architektura Projektu

```text
SKILLE/
├── backend/                      # Logika serwerowa (FastAPI)
│   ├── app.py                    # Endpointy REST API, middleware, routing i statyki
│   ├── skills.py                 # Skanowanie, 3-way merge, instalacja i synchronizacja
│   ├── repositories.py           # Obsługa repozytoriów git, klonowanie, gwiazdki GitHub, Snyk
│   ├── profiles.py               # Obsługa pakietów skilli (Skill Bundles & Stacks)
│   ├── rules_guard.py            # Strażnik reguł agentów AI (SecOps & Guardrails)
│   ├── security.py               # Audyt statyczny, kalkulacja Trust Score & reguły podatności
│   ├── fs_explorer.py            # Wbudowany eksplorator systemu plików
│   ├── select_folder.py          # Natywny selektor katalogów
│   ├── adapters.py               # Asynchroniczna adaptacja skryptów powłoki pod OS
│   └── config.py                 # Konfiguracja środowiska, ścieżki i mapowanie kategorii
├── frontend/                     # Modułowy interfejs WWW & Desktop
│   ├── index.html                # Główny szablon z semantyką ARIA i znacznikami i18n
│   ├── explore_dir.html          # Szablon podglądu katalogu
│   ├── explore_file.html         # Szablon podglądu pojedynczego pliku
│   ├── css/                      # Arkusze stylów
│   │   └── styles.css            # Style, design tokeny, ciemny motyw, animacje 60fps
│   ├── js/                       # Logika JavaScript i lokalizacja
│   │   ├── app.js                # Logika UI, dynamiczne renderowanie, filtry, okna dialogowe
│   │   └── i18n.js               # Moduł internacjonalizacji (słowniki PL/EN, detekcja, switch)
│   └── assets/                   # Zasoby graficzne i ikony
│       ├── icon-192.png
│       └── icon-512.png
├── docs/                         # Dokumentacja projektowa i raporty
│   ├── plans/                    # Zatwierdzone plany architektoniczne
│   └── reports/                  # Raporty biznesowe i analityczne (docx/pdf)
├── scripts/                      # Skrypty narzędziowe i automatyzacji
│   └── build_exe.py              # Kompilator wersji samodzielnej .EXE
├── tests/                        # Testy jednostkowe i integracyjne
│   ├── test_skills_manager.py           # Testy menedżera umiejętności
│   ├── test_profiles_and_guardrails.py  # Testy profili i strażnika reguł
│   ├── test_security_analyzer.py        # Testy analizatora bezpieczeństwa i Trust Score
│   └── test_search_algorithm.js         # Testy algorytmu scoringu wyszukiwania (AND)
├── profiles.json                 # Baza profili i pakietów narzędzi
├── repositories.json             # Rejestr repozytoriów skilli ze statystykami gwiazdek
├── pyproject.toml                # Standard PEP 518/621 + konfiguracja pytest/ruff
├── requirements.txt              # Standardowa lista zależności pip
├── desktop.py                    # Wrapper desktopowy z oknem pywebview
├── build.bat                     # 1-click skrót budowania wersji .EXE
├── run.bat                       # 1-click skrót startu serwera webowego (Windows)
├── run_desktop.bat               # 1-click skrót startu aplikacji desktopowej (Windows)
├── run_server.sh                 # 1-click start serwera produkcyjnego na Linux
├── LICENSE                       # Licencja MIT
└── README.md                     # Dokumentacja projektu
```

---

## 🐧 Wdrożenie na Systemach Linux (Linux Server Deployment)

Aplikacja jest w pełni kompatybilna z dowolną dystrybucją systemu Linux (Ubuntu, Debian, Fedora, Arch, CentOS/RHEL, WSL2 itp.) i działa jako lekki serwer webowy (headless):

1. **Uruchomienie jednym poleceniem:**
```bash
chmod +x run_server.sh
./run_server.sh
```
Skrypt automatycznie inicjalizuje wirtualne środowisko `venv`, weryfikuje zależności (`fastapi`, `uvicorn`) i uruchamia serwer na interfejsie sieciowym.

2. **Dostęp do aplikacji:**
Domyślnie serwer nasłuchuje na porcie `8000`:
- Dostęp lokalny: `http://127.0.0.1:8000`
- Dostęp sieciowy: `http://<IP_SERWERA>:8000`

Konfiguracja portu i hosta przez zmienne środowiskowe:
```bash
HOST=127.0.0.1 PORT=8080 ./run_server.sh
```

3. **Uruchamianie w tle jako usługa systemowa (`systemd`):**
Plik `/etc/systemd/system/agents-skills-manager.service`:
```ini
[Unit]
Description=AgentsSkillsManager Server
After=network.target

[Service]
Type=simple
User=appuser
WorkingDirectory=/opt/skill-manager
ExecStart=/opt/skill-manager/venv/bin/python -m backend.app
Restart=always
RestartSec=5
Environment=PYTHONPATH=/opt/skill-manager
Environment=HOST=0.0.0.0
Environment=PORT=8000

[Install]
WantedBy=multi-user.target
```

---

## 🧪 Testy

Uruchomienie pełnego zestawu testów backendu:
```bash
python -m unittest discover tests
```

Weryfikacja składni JavaScript:
```bash
node --check frontend/js/i18n.js && node --check frontend/js/app.js
```

---

## 📦 Kompilacja do Pliku .EXE (Windows)

Aplikację można spakować do samodzielnego pliku wykonywalnego Windows (`release/AgentsSkillsManager.exe`):
```bash
python scripts/build_exe.py
# lub używając skrótu:
build.bat
```

---

## ⚖️ Noty Prawne i Znaki Towarowe

- **Snyk®**: Nazwa oraz znak towarowy *Snyk* należą do firmy **Snyk Limited**. Niniejszy projekt jest niezależnym oprogramowaniem open-source i nie jest powiązany z firmą Snyk Limited.
- **Google Antigravity / Gemini & Anthropic Claude**: Nazwy i znaki *Google*, *Gemini*, *Anthropic*, *Claude* oraz *Claude Code* należą do ich odpowiednich właścicieli (Google LLC oraz Anthropic PBC).

---

## 📄 Licencja

Projekt udostępniany jest na licencji **[MIT](LICENSE)**.
