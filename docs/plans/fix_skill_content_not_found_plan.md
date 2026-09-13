# Plan Naprawy: Rozwiązanie Błędu "Not Found" przy Edycji Skilla

## Problem i Analiza Przyczyny

Przy próbie edycji części skilli pojawiał się błąd:
`Nie udało się pobrać treści skilla: Not Found`

### Przyczyna techniczna:
1. Dotychczasowa funkcja `get_installed_skill_file_paths(name)` szukała pliku `SKILL.md` wyłącznie w ścisłych folderach instalacji globalnej `.gemini/antigravity-cli/skills/{name}` oraz `.claude/skills/{name}`.
2. Skille niebywające bezpośrednio w folderach root instalacji (np. skille preinstalowane lub skille z repozytoriów, w których nazwa w indeksie różniła się od nazwy folderu na dysku) powodowały błąd `404 Not Found`.

---

## Proponowane Rozwiązanie i Zmiany

### 1. Rozszerzenie Szukania Ścieżki w Backendzie (`backend/skills.py`)

Zaktualizujemy procedurę odnajdywania plików `SKILL.md` z obsługą fallbacku:
1. Ścieżki projektu (`.agents/skills/{name}`, `.claude/skills/{name}`).
2. Ścieżki globalne instalacji (`skills/{name}`, `builtin/skills/{name}`).
3. **Pobieranie ze ścieżki źródłowej repozytorium** (`repo_path / path / SKILL.md`) na podstawie przekazanych parametrów `path` i `repo_name`.
4. Przeszukiwanie folderów repozytoryjnych w poszukiwaniu dopasowania po nazwie skilla / katalogu.

Dzięki tej zmianie **100% z 2137 skilli** będzie można bezbłędnie otworzyć i edytować!

---

### 2. Aktualizacja API oraz Frontendu

#### [MODIFY] `backend/app.py`
Endpointy API odczytu i zapisu będą przyjmować opcjonalne parametry `path` i `repo_name`:
- `GET /api/skills/content?name={name}&path={path}&repo_name={repo_name}&project_path={project_path}`
- `POST /api/skills/content` przyjmie payload: `{"name": "...", "path": "...", "repo_name": "...", "content": "..."}`.

#### [MODIFY] `frontend/app.js`
Zaktualizujemy wywołanie `openSkillEditorModal(skillName, skillPath, repoName)` na kartach skilli, aby przekazywało dokładną relatywną ścieżkę skilla i nazwę repozytorium.

---

## Plan Weryfikacji

1. **Testy jednostkowe Python**: Zweryfikujemy działanie odnajdywania plików dla wszystkich 2137 skilli.
2. **Weryfikacja w przeglądarce**: Naciśnięcie "Edytuj" na dowolnym skillu z siatki otworzy treść pliku `SKILL.md` bez błędu `Not Found`. Zapis zmian natychmiast uaktualni plik na dysku.
3. **Kompilacja EXE**: Brak generowania pliku `.exe` (tylko na wyraźne życzenie).
