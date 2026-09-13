# Plan Wdrożenia: Domyślne Repozytoria i Automatyczne Pobieranie (Git Clone na Żądanie)

## Opis Wymagań

Użytkownik zgłosił dwa wymagania odnośnie zarządzania repozytoriami:
1. **Zapisywanie wszystkich domyślnych repozytoriów**: Przy pierwszym uruchomieniu aplikacji (gdy tworzony jest plik konfiguracyjny `repositories.json` w katalogu danych `data/`), należy domyślnie dodać wszystkie **8 repozytoriów** skonfigurowanych w pliku `repositories.json`.
2. **Automatyczne klonowanie przy braku folderu na dysku**: Gdy użytkownik kliknie **"Aktualizuj"** (dla pojedynczego repozytorium lub przyciskiem **"🔄 Aktualizuj wszystkie"**), a dany folder repozytorium nie istnieje lokalnie na dysku, aplikacja zamiast rzucać błędem ma automatycznie wykonać `git clone <url> <path>` i pobrać repozytorium.

---

## Proponowane Zmiany w Kodzie

### 1. Definicja 8 Domyślnych Repozytoriów w `backend/repositories.py`

#### [MODIFY] `backend/repositories.py`
Zastąpienie jednopozycyjnej listy domyślnej pełnym zestawem 8 repozytoriów z użyciem uniwersalnej ścieżki `REPOS_DIR` (`data/cloned_repos/`):

```python
DEFAULT_REPOSITORIES = [
    {
        "name": "agentic-awesome-skills",
        "url": "https://github.com/sickn33/agentic-awesome-skills.git",
        "path": os.path.join(REPOS_DIR, "agentic-awesome-skills"),
        "is_default": True
    },
    {
        "name": "caveman-skills",
        "url": "https://github.com/JuliusBrussee/skills.git",
        "path": os.path.join(REPOS_DIR, "JuliusBrussee-caveman")
    },
    {
        "name": "taste-skills",
        "url": "https://github.com/Leonxlnx/taste-skill.git",
        "path": os.path.join(REPOS_DIR, "taste-skill")
    },
    {
        "name": "antrophics-oficial-skills",
        "url": "https://github.com/anthropics/skills.git",
        "path": os.path.join(REPOS_DIR, "antrophics_oficial")
    },
    {
        "name": "ui-ux-pro-max-skills",
        "url": "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill",
        "path": os.path.join(REPOS_DIR, "ui-ux-pro-max-skill")
    },
    {
        "name": "mattpocock-skills",
        "url": "https://github.com/mattpocock/skills.git",
        "path": os.path.join(REPOS_DIR, "mattpocock-skills")
    },
    {
        "name": "obra-superpowers-skills",
        "url": "https://github.com/obra/superpowers.git",
        "path": os.path.join(REPOS_DIR, "obra-superpowers-skills")
    },
    {
        "name": "coreyhaines31-marketing-skills",
        "url": "https://github.com/coreyhaines31/marketingskills.git",
        "path": os.path.join(REPOS_DIR, "coreyhaines31-marketing-skills")
    }
]
```

W `get_repositories()`:
- Jeśli `REPOS_CONFIG_PATH` nie istnieje, tworzymy go z zawartością `DEFAULT_REPOSITORIES`.
- Jeśli plik istnieje, normalizujemy ścieżki (jeśli ścieżka z pliku wskazuje na nieistniejący absolutny folder dev, przypisujemy odpowiedni katalog w `REPOS_DIR`).

---

### 2. Automatyczne Klonowanie w `update_repository()`

#### [MODIFY] `backend/repositories.py`
Modyfikacja logiki w `update_repository(name)`:

```python
def update_repository(name):
    repos = get_repositories()
    repo = None
    for r in repos:
        if r.get("name") == name:
            repo = r
            break
            
    if not repo:
        raise ValueError("Repozytorium nie zostało znalezione.")
        
    repo_path = repo.get("path")
    repo_url = repo.get("url")

    if not repo_path:
        repo_path = os.path.join(REPOS_DIR, name)
        repo["path"] = repo_path

    # Jeśli folder nie istnieje lub brakuje w nim podkatalogu .git, wykonujemy clone
    git_dir = os.path.join(repo_path, ".git")
    if not os.path.exists(repo_path) or not os.path.exists(git_dir):
        if not repo_url:
            raise ValueError(f"Brak adresu URL dla repozytorium '{name}' do wykonania git clone.")
            
        os.makedirs(os.path.dirname(repo_path), exist_ok=True)
        if os.path.exists(repo_path) and not os.path.exists(git_dir):
            safe_remove(repo_path)
            
        res = subprocess.run(["git", "clone", repo_url, repo_path], capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"Git clone nie powiódł się: {res.stderr.strip()}")
        output_msg = f"Repozytorium '{name}' zostało pomyślnie pobrane (git clone)."
    else:
        res = subprocess.run(["git", "pull"], cwd=repo_path, capture_output=True, text=True, check=True)
        output_msg = res.stdout.strip()
        
    write_initial_scan_status(repo_path, "scanning")
    threading.Thread(target=run_snyk_scan, args=(repo_path,), daemon=True).start()
    
    # Czyszczenie pamięci cache wersji
    ...
```

---

### 3. Aktualizacja Pliku `repositories.json` w Głównym Katalogu

#### [MODIFY] `repositories.json`
Zaktualizujemy główny plik `repositories.json`, aby używał uniwersalnych ścieżek relatywnych dla wbudowanych domyślnych repozytoriów.

---

## Plan Weryfikacji

1. **Test Jednostkowy / Skryptowy**:
   - Przeprowadzenie testu dodawania 8 domyślnych repozytoriów przy wyczyszczonym `DATA_DIR`.
   - Wywołanie `update_repository("taste-skills")` na braku folderu i potwierdzenie, że sklonowało się z sukcesem.
2. **Kompilacja EXE**:
   - Przekompilowanie pliku `.exe` za pomocą `build_exe.py`.
3. **Manualny Test EXE**:
   - Uruchomienie `release/AntigravitySkillsManager.exe` z nowego czystego katalogu.
   - Wykorzystanie przycisku **"🔄 Aktualizuj wszystkie"** do automatycznego pobrania wszystkich brakujących repozytoriów.
