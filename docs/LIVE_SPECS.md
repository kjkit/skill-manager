# ==============================================================================
# LIVE PROJECT SPECIFICATION (LIVE_SPECS.md)
# Single Source of Truth (SSOT) & Spec-Driven Development (SDD)
# ==============================================================================
# System: AgentsSkillsManager
# Status: PRODUCTION-READY / LIVING SPECIFICATION
# Ostatnia Aktualizacja: 2026-12-05
# Wersja Specyfikacji: 2.5.0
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

6. **Podział Ról Gemini & Lokalny Model LLM (Standard ARCH-LLM-01)**:
   * **Gemini (Główny Architekt / Analityk / Lead Developer)**:
     - Przeprowadza dogłębną analizę wymagań, struktury projektu oraz ograniczeń architektonicznych i bezpieczeństwa.
     - Projektuje rozwiązanie, ustala specyfikację techniczną w standardzie SDD oraz przygotowuje precyzyjne zlecenie implementacyjne (prompt inżynierski) dla lokalnego modelu LLM.
     - Dokonuje rygorystycznego przeglądu kodu (code review), integruje wygenerowany kod w projekcie oraz uruchamia testy weryfikacyjne.
   * **Lokalny LLM / LM Studio (Developer Implementacyjny)**:
     - Wykorzystywany (tam gdzie to technicznie i kontekstowo uzasadnione) jako silnik wykonawczy do pisania i modyfikacji kodu: implementacji algorytmów, funkcji pomocniczych, refaktoryzacji, klas, handlerów czy testów jednostkowych.
     - Otrzymuje ściśle sprecyzowane kontrakty sygnatur i ograniczenia (z wymogiem `Return ONLY valid, executable Python code without markdown blocks or code fences.` w zadaniach czysto kodowych).
     - Po zakończeniu każdego zadania przez lokalny model LLM, ZAWSZE rejestrowany i prezentowany jest raport telemetryczny (czas pracy, zużyte tokeny prompt/completion, szybkość tok/s, parametry wykonania).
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

### 3.1. Warstwa Prezentacji i System Designu (Industrial SecOps / Cyber-Command)
* **Wzorzec Wizualny**: Odrzucenie generycznych szablonów SaaS (np. fioletowo-białe gradienty, domyślny Inter) na rzecz dedykowanego systemu projektowego **Industrial SecOps / Cyber-Command** (DFII Score: 13/15).
* **Paleta Barw i Tokeny Semantyczne**:
  * Głęboka baza węglowa (*Deep Carbon*): `--bg-dark: #07090e`, `--bg-card: #0d1117`, `--bg-card-hover: #161b22`.
  * Akcent pierwotny (*Phosphor Emerald SecOps*): `--primary: #10b981`, `--primary-hover: #059669` (zielona telemetria bezpieczeństwa i gotowości operacyjnej).
  * Akcent wtórny (*Cyber Cyan*): `--secondary: #06b6d4` (zasięg globalny, interaktywne stany telemetryczne).
  * Ostrzeżenie i Audyt (*Industrial Amber*): `--warning: #f59e0b` (skille do aktualizacji, średnie ryzyko).
  * Alarm SecOps (*Tactical Crimson*): `--danger: #ef4444` (wykryte podatności Snyk / CVE).
* **Tekstura Tła i Mikrosiatka**:
  * Dwuwarstwowa subpikselowa siatka punktowa (`radial-gradient` o krokach 28px i 56px) w odcieniach emerald/cyan imitująca terminale wojskowe i monitory telemetryczne SOC/NOC.
* **Typografia Trójwarstwowa**:
  * *Body & UI Controls*: **Plus Jakarta Sans** (nowoczesny, techniczny sans-serif o wysokiej czytelności).
  * *Nagłówki i Tytuły Sekcji*: **Space Grotesk** (geometryczny krój command-console).
  * *Telemetria, Liczniki, Badges i Kod*: **JetBrains Mono** (stała szerokość znaków, ligatury programistyczne).
* **Architektura Kart Skill-Card**:
  * Krawędź telemetryczna: lewa ramka akcentująca `border-left: 3px solid rgba(16, 185, 129, 0.35)` zmieniająca się na pełną luminescencję po najechaniu.
  * Promień zaokrąglenia 10px-12px, sub-pixelowe obramowanie `1px solid rgba(255, 255, 255, 0.07)`.
* **Kompaktowa Architektura Bezframeworkowa**: Czysty HTML5, zaawansowany CSS3 z natywnymi zmiennymi CSS oraz modularny Vanilla ES6+ JavaScript.
* **Brak Zależności od Ciężkich Frameworków**: Wybór podyktowany wymaganiami wydajnościowymi silników WebView oraz natychmiastowym czasem ładowania (<100ms) i zerowym narzutem bundlera w środowiskach deweloperskich.
* **Internacjonalizacja (i18n)**: Dwujęzyczność (PL / EN) z automatyczną detekcją preferencji przeglądarki, trwałością w `localStorage` i deklaratywnym bindowaniem `data-i18n*`.
* **Wirtualizacja DOM (Chunking)**: Paginacja wirtualna co 60 elementów (`SKILLS_PAGE_CHUNK = 60`) sprzężona z `IntersectionObserver` eliminująca spadki FPS przy ponad 2000 skilli.
* **Asynchroniczne Dialogi**: Autorski podsystem modali oparty na `Promise<boolean>` zastępujący synchroniczne, blokujące metody `alert()`/`confirm()`/`prompt()`.

### 3.2. Warstwa API Gateway (Backend)
* **Framework**: FastAPI (Python 3.8–3.12+) z uvicorn jako serwerem ASGI.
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
* **REQ-CAT-06: Parsowanie Tożsamości Skilla z YAML Frontmatter**
  * Silnik skanowania (`scan_repo_skills`) ekstraktuje deklarowaną tożsamość `name:` bezpośrednio z nagłówka frontmatter `SKILL.md` (zgodnie ze specyfikacją agentów AI: Google Antigravity, Claude Code), zapobiegając błędnemu przypisaniu nazwy folderu i obsługując kolekcje w katalogu głównym repozytorium (`path: "."`).
  * Zabezpieczenie instalatora (`install_skill`): eliminacja kopiowania obiektów `.git`, `.github`, `node_modules`, `venv` i `snyk_scan.*` przy instalacji skilli.
* **REQ-CAT-07: Deduplikacja Skilli Wielorepozytoryjnych (Multi-Repo Origin Deduplication)**
  * W ekosystemie wielu repozytoriów społecznościowych te same skille (np. `frontend-design`, `docx`, `impeccable`) występują w różnych repozytoriach oraz wewnętrznych paczkach pluginów.
  * **Reguła deduplikacji widoku**: Jeśli skill o danej nazwie jest zainstalowany (globalnie lub lokalnie w projekcie), w katalogu i wynikach wyszukiwania wyświetlana jest **wyłącznie jedna karta** – pochodząca z repozytorium, z którego skill został faktycznie zainstalowany (`origin.repo_name` oraz `origin.unique_key`).
  * Wszystkie zduplikowane karty tego skilla z innych repozytoriów lub podkatalogów bundle są automatycznie ukrywane, eliminując szum i zapobiegając omyłkowemu nadpisaniu.
  * **Trwały znacznik tożsamości (`.skill-identity.json`)**: Każdy instalowany skill (zarówno na serwerze, jak i na dysku PC klienta przez Web FS) posiada plik `.skill-identity.json` zawierający `{ name, repo_name, path, unique_key, version, installed_at }`.
  * **Algorytm detekcji MD5 / Heurystyka wsteczna**: Jeśli skill został zainstalowany przed wprowadzeniem znacznika, backend oblicza sumę kontrolną MD5 z `SKILL.md` i dopasowuje ją do oryginalnego repozytorium, a następnie automatycznie uzupełnia brakujący plik `.skill-identity.json` na dysku.
  * Po odinstalowaniu skilla wszystkie warianty repozytoryjne natychmiast wracają do katalogu jako dostępne do wyboru.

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
* **REQ-REPO-04: Natychmiastowa Unieważnialność Pamięci Podręcznej Skilli (Cache Invalidation on Repository Lifecycle & Scans)**
  * Każda operacja cyklu życia repozytorium (dodanie `add_repository`, usunięcie `remove_repository`, zmiana nazwy `rename_repository`, aktualizacja `update_repository`) oraz zakończenie skanowania bezpieczeństwa Snyk `run_snyk_scan()` bezwzględnie unieważnia globalną pamięć podręczną skilli (`invalidate_skills_cache()`), uniemożliwiając serwowanie przestarzałego stanu z 0 skillami po sklonowaniu nowego repozytorium.
  * Endpoint `GET /api/skills` wspiera parametr wymuszenia `?force=true`, gwarantując natychmiastowe odświeżenie po stronie klienta SPA/WebView po operacjach repozytoriów.
* **REQ-REPO-05: Rozruch Pierwszego Uruchomienia Domyślnego Repozytorium i Pobieranie Społeczności na Żądanie (First-Run Default Repo Bootstrap & On-Demand Community Repositories)**
  * Katalog `cloned_repos/` jest bezwzględnie wykluczony z kontroli wersji (`.gitignore`) i nie może być commitowany do repozytorium Git.
  * Ścieżki w pliku konfiguracyjnym `repositories.json` są w pełni znormalizowane do ścieżek względnych (`cloned_repos/...`), a silnik dynamicznego rozwiązywania (`resolve_repo_path`) mapuje je w pamięci runtime do absolutnych ścieżek w `BASE_DIR / REPOS_DIR`, gwarantując 100% przenośność pomiędzy maszynami deweloperskimi i serwerami.
  * Przy pierwszym uruchomieniu aplikacji (gdy katalog `cloned_repos/` nie istnieje lub jest pusty), aplikacja automatycznie zakłada folder i asynchronicznie pobiera wyłącznie repozytorium oznaczone jako domyślne (`is_default: True`, tj. `agentic-awesome-skills`). Pobieranie domyślnego repozytorium ma bezwzględny priorytet przed pobieraniem statystyk gwiazdek GitHub API (`fetch_all_repositories_stars`), natychmiast unieważnia pamięć podręczną skilli i wypełnia katalog główny.
  * Pozostałe repozytoria społeczności figurują w bazie jako zarejestrowane źródła i są pobierane w trybie na żądanie (*on-demand*): w oknie zarządzania repozytoriami prezentowane są z etykietą "Pobierz" (zamiast "Aktualizuj") oraz statusem "Dostępne do pobrania". W przypadku wybrania takiego repozytorium w filtrze widoku głównego, system renderuje interaktywną kartę z przyciskiem "Pobierz repozytorium", umożliwiającym pobranie jednym kliknięciem.
* **REQ-REPO-06: Twarde Wykluczenia Zasobów Ofensywnych i Eliminacja Blokad Antywirusowych (EDR/AV Hardening & Malicious Payload Mitigation)**
  * Bezwzględne wykluczenie katalogów i plików generujących alarmy Windows Defender / EDR: `pentest-tools`, `attack-chain`, `evasion-cheatsheet` (w repozytorium `agentic-awesome-skills`) oraz `jev-vercel-sandbox` (w repozytorium `davila7-skills`).
  * Trójwarstwowa ochrona (Defense-in-Depth):
    1. *Warstwa Git*: Zastosowanie negatywnych masek wielopoziomowych w sparse-checkout (`!**/*{ex}*/**`, `!**/*{ex}*`), zapobiegających tworzeniu i sprawdzaniu plików na dysku, w połączeniu z `git sparse-checkout reapply`.
    2. *Warstwa Fallback ZIP*: Wykluczenie ze strumienia bajtów w pamięci RAM przed zapisem plików na nośnik fizyczny.
    3. *Warstwa Aplikacyjna*: Całkowite pomijanie w indeksie skilli oraz blokada instalacji (`install_skill`) z czytelnym komunikatem o wykluczeniu ze względów bezpieczeństwa.
* **REQ-REPO-07: Odporność Współbieżna Rejestru Repozytoriów i Auto-Odzyskiwanie Katalogów Osieroconych (Atomic State & Orphan Recovery Engine)**
  * **Geneza problemu**: W środowiskach wielowątkowych (zwłaszcza na serwerach Linux/Raspberry Pi o wyższych opóźnieniach we/wy pamięci masowej), równoległe zapytania UI (`loadRepositories()`, polling co 2s `/api/repositories`, `init(true)` `/api/skills`, skanowanie Snyk) wywoływały wyścig wątków (Race Condition). Otwarcie `repositories.json` w trybie zapisu `"w"` chwilowo skracało plik do 0 bajtów, co powodowało błąd parsowania w wątkach współbieżnych, powrót do domyślnej listy `DEFAULT_REPOSITORIES` i bezpowrotne usunięcie nowo dodanego repozytorium z pliku. W rezultacie repozytorium pojawiało się w modalu na ułamek sekundy i natychmiast znikało, pozostawiając osierocony folder na dysku serwera i blokując ponowną rejestrację.
  * **Cztery filary odporności**:
    1. *Globalna synchronizacja wątkowa (`_REPOS_LOCK = threading.RLock()`)*: Wszystkie operacje odczytu, modyfikacji i zapisu rejestru repozytoriów są bezwzględnie zsynchronizowane muteksem reentrantnym.
    2. *W pełni atomowy zapis (`atomic_write_json`)*: Zapis konfiguracji do `repositories.json` (oraz powiązanych cache'ów) odbywa się wyłącznie do unikalnego pliku tymczasowego (`.repositories.json.tmp.<pid>_<thread>`), z wymuszeniem zrzutu buforów do pamięci trwałej (`f.flush()`, `os.fsync()`) oraz atomową podmianą (`os.replace()`), eliminując ryzyko uszkodzenia pliku lub odczytu stanu zerowego. Dodatkowo odczyt `get_repositories()` jest pasywny i nie nadpisuje pliku na dysku, jeśli stan nie uległ zmianie.
    3. *Silnik automatycznego odzyskiwania osieroconych repozytoriów (`Orphan Recovery Engine`)*: Funkcja `get_repositories()` aktywnie skanuje katalog `cloned_repos/`. Każdy istniejący fizycznie katalog, który nie figuruje w `repositories.json`, jest automatycznie analizowany pod kątem adresu URL (z `.git/config`, `repo_info.json` lub `git remote get-url origin`) i samoczynnie przywracany do aktywnego rejestru bez konieczności ingerencji użytkownika.
    4. *Idempotentne i elastyczne dodawanie repozytoriów (`add_repository`)*: Jeśli folder docelowy na dysku już istnieje lub repozytorium zostało automatycznie odzyskane, `add_repository()` nie rzuca błędu blokującego, lecz bezpiecznie kojarzy URL, weryfikuje wykluczenia, uruchamia skan bezpieczeństwa i zwraca sukces. Zwiększono również timeout operacji klonowania Git do 120s z myślą o procesorach ARM i wolniejszych kartach pamięci SD na Raspberry Pi.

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

### 4.7. Bezpośrednia Obsługa Lokalnych Projektów Klienta w Zdalnym Dostępie (REQ-CLI-FS-01)
* **Geneza problemu**: W przypadku uruchomienia backendu `AgentsSkillsManager` na zdalnym serwerze (np. Raspberry Pi, serwer Linux w sieci LAN lub chmurze), użytkownik łączący się przez przeglądarkę ze swojego komputera PC widział jedynie strukturę plików serwera, a instalacje trafiały do systemu plików serwera zamiast na jego stację roboczą.
* **Architektura rozwiązania (Hybrid Client File System & ZIP Export)**:
  1. **Web File System Access API (`window.showDirectoryPicker`)**:
     * Gdy aplikacja jest otwarta w nowoczesnej przeglądarce (Chrome, Edge, Brave, Opera), użytkownik może wybrać lokalny folder ze swojego dysku PC.
     * Uchwyt katalogu (`FileSystemDirectoryHandle`) jest persistowany w przeglądarkowej bazie IndexedDB (`catalog_fs_db`), co zapewnia trwałość wyboru projektu pomiędzy odświeżeniami strony bez konieczności ponownego wskazywania folderu.
     * Status projektu sygnalizowany jest dedykowanym cyjanowym indykatorem: `💻 Mój PC: <nazwa_folderu>`.
  2. **Endpointy Dystrybucyjne Backendu**:
     * `GET /api/skills/bundle?name=...&path=...&repo_name=...`: Zwraca kompletną strukturę plików skilla w formacie JSON (pliki tekstowe w UTF-8, pliki binarne zakodowane w base64), umożliwiając klientowi zapis bezpośrednio do lokalnego folderu `.agents/skills` lub `.claude/skills` za pośrednictwem strumieni `FileSystemWritableFileStream`.
     * `GET /api/skills/download-zip?name=...&path=...&repo_name=...`: Generuje archiwum `.zip` w pamięci RAM i przesyła je jako plik do pobrania. Dostępny z poziomu każdej karty skilla w katalogu (`📦 ZIP`), zapewniając 100% użyteczności nawet w środowiskach nieobsługujących File System Access API (Firefox, Safari, połączenia HTTP bez flag bezpieczeństwa).
  3. **Lokalny skan i zarządzanie cyklem życia**:
     * Funkcja `scanClientProjectSkills(dirHandle)` asynchronicznie bada podkatalogi `.agents/skills` oraz `.claude/skills` na dysku klienta, automatycznie synchronizując statusy instalacji w katalogu (`P🟢`).
     * Instalacja (`installSkillToClientProject`) i deinstalacja (`uninstallSkillFromClientProject`) operują bezpośrednio na lokalnym dysku użytkownika bez obciążania serwera.

---

## 5. SPECYFIKACJA KONTRAKTÓW API (REST API CONTRACTS)

| Metoda | Ścieżka | Parametry (Query/Body) | Kody HTTP | Opis |
|---|---|---|---|---|
| `GET` | `/api/health` | brak | 200 | Healthcheck aplikacji |
| `GET` | `/api/diagnostics` | brak | 200 | Diagnostyka systemu, liczba skilli, uptime, CLI engine |
| `GET` | `/api/sync-status` | brak | 200 | Stan synchronizacji repozytoriów w tle (postęp, obecne repo) |
| `GET` | `/api/skills` | brak | 200 | Pełna lista dostępnych skilli ze wszystkich repozytoriów |
| `GET` | `/api/skills/bundle` | `name`, `path`, `repo_name`, `project_path` | 200, 404, 500 | Paczka JSON wszystkich plików skilla (Base64 dla binariów) dla Web FS Access API |
| `GET` | `/api/skills/download-zip` | `name`, `path`, `repo_name`, `project_path` | 200, 404, 500 | Pobranie skilla jako spakowane archiwum `.zip` |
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
| `2.2.0` | 2026-10-01 | Frontend Designer-Engineer | Wdrożenie systemu designu **Industrial SecOps / Cyber-Command** (DFII 13/15). Eliminacja generycznych fioletowych gradientów SaaS na rzecz palety Deep Carbon (`#07090e`), Phosphor Emerald (`#10b981`), Cyber Cyan (`#06b6d4`), typografii Plus Jakarta Sans / Space Grotesk / JetBrains Mono, subpikselowej mikrosiatki punktowej oraz kart z lewą krawędzią telemetryczną. |
| `2.2.1` | 2026-10-01 | IT Systems Analyst | Rozwiązanie problemu braku wykrywania skilli po sklonowaniu nowego repozytorium (`REQ-REPO-04`). Wprowadzenie natychmiastowej unieważnialności pamięci podręcznej skilli (`invalidate_skills_cache`), wsparcia dla `?force=true` w `/api/skills` oraz automatycznego parsowania tożsamości z YAML frontmatter (`REQ-CAT-06`), w tym poprawnej obsługi repozytoriów z kolekcją w katalogu głównym (np. `Agent-Skills-for-Context-Engineering`). |
| `2.2.2` | 2026-10-01 | IT Systems Analyst | Implementacja izolacji `cloned_repos/` z Gita, przenośności ścieżek `repositories.json` oraz rozruchu domyślnego repozytorium (`REQ-REPO-05`). Przy pierwszym uruchomieniu w tle pobierane jest wyłącznie domyślne repozytorium (`agentic-awesome-skills`), repozytoria społeczności są dostępne na żądanie (*on-demand*), a w widoku zaimplementowano dedykowaną kartę zachęcającą do pobrania. |
| `2.2.3` | 2026-10-05 | IT Systems Analyst | Implementacja REQ-REPO-06: Rozszerzenie reguł wykluczeń o `attack-chain`, `evasion-cheatsheet` (EDR bypass) oraz `jev-vercel-sandbox` (payloady sandboxa w davila7), eliminujące blokady Windows Defender (WinError 225) oraz błędy statusu gita za pomocą masek wielopoziomowych sparse-checkout. Naprawa brakującego importu `resolve_repo_path` w `app.py`. |
| `2.2.4` | 2026-10-05 | IT Systems Analyst & Qwen2 | Implementacja REQ-CLI-FS-01: Obsługa instalacji i zarządzania skillami w lokalnym projekcie klienta (PC) przy pracy ze zdalnym serwerem przez Web File System Access API (`window.showDirectoryPicker`), trwałym uchwytem IndexedDB (`catalog_fs_db`), endpointem paczek `/api/skills/bundle` oraz przyciskiem eksportu archiwów `.zip` (`/api/skills/download-zip`) na każdej karcie skilla. |
| `2.2.5` | 2026-10-06 | IT Systems Analyst & Qwen2 | Wdrożenie automatycznego trybu **Secure Context (HTTPS)** z certyfikatem SSL w backendzie (`ensure_ssl_certs` przez OpenSSL lub `cryptography`) oraz skrypcie `run_server.sh`. Odblokowanie natywnego Web File System Access API w przeglądarkach Chromium w sieci LAN. Dodanie bezpośredniego przycisku "💻 Mój komputer (Lokalny PC)" w oknie modalnym wyboru folderu oraz czytelnej diagnostyki przy próbie dostępu przez niezabezpieczone HTTP. |
| `2.2.6` | 2026-10-06 | IT Systems Analyst | Wyłączenie wyboru folderu serwera dla projektów (`REQ-CLI-FS-01`). Selektor folderu projektu został ograniczony wyłącznie do lokalnego komputera użytkownika (Direct File System Access API), pole ścieżki ustawione jako readonly z obsługą kliknięcia, a uprawnienia wykonywania `run_server.sh` utrwalone w indeksie Gita (+x mode 100755). |
| `2.2.7` | 2026-10-06 | IT Systems Analyst & Qwen2 | Wdrożenie reguły **REQ-CAT-07**: Deduplikacja skilli wielorepozytoryjnych. Jeśli dany skill jest zainstalowany w projekcie lub globalnie, w katalogu wyświetla się wyłącznie jedna karta pochodząca z repozytorium instalacji (`origin.repo_name`). Zaimplementowano trwały znacznik `.skill-identity.json` (wspierany na serwerze i w Web FS klienta), mechanizm detekcji MD5 `SKILL.md` z automatycznym uzupełnianiem brakujących tożsamości oraz zestaw testów jednostkowych (`test_skill_dedup.js`, `test_skill_identity.py`). |
| `2.3.0` | 2026-11-22 | IT Systems Analyst | **Security Hardening (Faza 1)** (`Path Containment`, `sanitize_skill_name`, bind `127.0.0.1`, loopback guard, XSS escaping), **Core Domain Fixes (Faza 2)** (Orphan Recovery `existing_dir_names`, pełny cykl życia Custom Skills, 3-Way Merge z ochroną YAML frontmatter, blokowe znaczniki `START`/`END` Guardrails w `CLAUDE.md`, spójne liczniki UI), **Tech Debt & QA (Faza 3)** (usunięcie martwego kodu z `skills.py`, `index.html` i zduplikowanego listenera `keydown`, poprawa sygnatury `showCustomConfirm`, klucza `batch.selected_count`, `FSStore.clearSavedDirHandle` oraz `--hidden-import` w `build_exe.py`), **REQ-CLI-FS-02** (bezpośredni zapis/usuwanie skilli do `clientGlobalDirHandle` przez Web File System Access API bez zagnieżdżania `.agents/skills/`) oraz wdrożenie skilla **Spec-Driven Development (`spec-driven-development`)** projektowo i globalnie (AGY + Claude). |
| `2.4.0` | 2026-11-22 | IT Systems Analyst | **Domknięcie zadań średniego priorytetu z audytu (`MED-01`, `MED-02`, `MED-04`, `REQ-QA-JS-01`)**: (1) `REQ-CAT-INDEX-01` (`MED-02`): `rebuild_repo_index()` preoblicza `analyze_skill_content()` + `mtime` do lokalnego pliku `.skills_index_cache.json` (bez modyfikacji śledzonego w Git `skills_index.json`), eliminując synchroniczne odczyty `SKILL.md` w `load_skills()`; (2) `REQ-SEC-SNYK-01` (`MED-01`): `parse_snyk_agent_scan_output()` parsuje realne wyjście JSON/tekstowe `uvx snyk-agent-scan@latest --json --skills` i scala je z lokalnym audytem statycznym w `snyk_scan.json`; (3) `REQ-INFRA-ATOMIC-01` (`MED-04`): wspólna funkcja `atomic_write_json()` w `backend/config.py` użyta w całym backendzie (`repositories`, `skills`, `security_scanner`, `profiles`, `skill_identity`, `adapters`) oraz blokady wątkowe `_SYNC_STATUS_LOCK` i `_REPO_COMMIT_CACHE_LOCK`; (4) `REQ-QA-JS-01`: wydzielenie produkcyjnego modułu UMD `frontend/js/modules/catalog_utils.js` i podpięcie testów `tests/test_search_algorithm.js` oraz `tests/test_skill_dedup.js` bezpośrednio pod kod produkcyjny. |
| `2.4.1` | 2026-11-23 | IT Systems Analyst | **Kompatybilność serwerowa Python 3.8+ i poprawki cyklu życia Web FS Global (`REQ-CLI-FS-02`)**: (1) Zastąpienie `str.removesuffix()` i `Path.is_relative_to()` kompatybilnymi z Python 3.8 odpowiednikami w `backend/repositories.py` i `backend/config.py`; (2) Natychmiastowe odświeżanie kart i liczników UI po odinstalowaniu (`refreshCatalogUINow()`), usuwanie wariantów nazwy folderu w `uninstallSkillFromClientGlobal()` oraz bezpieczna obsługa `requestPermission()` i `SecurityError` Chromium w `installSkillToClientGlobal()`; (3) Pełna separacja trybu zdalnego serwera (`isRemoteServerAccess()`, `clientGlobalHandleGranted`): 1-klikowe odblokowanie uchwytu IndexedDB po odświeżeniu, ukrycie serwerowej ścieżki domyślnej dla zdalnego klienta oraz jawny przełącznik „Pomiń / użyj widoku serwera” ładujący `/api/installed` serwera. |
| `2.4.2` | 2026-11-23 | IT Systems Analyst | **Zunifikowany dwukrokowy modal wyboru zasięgu (`Lokalny` vs `Globalny`) oraz naprawa wyścigu IndexedDB (`FSStore`)**: Kliknięcie wyboru folderu / badge'a otwiera wybór między `Ścieżką lokalną (Projekt)` (natychmiastowy `showDirectoryPicker` + permission) a `Ścieżką globalną (Agy / Claude)` (podgląd domyślnej ścieżki OS klienta z przyciskiem „Potwierdź domyślną i daj uprawnienia” oraz „Wybierz inną ścieżkę globalną”). W `fs_store.js` dodano `await _awaitTransaction(tx)` dla wszystkich zapisów/usunięć IndexedDB. |
| `2.5.0` | 2026-12-05 | IT Systems Analyst | **Odświeżanie gwiazdek GitHuba (`REQ-REPO-STARS-01`), sortowanie wyszukiwania (`REQ-CAT-SORT-01`) oraz poprawki UX/UI z audytu `impeccable critique`**: (1) `refresh_repository_stars()` w `backend/repositories.py` (z `_STARS_CACHE_LOCK` i opcjonalnym `GITHUB_TOKEN`) wywoływane w `update_repository()` i `add_repository()`; `fetch_all_repositories_stars(force=...)` unieważnia `_SKILLS_CACHE` po zmianie; (2) `sortSearchResults()` w `frontend/js/modules/catalog_utils.js` sortuje wyniki aktywnego wyszukiwania malejąco od najwyższych gwiazdek GitHuba (remisy wg `_searchScore` i nazwy); (3) Pakiet UX/UI: 3-przyciskowy dialog zasięgu `showScopeChoiceDialog` (naprawa anulowania `Escape`/`Anuluj`), nieblokujące `showToast()` dla udanych akcji z naprawioną etykietą `Zaktualizowano`, 1-wierszowy `.top-nav-bar`, 4 klikalne kafelki KPI w `#stats-container`, usunięcie zagnieżdżonego scrolla `.skill-desc`, unifikacja palety modali do tokenów Industrial SecOps (`--bg-surface-elevated` / emerald / cyan), usunięcie duplikatu `.action-btn.update-btn`, poprawka `#results-counter` i klucza `status.label`. |

---
*Koniec dokumentu specyfikacji LIVE_SPECS.md. Każda kolejna zmiana w kodzie musi być zarejestrowana w powyższym rejestrze.*
