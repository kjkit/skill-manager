# Plan Poprawy: Samowystarczalność Folderu Roboczego i Linki GitHub w Opcjach Repozytorium

## Cel
1. Zapewnienie, że zarówno wersja WWW, jak i EXE operują **wyłącznie na swoim własnym folderze roboczym (`BASE_DIR`)** bez przeszukiwania katalogów nadrzędnych.
2. Dodanie **aktywnych, klikalnych linków do GitHuba** w oknie zarządzania repozytoriami (`#repo-modal`) oraz na kafelkach skilli.
3. Automatyczne kopiowanie kompletu repozytoriów (`repositories/`, `cloned_repos/` oraz `repositories.json`) do folderu `release/` podczas budowania pliku `.EXE`.

---

## Wykorzystywane Skille Antigravity (Skills Matrix)

- **`frontend-design` & `impeccable`**:
  - Wdrożenie czytelnych, klikalnych linków URL z ikoną zewnętrznego odnośnika `🔗` w oknie zarządzania repozytoriami (`#repo-modal`).
  - Podlinkowanie nazwy repozytorium / plakietki źródła na kafelkach skilli bezpośrednio do GitHuba.
- **`007`** (Clean Architecture & Directory Isolation):
  - Usunięcie wyszukiwania w folderach nadrzędnych (`parent_dir`).
  - Ujednolicenie `DATA_DIR = BASE_DIR` dla środowiska WWW i EXE — pełna hermetyzacja i przewidywalność ścieżek.

---

## Proponowane Zmiany

### 1. Backend (`backend/config.py`, `backend/repositories.py`)

#### [MODIFY] `backend/config.py`
- Ujednolicenie ścieżek: `DATA_DIR = BASE_DIR` (zarówno dla wersji dev/WWW jak i EXE).
- Repozytoria i konfiguracja znajdują się bezpośrednio w `BASE_DIR/repositories`, `BASE_DIR/cloned_repos` i `BASE_DIR/repositories.json`.

#### [MODIFY] `backend/repositories.py`
- Usunięcie sprawdzania `parent_dir`.
- Resolver ścieżek sprawdza wyłącznie lokalne foldery w ramach `BASE_DIR` (`BASE_DIR/repositories/{name}`, `BASE_DIR/cloned_repos/{name}`).
- Zapewnienie, że wszystkie 14 repozytoriów domyślnych (`DEFAULT_REPOSITORIES`) posiada pełne linki URL do GitHuba.

---

### 2. Frontend (`frontend/app.js`, `frontend/styles.css`)

#### [MODIFY] `frontend/app.js`
- W `renderRepositoriesList()`: zmiana statycznego tekstu URL na klikalny link `<a>` z ikoną zewnętrzną, otwierający repozytorium GitHub w nowej karcie przeglądarki (`target="_blank"`).
- W `renderSkills()`: podlinkowanie źródła repozytorium do GitHuba.

#### [MODIFY] `frontend/styles.css`
- Dodanie styli dla `.repo-url-link` (kolor akcentu `#60a5fa`, hover underline, ikona).

---

### 3. Proces Budowania (`build_exe.py`)

#### [MODIFY] `build_exe.py`
- Dodanie automatycznego kopiowania katalogów `repositories/` oraz `cloned_repos/` do folderu `release/` po kompilacji, aby `.EXE` miał od razu kompletny, lokalny zestaw wszystkich 14 repozytoriów.

---

## Plan Weryfikacji

### Testy Automatyczne
1. Uruchomienie testu weryfikującego, że `get_repositories()` i `load_skills()` działają w 100% lokalnie w `BASE_DIR`.
2. Weryfikacja poprawności linków URL dla wszystkich 14 repozytoriów.
3. Test kompilacji i weryfikacji zawartości folderu `release/`.

### Weryfikacja Manualna
1. Otwarcie okna **📁 Repozytoria** — weryfikacja czy wszystkie 14 repozytoriów posiada klikalne linki `https://github.com/...`.
2. Sprawdzenie otwierania linków w przeglądarce.
