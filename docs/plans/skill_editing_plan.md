# Plan Wdrożenia: Edycja Zainstalowanych Skilli i Zapis do Pliku SKILL.md

## Cel i Zakres Zmian

Celem funkcji jest umożliwienie użytkownikowi **edycji treści dowolnego zainstalowanego skilla** (zarówno w trybie globalnym, jak i projektowym) bezpośrednio z poziomu interfejsu aplikacji webowej i natychmiastowego zapisu zmian do pliku `SKILL.md` na dysku.

---

## Proponowane Zmiany w Komponentach

### 1. Backend: Nowe Endpointy Odczytu i Zapisu Treści Skilla

#### [MODIFY] `backend/skills.py`
Dodanie funkcji pomocniczych:
- `get_installed_skill_file_paths(skill_name, project_path)`: Zwraca ścieżki do plików `SKILL.md` zainstalowanego skilla (uwzględniając `.gemini/antigravity-cli/skills`, `.claude/skills` oraz wersje projektowe `.agents/skills` / `.claude/skills`).
- `read_installed_skill_content(skill_name, project_path)`: Odczytuje treść pliku `SKILL.md`.
- `save_installed_skill_content(skill_name, content, project_path)`: Zapisuje nową treść w formacie UTF-8 do wszystkich aktywnych lokalizacji zainstalowanego skilla.

#### [MODIFY] `backend/app.py`
Dodanie dwóch endpointów API:
1. `GET /api/skills/content?name={name}` – zwraca treść pliku `SKILL.md` oraz ścieżkę na dysku.
2. `POST /api/skills/content` – przyjmuje JSON `{"name": "...", "content": "..."}` i zapisuje zmiany do pliku na dysku.

---

### 2. Frontend: Modal Edytora Markdown i Przycisk "Edytuj"

#### [MODIFY] `frontend/index.html`
Dodanie struktury okna modala edytora `#skill-editor-modal`:
- Tytuł z nazwą skilla i informacją o ścieżce pliku.
- Pole tekstowe `<textarea>` stylizowane monospaced fontem z podglądem liczby znaków.
- Skrót klawiszowy `Ctrl + S` do szybkiego zapisu.
- Przycisk `💾 Zapisz zmiany` z animacją oraz komunikatem o powodzeniu zapisu.

#### [MODIFY] `frontend/app.js`
- Dodanie przycisku **"Edytuj"** na kartach zainstalowanych skilli (obok przycisku "Eksploruj").
- Zaimplementowanie funkcji `openSkillEditorModal(skillName)`, `closeSkillEditorModal()` oraz `saveSkillContent()`.

#### [MODIFY] `frontend/styles.css`
- Dopisanie stylów dla przycisku `.edit-btn` (subtelny niebieski/fioletowy akcent) oraz układu formularza edytora tekstowego.

---

## Plan Weryfikacji

### Testy Manualne
1. **Wyświetlenie przycisku**: Upewnienie się, że przycisk "Edytuj" pojawia się tylko przy zainstalowanych skillach.
2. **Odczyt treści**: Kliknięcie "Edytuj" na zainstalowanym skillu (np. `caveman`) – otwarcie modala i załadowanie pełnej treści pliku `SKILL.md`.
3. **Zapis treści**: Modyfikacja opisu lub instrukcji w edytorze i kliknięcie "Zapisz zmiany" (lub `Ctrl + S`).
4. **Weryfikacja na dysku**: Sprawdzenie czy plik `SKILL.md` na dysku zawiera dokładnie nowe wpisy.
5. **Kompilacja EXE**: Plik `.exe` nie będzie generowany bez wyraźnego polecenia.
