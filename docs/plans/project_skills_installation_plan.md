# Plan wdrożenia: Instalacja Skilli w Projektach (Project Skills Installation Plan)

## Cel
Obecnie wszystkie skille są instalowane wyłącznie globalnie:
- Gemini/AGY: w `~/.gemini/antigravity-cli/skills/<skill-name>`
- Claude Code: w `~/.claude/skills/<skill-name>`

Zgodnie z wymaganiem, umożliwiamy użytkownikowi instalację skilli w określonym projekcie poprzez podanie ścieżki do jego folderu głównego (workspace root). Domyślne zachowanie to nadal instalacja globalna.
- Projekt Gemini/AGY: `<project-root>/.agents/skills/<skill-name>`
- Projekt Claude Code: `<project-root>/.claude/skills/<skill-name>`

---

## Proponowane Zmiany

### 1. Backend (`backend/skills.py` & `backend/app.py`)

- **`/api/installed`**: Będzie przyjmować opcjonalny parametr `project_path`. Jeśli zostanie podany, backend sprawdzi obecność skilli w folderach projektu i zwróci je w słowniku pod kluczami `gemini_project` oraz `claude_project`.
- **`/api/install` & `/api/uninstall`**: Będą przyjmować opcjonalny parametr `project_path`. Jeśli zostanie podany, operacja zapisu/usuwania zostanie skierowana na odpowiednie ścieżki w projekcie.
- **`/api/validate_project_path`**: Nowy endpoint GET sprawdzający, czy podany folder istnieje na dysku lokalnym (zwraca status `valid` oraz sformatowaną ścieżkę).

### 2. Frontend — Wybór Projektu w UI (`frontend/index.html` & `frontend/styles.css`)

- Dodamy w sekcji nagłówka (lub tuż pod nim) dedykowaną kontrolkę wyboru projektu:
  - Input tekstowy: `Lokalizacja projektu: [ C:\ścieżka\do\projektu ]`
  - Wskaźnik walidacji: 🟢 Aktywny projekt / ⚪ Domyślny (Globalny) / 🔴 Błędny folder
- Wybrana ścieżka będzie automatycznie zapisywana w `localStorage` pod kluczem `catalog_projectPath`.

### 3. Frontend — Logika instalacji i odinstalowania (`frontend/app.js`)

- Podczas instalacji skilla:
  - Jeśli pole projektu jest uzupełnione poprawną ścieżką, otworzymy customowy dialog pytający użytkownika:
    - „Gdzie chcesz zainstalować ten skill?”
    - Przycisk 1: **Globalnie (domyślnie)**
    - Przycisk 2: **W aktywnym projekcie**
  - Jeśli pole projektu jest puste lub niepoprawne, instalacja nastąpi bezpośrednio globalnie (bez promptu).
- Podczas deinstalacji:
  - Sprawdzimy, gdzie skill jest aktualnie zainstalowany dla wybranej platformy.
  - Jeśli jest zainstalowany zarówno w projekcie, jak i globalnie, zapytamy użytkownika, którą instalację chce usunąć.
- Na karcie skilla (status instalacji):
  - Zamiast pojedynczego statusu `AGY 🟢 / ⚪` wprowadzimy czytelne znaczniki:
    - Globalnie: `AGY Global: 🟢` / `Claude Global: 🟢`
    - W projekcie (tylko gdy podano projekt): `AGY Projekt: 🟢` / `Claude Projekt: 🟢`

---

## Szczegółowe Zmiany w Kodzie

### Component: Backend

#### [MODIFY] `backend/skills.py`
- Zmiana `get_installed_skills(project_path=None)`:
```python
def get_installed_skills(project_path=None):
    # ... skanowanie globalne ...
    gemini_project = []
    claude_project = []
    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        gemini_proj_dir = os.path.join(project_path, ".agents", "skills")
        if os.path.exists(gemini_proj_dir) and os.path.isdir(gemini_proj_dir):
            for name in os.listdir(gemini_proj_dir):
                if os.path.isdir(os.path.join(gemini_proj_dir, name)):
                    gemini_project.append(name)
        claude_proj_dir = os.path.join(project_path, ".claude", "skills")
        if os.path.exists(claude_proj_dir) and os.path.isdir(claude_proj_dir):
            for name in os.listdir(claude_proj_dir):
                if os.path.isdir(os.path.join(claude_proj_dir, name)):
                    claude_project.append(name)
    return {
        "gemini": gemini_installed,
        "claude": claude_installed,
        "gemini_project": gemini_project,
        "claude_project": claude_project
    }
```
- Zmiana `install_skill(name, path, repo_name, targets, project_path=None)`:
```python
    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        dest_skills = os.path.join(project_path, ".agents", "skills", name)
        dest_claude = os.path.join(project_path, ".claude", "skills", name)
        dest_legacy = None
    else:
        dest_skills = os.path.join(CLI_PATH, "skills", name)
        dest_claude = os.path.join(CLAUDE_PATH, name)
        dest_legacy = os.path.join(CLI_PATH, name)
```

#### [MODIFY] `backend/app.py`
- Dodanie opcjonalnego `project_path` do `/api/installed`, `/api/install` oraz `/api/uninstall`.
- Dodanie endpointu GET `/api/validate_project_path`.

---

### Component: Frontend

#### [MODIFY] `frontend/index.html`
Dodanie w nagłówku sekcji projektu:
```html
<div class="project-selector-container" style="margin-top: 15px; display: flex; align-items: center; gap: 10px; background: rgba(255, 255, 255, 0.03); padding: 10px 16px; border-radius: 12px; border: 1px solid var(--border-color);">
    <span style="font-size: 0.85rem; font-weight: 600; color: var(--text-secondary);">Instalacja w projekcie:</span>
    <input type="text" id="project-path-input" placeholder="Wklej ścieżkę do projektu (np. C:\projekty\mój-projekt)..." style="flex: 1; background: var(--bg-surface); border: 1px solid var(--border-color); color: #fff; padding: 6px 12px; border-radius: 8px; font-size: 0.85rem;">
    <span id="project-status-dot" style="width: 10px; height: 10px; background: #64748b; border-radius: 50%; display: inline-block;" title="Brak aktywnego projektu"></span>
    <span id="project-status-text" style="font-size: 0.8rem; color: var(--text-muted); font-weight: 600;">Globalna</span>
</div>
```

#### [MODIFY] `frontend/app.js`
- Zaimportowanie `projectPath` z localStorage podczas `init()`.
- Dynamiczna walidacja i aktualizacja stanu kropki (`project-status-dot`).
- Modyfikacja `handleSkillAction` do pytania o lokalizację (Global vs Projekt) w przypadku aktywnego projektu.
- Wyrenderowanie na karcie stanu dla obu lokalizacji:
```html
<div style="display: flex; flex-direction: column; gap: 4px; font-size: 0.75rem;">
    <div>AGY: Global ${isGlobalAgy ? '🟢' : '⚪'}${projectPathVal ? ` / Projekt ${isProjAgy ? '🟢' : '⚪'}` : ''}</div>
    <div>Claude: Global ${isGlobalClaude ? '🟢' : '⚪'}${projectPathVal ? ` / Projekt ${isProjClaude ? '🟢' : '⚪'}` : ''}</div>
</div>
```

---

## Weryfikacja
1. **Instalacja globalna**: Działa domyślnie, pliki trafiają do katalogu użytkownika.
2. **Instalacja w projekcie**: Wpisanie poprawnej ścieżki i zainstalowanie skilla do projektu tworzy foldery `.agents/skills/<skill>` lub `.claude/skills/<skill>` wewnątrz wskazanego folderu.
3. **Odinstalowanie w projekcie**: Usuwa pliki skilla wyłącznie z folderu projektu.
