# Analiza i Rekomendacje Poprawek Kodu (Wzorce Python 3.12+)

Po przeprowadzeniu analizy kodu backendowego w katalogu `backend/` (`app.py`, `skills.py`, `repositories.py`, `config.py`, `adapters.py`), przygotowano dedykowany zestaw rekomendacji refaktoryzacyjnych opartych na nowoczesnym standardzie **Python 3.12+** oraz **FastAPI / Pydantic v2**.

---

## 1. Wykorzystanie `pathlib.Path` zamiast `os.path`

### Stan obecny:
W plikach `config.py`, `skills.py` i `app.py` znajduje się ponad 100 wywołań modułu `os.path` (`os.path.join`, `os.path.exists`, `os.path.abspath`, `os.makedirs`).

### Rekomendacja Python 3.12+:
Przejście na obiektowy interfejs `pathlib.Path`:
- Zastąpienie `os.path.join(CLI_PATH, "skills", name)` przez `CLI_PATH / "skills" / name`.
- Zastąpienie czytania/zapisu plików:
  ```python
  # Przeżytek (4 linie):
  with open(path, "r", encoding="utf-8") as f:
      content = f.read()

  # Nowoczesny wzorzec (1 linia):
  content = Path(path).read_text(encoding="utf-8")
  ```

---

## 2. Nowoczesne Typowanie (Python 3.10+ / 3.12 PEP 604 & PEP 695)

### Stan obecny:
Część funkcji nie posiada adnotacji typów lub używa przestarzałych importów `from typing import Optional, List, Dict`.

### Rekomendacja:
1. Zamiana `Optional[str]` na **`str | None`** (Unions z separatorem `|`).
2. Zamiana `List[str]` oraz `Dict[str, Any]` na natywne kolekcje **`list[str]`** oraz **`dict[str, Any]`**.
3. Pełne otypowanie funkcji w `backend/skills.py` i `backend/repositories.py`:
```python
# Przykład:
def read_installed_skill_content(
    name: str, 
    path: str | None = None, 
    repo_name: str | None = None, 
    project_path: str | None = None
) -> dict[str, Any]:
```

---

## 3. Strukturalne Dopasowanie Wzorców (`match ... case` w Python 3.10+)

### Stan obecny:
W `backend/skills.py` i `backend/app.py` filtry i akcje opierają się na ciągach `if / elif / else`.

### Rekomendacja:
Wykorzystanie structural pattern matching dla czytelności:
```python
match current_status_filter:
    case "installed":
        matches_status = is_installed
    case "installed-project":
        matches_status = is_project
    case "installed-global":
        matches_status = is_global
    case "to-update":
        matches_status = needs_update
```

---

## 4. Wykorzystanie `logging` Zamiast Unstructured `print()`

### Stan obecny:
W kodzie adaptacji i skanowania występują wywołania `print(...)`.

### Rekomendacja:
Wprowadzenie standardowego modułu `logging`:
```python
import logging

logger = logging.getLogger("skills_manager")
logger.info("Zapisano zmiany w skillu %s", name)
```

---

## 5. Przekazywanie Wyjątków z Chaining (`raise ... from e`)

### Stan obecny:
Przechwytywanie wyjątków w FastAPI endpoints bez zachowania oryginalnego tracebacu:
`raise HTTPException(status_code=500, detail=str(e))`

### Rekomendacja:
Stosowanie `raise HTTPException(...) from e` zapewniające 100% spójną diagnostykę w logach serwera uvicorn.

---

## Podsumowanie i Dalsze Kroki

Czy chcesz, abym wdrożył powyższe udoskonalenia i refaktoryzację dla kodu w `backend/`?
Plik `.exe` **nie** będzie generowany bez polecenia.
