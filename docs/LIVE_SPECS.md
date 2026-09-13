# ==============================================================================
# LIVE PROJECT SPECIFICATION (LIVE_SPECS.md)
# Single Source of Truth (SSOT) & Spec-Driven Development (SDD)
# ==============================================================================
# System: AgentsSkillsManager
# Status: PRODUCTION-READY / LIVING SPECIFICATION
# Ostatnia Aktualizacja: 2026-09-13
# Wersja Specyfikacji: 2.1.0
# Rola: Główna Specyfikacja Architektoniczna, Funkcjonalna i Operacyjna
# ==============================================================================

## 1. PROTOKÓŁ SPEC-DRIVEN DEVELOPMENT (SDD)

Niniejszy dokument stanowi **Żywą Specyfikację Projektu (Live Specifications)** i jedyne oficjalne źródło prawdy (**Single Source of Truth - SSOT**) dla projektu **AgentsSkillsManager**.

### 1.1. Kluczowe Zasady SDD dla Zespołu i Agentów AI:
1. **Spec-First & Spec-Sync**: Każda modyfikacja kodu (dodanie endpointu, zmiana logiki biznesowej, refaktoryzacja UI, nowa reguła bezpieczeństwa) **MUSI** zostać natychmiast odzwierciedlona w tym dokumencie.
2. **Zakaz Ukrytej Logiki**: Kod nie może implementować zachowań sprzecznych z niniejszą specyfikacją ani zachowań, które nie zostały w niej zdefiniowane.
3. **Integralność Architektoniczna**: Decyzje projektowe (Architecture Decision Records - ADR) są rejestrowane bezpośrednio w sekcjach tego dokumentu z uzasadnieniem technicznym i biznesowym.
4. **Identyfikowalność Wymagań (Traceability)**: Każda funkcja w kodzie backendu i frontendu odwołuje się do identyfikatorów wymagań (`REQ-*`).
5. **Wymóg Zarządzania Pakietami przez `uv` (Standard PKG-UV-01)**:
   * Wszelkie instalacje pakietów Python, zarządzanie środowiskami wirtualnymi (`venv`) oraz synchronizacja zależności **MUSZĄ** być wykonywane za pomocą ultraszybkiego menedżera `uv` (np. `uv pip install ...`, `uv venv`, `uv run`, `uvx`).
   * Zastosowanie tradycyjnego `pip` jest traktowane jako przestarzałe i dopuszczalne wyłącznie jako awaryjny fallback, gdy `uv` nie jest zainstalowane w środowisku hosta.

---

## 2. WIZJA PRODUKTU I ARCHITEKTURA BIZNESOWA

### 2.1. Definicja i Cel Systemu
**AgentsSkillsManager** to zaawansowana platforma klasy enterprise do zarządzania, synchronizacji, audytu bezpieczeństwa SecOps, adaptacji i orkiestracji modułów rozszerzeń (tzw. **Agent Skills** / Umiejętności) dla wiodących środowisk autonomicznych agentów AI:
* **Google Antigravity / Gemini CLI (`agy`)**
* **Anthropic Claude Code (`claude`)**

Aplikacja rozwiązuje problem fragmentacji repozytoriów skilli open-source, braku weryfikacji bezpieczeństwa kodu uruchamianego przez agentów, konfliktów nazewniczych w środowiskach wielorepozytoryjnych oraz konieczności ręcznego dostosowywania procedur shell pomiędzy systemami operacyjnymi (POSIX <-> Windows).

### 2.2. Macierz Wymiarów Środowiskowych

```mermaid
matrix
    title Macierz Zarządzania Skillami w AgentsSkillsManager
```

```
+-----------------------------------+---------------------------------------------------+---------------------------------------------------+
| Środowisko Docelowe / Zasięg      | Zasięg Globalny (Global Scope)                    | Zasięg Projektowy (Project Scope)                 |
+-----------------------------------+---------------------------------------------------+---------------------------------------------------+
| Google Antigravity (Gemini CLI)   | %USERPROFILE%/.gemini/antigravity-cli/skills/      | <project_root>/.agents/skills/                    |
|                                   | (lub ~/.gemini/antigravity-cli/skills/)           |                                                   |
+-----------------------------------+---------------------------------------------------+---------------------------------------------------+
| Claude Code (Anthropic)           | %USERPROFILE%/.claude/skills/                     | <project_root>/.claude/skills/                    |
|                                   | (lub ~/.claude/skills/)                           |                                                   |
+-----------------------------------+---------------------------------------------------+---------------------------------------------------+
```

### 2.3. Tryby Działania (Deployment Modes)
1. **Tryb Desktop (GUI Okienkowe)**: Uruchamiany przez `desktop.py` lub `AgentsSkillsManager.exe` z natywnym oknem renderowanym przez `pywebview` (silnik WebView2 na Windows / WebKit na Linux).
2. **Tryb Web Localhost (SPA)**: Uruchamiany przez `run.bat` (`http://localhost:8000`), lekka aplikacja w przeglądarce.
3. **Tryb Serwerowy Linux / LAN (Headless Server)**: Uruchamiany przez `run_server.sh` z bindowaniem do `0.0.0.0:8000`, wirtualnym środowiskiem `venv`, wsparciem dla `systemd` i izolacją sieciową bez wystawiania portów poza router.

---

## 3. ARCHITEKTURA SYSTEMOWA I DEKOMPOZYCJA MODUŁÓW

```mermaid
graph TD
    UI[Frontend: Vanilla JS + CSS3 + HTML5 SPA]
    DESKTOP[Wrapper Desktop: pywebview]
    API[FastAPI Gateway: backend/app.py]
    
    subgraph Core Domain Modules
        SKILLS[Skills Engine: backend/skills.py]
        REPOS[Repositories & Sync: backend/repositories.py]
        ADAPT[AI Adapters Engine: backend/adapters.py]
        SEC[SecOps & Trust Score: backend/security.py]
        PROF[Profiles Stack-as-Code: backend/profiles.py]
        GUARD[Rules Guard PEP: backend/rules_guard.py]
        FS[File System Explorer: backend/fs_explorer.py]
    end
    
    subgraph Storage Layer
        CFG_REPOS[(repositories.json)]
        CFG_PROFS[(profiles.json)]
        CACHE_STARS[(stars_cache.json)]
        CACHE_VERS[(versions_cache.json)]
        AUDIT_SNYK[(snyk_scan.json)]
        FS_LOCAL[System Plików / Repozytoria Git]
    end

    DESKTOP --> UI
    UI -->|HTTP REST / JSON| API
    API --> SKILLS
    API --> REPOS
    API --> ADAPT
    API --> SEC
    API --> PROF
    API --> GUARD
    API --> FS
    
    REPOS --> CFG_REPOS
    REPOS --> CACHE_STARS
    REPOS --> FS_LOCAL
    SKILLS --> CACHE_VERS
    SKILLS --> FS_LOCAL
    PROF --> CFG_PROFS
    SEC --> AUDIT_SNYK
```

### 3.1. Warstwa Prezentacji (Frontend)
* **Kompaktowa Architektura Bezframeworkowa**: Czysty HTML5, zaawansowany CSS3 (Dark Theme z paletą Slate/Emerald/Indigo) oraz modularny Vanilla ES6+ JavaScript.
* **Brak Zależności od Ciężkich Frameworków**: Wybór podyktowany wymaganiami wydajnościowymi silników WebView oraz natychmiastowym czasem ładowania (<100ms) i zerowym narzutem bundlera w środowiskach deweloperskich.
* **Internacjonalizacja (i18n)**: Dwujęzyczność (PL / EN) z automatyczną detekcją preferencji przeglądarki, trwałością w `localStorage` i deklaratywnym bindowaniem `data-i18n*`.
* **Wirtualizacja DOM (Chunking)**: Paginacja wirtualna co 60 elementów (`SKILLS_PAGE_CHUNK = 60`) sprzężona z `IntersectionObserver` eliminująca spadki FPS przy ponad 2000 skilli.
* **Asynchroniczne Dialogi**: Autorski podsystem modali oparty na `Promise<boolean>` zastępujący synchroniczne, blokujące metody `alert()`/`confirm()`/`prompt()`.

### 3.2. Warstwa API Gateway (Backend)
* **Framework**: FastAPI (Python 3.10–3.12+) z uvicorn jako serwerem ASGI.
* **Polityka Pamięci Podręcznej (Cache Busting)**: Middleware wstrzykujący twarde nagłówki `Cache-Control: no-store, no-cache, must-revalidate` uniemożliwiające serwowanie nieaktualnego stanu w widokach WebView.
* **Współbieżność Rozruchu**: Asynchroniczne wątki tła (`daemon=True`) dla pobierania metadanych GitHub i synchronizacji repozytoriów, zapewniające natychmiastową responsywność serwera po starcie.

---

## 4. KATALOG WYMAGAŃ FUNKCJONALNYCH

### 4.1. Moduł Skilli i Katalogu (Skills Catalog)
* **REQ-CAT-01: Dwupoziomowe Odkrywanie Skilli (Two-Tier Discovery)**
  * *Fast-path*: Jeśli repozytorium posiada plik `skills.json` lub indeks w `README.md`, skille są indeksowane w czasie $O(1)$.
  * *Deep-walk fallback*: Rekurencyjne przeszukiwanie drzewa katalogów w poszukiwaniu wzorców `SKILL.md` z limitem głębokości (zapobieganie pętlom symlinków).
* **REQ-CAT-02: Kompozytowy Klucz Główny (Composite Primary Key)**
  * Każdy skill w katalogu identyfikowany jest przez unikalny klucz `${repo_name}:${path}`.
  * Zapobiega to kolizjom, gdy dwa niezależne repozytoria posiadają skille o tej samej nazwie handlowej (np. `github-actions`).
* **REQ-CAT-03: Silnik Wyszukiwania i Ważonego Rankingu (Weighted Relevance Search)**
  * Wielosłowna koniunkcja `Boolean AND` – każdy token zapytania musi występować w atrybutach skilla.
  * Punktacja: Exact Match w nazwie (1000 pkt) > Prefix Match w nazwie (500 pkt) > Exact Match w kategorii/tagu (100 pkt) > Częściowe dopasowanie w opisie (15 pkt) + booster reputacji repozytorium $\min(\log_{10}(\text{stars} + 1) \cdot 5, 25)$.
* **REQ-CAT-04: Filtrowanie Wielowymiarowe**
  * Koniunkcja 4 wymiarów w locie: Wyszukiwanie tekstowe $\land$ Kategoria tematyczna $\land$ Repozytorium źródłowe $\land$ Status instalacji (`all`, `installed`, `installed-project`, `installed-global`, `not-installed`, `to-update`, `vulnerable`, `clean`).
* **REQ-CAT-05: Wbudowany Edytor SKILL.md (In-App IDE)**
  * Bezpośredni podgląd i edycja instrukcji Markdown w oknie modalnym.
  * Śledzenie stanu niespójności (`isSkillEditorDirty`), skrót `Ctrl+S` / `Cmd+S`, licznik znaków i ochrona przed utratą zmian.

### 4.2. Cykl Życia i Instalacja Skilli (Lifecycle & Installation)
* **REQ-INS-01: Rozstrzyganie Zasięgu (Scope Resolution)**
  * Wsparcie dla instalacji globalnej w profilu użytkownika OS oraz instalacji projektowej w aktywnym repozytorium kodu.
  * Dialog wyboru zasięgu z wykrywaniem czy dany projekt posiada już zainstalowany skill.
* **REQ-INS-02: Trójdrożne Rozstrzyganie Konfliktów (3-Way Merge)**
  * Jeśli użytkownik zmodyfikował lokalny plik `SKILL.md` (`is_customized = True`), instalator zachowuje zmiany użytkownika i zapisuje nową wersję z rozszerzeniem `.incoming.md` lub wykonuje inteligentne łączenie.
* **REQ-INS-03: Asynchroniczna Adaptacja AI (AI Agent CLI Adaptation)**
  * Po skopiowaniu plików, jeśli w systemie zainstalowany jest CLI `agy` lub `claude`, uruchamiany jest proces tła tłumaczący składnię POSIX (np. `sed`, `grep`, `export`) na natywne polecenia Windows PowerShell / CMD.
  * Status dostępności agenta CLI jest zwracany w odpowiedzi API i logowany w konsoli webowej (`console.info` / `console.warn`).
* **REQ-INS-04: Orkiestracja Przetwarzania Wsadowego (Batch Processing)**
  * Masowe usuwanie i instalacja skilli wykonywane sekwencyjnie w pętli dla uniknięcia blokad deskryptorów plików na systemach Windows NTFS (`WinError 32`).
  * Pływający pasek postępu (`floating-batch-progress`) z raportowaniem błędów częściowych.

### 4.3. Zarządzanie Repozytoriami Git (Repositories Module)
* **REQ-REPO-01: Bezpieczne i Wydajne Klonowanie (Sparse & Blobless Git Checkout)**
  * Klonowanie z flagami `--filter=blob:none --no-checkout` oraz zawężanie checkoutu do katalogów zawierających definicje skilli.
  * Oszczędność 80–95% pasma sieciowego i miejsca na dysku.
* **REQ-REPO-02: Ochrona przed Atakami Zip-Slip i Szkodliwym Kodem**
  * Sprawdzanie ścieżek docelowych podczas rozpakowywania archiwów zip (blokada zapisu poza katalog docelowy `..`).
  * Blokada pobierania i wykonywania plików binarnych (`.exe`, `.dll`, `.so`, `.sh` bez uprawnień) z poziomu niesprawdzonych repozytoriów.
* **REQ-REPO-03: Automatyczna Synchronizacja w Tle i Gwiazdki GitHub**
  * Cykliczne pobieranie metadanych gwiazdek GitHub (GitHub Stars API) z buforowaniem w `stars_cache.json` dla unikania limitów Rate-Limit.
  * Opcja "Aktualizuj wszystkie repozytoria" jednym kliknięciem z raportowaniem postępu.

### 4.4. Profile i Stosy Narzędziowe (Profiles - Stack as Code)
* **REQ-PROF-01: Deklaratywne Pakiety Narzędzi (Stack as Code)**
  * Możliwość zdefiniowania zestawu skilli dla danej roli deweloperskiej (np. Fullstack Web, Python AI Architect, DevOps Cloud).
* **REQ-PROF-02: Profile Wbudowane vs Niestandardowe**
  * Profile wbudowane (`is_builtin=True`) posiadają status *read-only* i są zabezpieczone przed usunięciem.
  * Użytkownik może zapisać bieżący stan zainstalowanych skilli jako nowy nazwany profil.
* **REQ-PROF-03: Transakcyjna Instalacja Profilu**
  * Masowa instalacja wszystkich skilli z profilu do wybranego zasięgu z logowaniem adaptacji AI.

### 4.5. Bezpieczeństwo i Strażnik Reguł (SecOps & Rules Guard)
* **REQ-SEC-01: Modelowanie Zagrożeń i Trust Score (OWASP LLM Top 10)**
  * Każdy skill oceniany jest pod kątem: Prompt Injection, Jailbreak, Eksfiltracja Sekretów, Niebezpieczny Kod Wykonawczy (CWE-78, CWE-94).
  * Obliczanie matematycznego wskaźnika **Trust Score (0–100)**:
    $$\text{TrustScore} = 100 - (\text{Critical} \times 40 + \text{High} \times 20 + \text{Medium} \times 10 + \text{Low} \times 5)$$
* **REQ-GUARD-01: Punkt Egzekwowania Polityk Bezpieczeństwa (Policy Enforcement Point - PEP)**
  * Dynamiczne wstrzykiwanie twardych reguł do plików instrukcji agentów (`GEMINI.md` / `CLAUDE.md`).
  * Reguły krytyczne:
    1. **Git Commit & Push Guard**: Bezwzględny zakaz wykonywania `git commit` i `git push` bez jawnej zgody użytkownika.
    2. **Server Lifecycle Guard**: Zakaz pozostawiania działających serwerów deweloperskich w tle po zakończeniu sesji.
    3. **Secret Protection**: Blokada commitowania plików `.env`, kluczy API i certyfikatów.

### 4.6. Nawigacja i Eksplorator Systemu Plików (File System Explorer)
* **REQ-FS-01: Webowy Selektor Katalogu Projektowego**
  * Zastępuje natywne biblioteki GUI (`tkinter.filedialog`), które zawieszają proces w środowiskach serwerowych (Linux / Docker) bez aktywnego serwera X11/Wayland.
  * Dynamiczne wykrywanie dysków logicznych (Windows `C:\`, `D:\` vs Linux `/`).
  * Ochrona przed Path Traversal (CWE-22) i ukrywanie zastrzeżonych folderów systemowych OS.

---

## 5. SPECYFIKACJA KONTRAKTÓW API (REST API CONTRACTS)

| Metoda | Ścieżka | Parametry (Query/Body) | Kody HTTP | Opis |
|---|---|---|---|---|
| `GET` | `/api/health` | brak | 200 | Healthcheck aplikacji |
| `GET` | `/api/diagnostics` | brak | 200 | Diagnostyka systemu, liczba skilli, uptime, CLI engine |
| `GET` | `/api/sync-status` | brak | 200 | Stan synchronizacji repozytoriów w tle (postęp, obecne repo) |
| `GET` | `/api/skills` | brak | 200 | Pełna lista dostępnych skilli ze wszystkich repozytoriów |
| `GET` | `/api/installed` | `project_path` (opcjonalny) | 200 | Lista zainstalowanych skilli i unikalnych kluczy (Global + Project) |
| `GET` | `/api/installed-meta` | `project_path` (opcjonalny) | 200 | Metadane wersji, autorów i flag dostosowania skilli |
| `POST` | `/api/install` | `name`, `path`, `repo_name`, `targets`, `project_path` | 200, 404, 500 | Instalacja skilla z adaptacją AI w tle |
| `POST` | `/api/uninstall` | `name`, `targets`, `project_path`, `path`, `repo_name` | 200, 500 | Deinstalacja skilla z wybranego zasięgu |
| `GET` | `/api/skills/content` | `name`, `path`, `repo_name`, `project_path` | 200, 404, 500 | Pobranie zawartości pliku SKILL.md do edytora |
| `POST` | `/api/skills/content` | `SkillSaveRequest` (JSON) | 200, 404, 500 | Zapis zmodyfikowanej zawartości SKILL.md |
| `POST` | `/api/skills/create` | `CreateCustomSkillRequest` (JSON) | 200, 500 | Utworzenie nowego skilla przez Skill Crafter |
| `GET` | `/api/repositories` | brak | 200 | Lista zarejestrowanych repozytoriów z wynikami audytu Snyk |
| `POST` | `/api/repositories/add` | `url`, `name` (opcjonalny) | 200, 400, 500 | Klonowanie i rejestracja nowego repozytorium Git |
| `POST` | `/api/repositories/remove`| `name` | 200, 404, 500 | Usunięcie zarejestrowanego repozytorium |
| `POST` | `/api/repositories/update`| `name` | 200, 404, 500 | Git pull i reindeksacja repozytorium |
| `POST` | `/api/repositories/scan` | `name` (opcjonalny) | 200, 404, 500 | Uruchomienie skanu bezpieczeństwa Snyk/Regex |
| `GET` | `/api/profiles` | brak | 200 | Pobranie listy profili narzędziowych |
| `POST` | `/api/profiles` | `CreateProfileRequest` (JSON) | 200, 500 | Zapis nowego profilu użytkownika |
| `DELETE`| `/api/profiles/{id}` | brak | 200, 400, 500 | Usunięcie profilu niestandardowego |
| `POST` | `/api/profiles/install` | `InstallProfileRequest` (JSON) | 200, 500 | Masowa instalacja skilli z danego profilu |
| `GET` | `/api/guardrails` | `project_path` (opcjonalny) | 200, 500 | Pobranie statusu reguł bezpieczeństwa |
| `POST` | `/api/guardrails/toggle` | `ToggleGuardrailRequest` (JSON) | 200, 500 | Włączenie/wyłączenie wybranej reguły bezpieczeństwa |
| `GET` | `/api/fs/browse` | `path` (opcjonalny) | 200, 500 | Bezpieczna nawigacja po systemie plików serwera |
| `GET` | `/api/validate_project_path` | `path` | 200 | Weryfikacja czy ścieżka istnieje i jest katalogiem |

---

## 6. MODELE DANYCH (DATA SCHEMAS)

### 6.1. Skill Data Transfer Object (SkillDTO)
```json
{
  "name": "frontend-design",
  "path": "skills/frontend-design",
  "repo_name": "agentic-awesome-skills",
  "repo_stars": 1420,
  "description": "Specjalistyczny skill inżynierii i projektowania interfejsów UI/UX.",
  "category": "Frontend & Design",
  "groups": ["Design", "CSS", "UI/UX", "Tailwind"],
  "version": "1.2.0",
  "author": "Google Deepmind / Community",
  "security_status": "clean",
  "trust_score": 95,
  "risk_level": "safe",
  "vulnerabilities": [],
  "risk_findings": [],
  "abs_path": "/explore/agentic-awesome-skills/skills/frontend-design"
}
```

### 6.2. Profile Configuration (ProfileConfig)
```json
{
  "id": "fullstack-web",
  "name": "Fullstack Web & UI Stack",
  "description": "Najwyższej klasy projektowanie UI/UX, animacje oraz styling.",
  "skills": ["frontend-design", "impeccable", "ui-ux-pro-max-skills"],
  "is_builtin": true
}
```

### 6.3. Guardrail Rule Model (GuardrailRule)
```json
{
  "id": "git_commit_guard",
  "title": "Git Commit & Push Guard",
  "description": "Bezwzględna blokada automatycznego commitowania i pushowania kodu.",
  "icon": "🛡️",
  "is_active": true
}
```

---

## 7. PROCEDURY OPERACYJNE I DEPLOYMENT (DEVOPS)

### 7.1. Kompilacja Standalone Executable (Windows)
```powershell
# Uruchomienie skryptu PyInstaller
python scripts/build_exe.py
# Wynikowy plik binarny: release/AgentsSkillsManager.exe (~51 MB)
```

### 7.2. Wdrożenie Serwerowe Linux (Universal Linux Server Deployment)
```bash
# Nadanie uprawnień i uruchomienie skryptu serwerowego
chmod +x run_server.sh
./run_server.sh

# Opcjonalna konfiguracja przez zmienne środowiskowe:
HOST=0.0.0.0 PORT=8000 ./run_server.sh
```

#### Przykładowy Serwis `systemd` (`/etc/systemd/system/agents-skills-manager.service`):
```ini
[Unit]
Description=AgentsSkillsManager Server
After=network.target

[Service]
Type=simple
User=appuser
WorkingDirectory=/opt/AgentsSkillsManager
ExecStart=/opt/AgentsSkillsManager/run_server.sh
Restart=always
RestartSec=5
Environment=HOST=0.0.0.0
Environment=PORT=8000

[Install]
WantedBy=multi-user.target
```

### 7.3. Weryfikacja Jakości i Testy Automatyczne
* **Testy jednostkowe Python**:
  ```powershell
  python -m unittest discover tests
  ```
* **Walidacja składni Frontend JS**:
  ```powershell
  node --check frontend/js/app.js
  node --check frontend/js/i18n.js
  ```

---

## 8. REJESTR ZMIAN I HISTORIA REWIZJI (CHANGELOG)

| Wersja | Data | Autor | Zakres zmian / Opis analityczny |
|---|---|---|---|
| `1.0.0` | 2026-07-26 | IT Architect Team | Inicjalne wydanie z obsługą Google Antigravity, podstawowego katalogu i instalacji globalnej. |
| `1.5.0` | 2026-08-23 | IT Architect Team | Dodanie modułu wielu repozytoriów Git, buforowania gwiazdek GitHub i wskaźnika Snyk. |
| `2.0.0` | 2026-09-07 | IT Architect Team | Wprowadzenie dwujęzyczności (PL/EN), wsparcia dla Claude Code, wirtualizacji DOM (chunking 60) oraz edytora Markdown. |
| `2.0.5` | 2026-09-13 | IT Architect Team | Rebranding na `AgentsSkillsManager`, telemetria adaptacji AI CLI w konsoli webowej, uniwersalny skrypt wdrożenia na Linux (`run_server.sh`). |
| `2.1.0` | 2026-09-13 | IT Systems Analyst | Przejście na metodologię **Spec-Driven Development (SDD)**. Utworzenie `LIVE_SPECS.md` jako SSOT projektu, kompletna specyfikacja kontraktów API, modeli danych i procedur operacyjnych. |
| `2.1.1` | 2026-09-13 | IT Systems Analyst | Wprowadzenie standardu **PKG-UV-01**: Wymuszenie instalacji pakietów Python i zarządzania środowiskami wirtualnymi za pomocą menedżera `uv`. Aktualizacja skryptu `run_server.sh`. |

---
*Koniec dokumentu specyfikacji LIVE_SPECS.md. Każda kolejna zmiana w kodzie musi być zarejestrowana w powyższym rejestrze.*
