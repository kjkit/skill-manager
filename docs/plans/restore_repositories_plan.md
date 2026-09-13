# Plan Przywrócenia i Zabezpieczenia Repozytoriów

## Cel
Przywrócenie widoczności wszystkich 14 repozytoriów w aplikacji (w tym w wersji `.EXE`) oraz wyeliminowanie problemu gubienia repozytoriów w środowisku zamrożonym (PyInstaller).

---

## Wykorzystywane Skille Antigravity (Skills Matrix)

- **`007`** (Reliable Storage & Configuration Integrity):
  - Audyt i wdrożenie odpornej logiki migracji oraz fallbacków dla plików konfiguracyjnych `repositories.json` i `stars_cache.json`.
  - Zapobieganie nadpisywaniu listy repozytoriów przy czystych buildach lub zmianie ścieżek `DATA_DIR`.
- **`frontend-design`**:
  - Weryfikacja renderowania pełnej listy repozytoriów, wskaźników stanu i badge'y gwiazdek w UI.

---

## Diagnoza Przyczyny

1. **Różnica w ścieżce `DATA_DIR` w `.EXE`**:
   W pliku `backend/config.py` w trybie zamrożonym (`frozen=True`) katalog danych wskazuje na `release/data/`.
   Plik `repositories.json` znajdował się w głównym katalogu projektu (`C:\Projekty\SKILLE\repositories.json`), przez co nowo skompilowany plik `.EXE` w `release/` nie odnalazł pliku w `release/data/repositories.json` i wygenerował nową, okrojoną listę domyślną.
2. **Niekompletna stała `DEFAULT_REPOSITORIES`**:
   W `backend/repositories.py` lista `DEFAULT_REPOSITORIES` zawierała tylko 8 repozytoriów zamiast wszystkich 14 zarejestrowanych.
3. **Brak dołączenia `repositories.json` w `build_exe.py`**:
   Skrypt `build_exe.py` nie dołączał pliku `repositories.json` w parametrze `--add-data`.

---

## Proponowane Zmiany

### 1. Backend (`backend/repositories.py`, `backend/config.py`)

#### [MODIFY] `backend/repositories.py`
- Zaktualizowanie `DEFAULT_REPOSITORIES` do pełnej listy 14 repozytoriów:
  1. `agentic-awesome-skills`
  2. `caveman-skills`
  3. `taste-skills`
  4. `antrophics-oficial-skills`
  5. `ui-ux-pro-max-skills`
  6. `mattpocock-skills`
  7. `obra-superpowers-skills`
  8. `coreyhaines31-marketing-skills`
  9. `davila7-skills`
  10. `mvanhorn-last30days`
  11. `handoff-skill`
  12. `davidondrej-skills`
  13. `impeccable-skills`
  14. `eigent-skills`
- Ulepszenie funkcji `get_repositories()`:
  - Jeśli `REPOS_CONFIG_PATH` nie istnieje, sprawdzenie ścieżki wbudowanej `get_resource_path("repositories.json")` lub `BASE_DIR/repositories.json` przed utworzeniem nowego pliku.
  - Automatyczne scalanie brakujących repozytoriów z domyślnych, aby żadne repozytorium nie zostało utracone.

#### [MODIFY] `build_exe.py`
- Dodanie `repositories.json` do paczki `--add-data` w `build_exe.py` (`repositories.json;.`).

---

## Plan Weryfikacji

### Testy Automatyczne
1. Uruchomienie skryptu sprawdzającego `get_repositories()` i potwierdzenie obecności 14 repozytoriów.
2. Weryfikacja powiązania gwiazdek i skilli dla każdego z 14 repozytoriów.
3. Re-kompilacja `.EXE` i weryfikacja.

### Weryfikacja Manualna
1. Uruchomienie aplikacji i kliknięcie przycisku **📁 Repozytoria** — weryfikacja listy 14 repozytoriów.
2. Sprawdzenie liczby wyświetlanych skilli w filtrach.
