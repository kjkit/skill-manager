# Plan Naprawy Wykrywania i Wyświetlania Repozytoriów

## Cel
Naprawa błędu, w wyniku którego plik `.EXE` nie odnajdywał sklonowanych folderów repozytoriów na dysku (ze względu na uruchomienie w podkatalogu `release/`), co powodowało puste filtry i brak widoczności repozytoriów w opcjach interfejsu.

---

## Wykorzystywane Skille Antigravity (Skills Matrix)

- **`007`** (Resilient Path Resolution & Configuration Hardening):
  - Wdrożenie wielowarstwowego algorytmu wyszukiwania ścieżek repozytoriów (`candidate_paths`: `BASE_DIR`, katalog nadrzędny projektu, `cloned_repos`, katalog profilu użytkownika).
  - Zabezpieczenie przed błędami typu `PathNotFound` i `NoneType` w API.
- **`frontend-design` & `impeccable`**:
  - Uniezależnienie zakładek wyboru repozytoriów (`#repo-filter-tabs-container`) od listy załadowanych skilli — ładowanie nazw repozytoriów bezpośrednio z API `/api/repositories`.
  - Wyświetlanie liczników skilli oraz badge'y gwiazdek przy każdej zakładce repozytorium.

---

## Diagnoza Przyczyny

1. **Konflikt ścieżek w trybie `.EXE` (PyInstaller)**:
   Gdy plik `AntigravitySkillsManager.exe` uruchamia się z katalogu `C:\Projekty\SKILLE\release\`, jego `BASE_DIR` to `release/`.
   Repozytoria fizycznie znajdują się w katalogu nadrzędnym `C:\Projekty\SKILLE\repositories\` oraz `C:\Projekty\SKILLE\cloned_repos\`.
   Funkcja `load_skills()` sprawdzała tylko lokalną ścieżkę w `release/`, uznawała foldery za nieistniejące i pomijała wszystkie 14 repozytoriów.
2. **Filtry repozytoriów w UI bazowały wyłącznie na zaindeksowanych skillach**:
   Funkcja `renderRepoFilters()` pobierała nazwy repozytoriów z `skills.map(s => s.repo_name)`. Gdy `skills` było puste, pasek filtrów repozytoriów nie wyświetlał żadnych opcji.

---

## Proponowane Zmiany

### 1. Backend (`backend/repositories.py`, `backend/skills.py`)

#### [MODIFY] `backend/repositories.py`
- Wdrożenie inteligentnego resolvera ścieżek `resolve_repo_path(repo_name, configured_path)` w `get_repositories()` sprawdzającego:
  1. `configured_path` (jeśli istnieje),
  2. `BASE_DIR/repositories/{repo_name}`,
  3. `BASE_DIR/cloned_repos/{repo_name}`,
  4. `PARENT_DIR/repositories/{repo_name}` (`C:\Projekty\SKILLE\repositories`),
  5. `PARENT_DIR/cloned_repos/{repo_name}` (`C:\Projekty\SKILLE\cloned_repos`),
  6. `~/.gemini/antigravity-skills/cloned_repos/{repo_name}`.

#### [MODIFY] `backend/skills.py`
- Aktualizacja `load_skills()` o automatyczne użycie zresolwowanej ścieżki z `get_repositories()`.

---

### 2. Frontend (`frontend/app.js`)

#### [MODIFY] `frontend/app.js`
- W `renderRepoFilters()` ładowanie listy repozytoriów z globalnej tablicy repozytoriów pobieranej z `/api/repositories` (zamiast filtrowania pustej tablicy `skills`).
- Dodanie liczników skilli oraz badge'y gwiazdek przy nazwach zakładek w pasku repozytoriów.

---

## Plan Weryfikacji

### Testy Automatyczne
1. Uruchomienie testu symulującego uruchomienie z katalogu `release/` i potwierdzenie, że `load_skills()` odnajduje wszystkie 14 repozytoriów i 3147 skilli.
2. Weryfikacja endpointów `/api/repositories` oraz `/api/skills`.
3. Kompilacja i weryfikacja `.EXE`.

### Weryfikacja Manualna
1. Uruchomienie `AntigravitySkillsManager.exe` i sprawdzenie, czy w pasku "Repozytorium:" widoczne są wszystkie repozytoria oraz czy kafelki wyświetlają się prawidłowo.
