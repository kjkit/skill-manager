# Plan Naprawy: Samodzielny Plik EXE bez Zewnętrznych Folderów

## Przyczyna Błędu

Gdy skopiujesz plik `AntigravitySkillsManager.exe` do innego folderu i go uruchomisz, pojawia się błąd:
`RuntimeError: Directory 'frontend' does not exist`

### Dlaczego tak się działo?
W pliku `backend/app.py` ścieżki do folderu `frontend` były zapisane w sposób względny:
`app.mount("/static", StaticFiles(directory="frontend"), name="static")`
oraz `FileResponse("frontend/index.html")`.

Gdy serwer uruchamiał się w innym katalogu (np. `C:\NowyFolder`), Python szukał fizycznego folderu `./frontend` w bieżącym katalogu roboczym zamiast wewnątrz zasobów wyekstrahowanych w pamięci podręcznej PyInstallera (`sys._MEIPASS`).

---

## Odpowiedź na pytanie Użytkownika

**Czy trzeba mieć foldery `frontend` i `backend` obok pliku `.exe`?**
**NIE!** Plik `.exe` ma być w 100% samodzielny. Po wprowadzeniu poniższej poprawki możesz przenieść sam plik `AntigravitySkillsManager.exe` do dowolnego folderu w systemie, a cała zawartość interfejsu WWW/HTML/CSS zostanie odczytana bezpośrednio z wnętrza pliku `.exe`.

---

## Proponowane Zmiany w Kodzie

### 1. Dedykowana Funkcja Pobierania Zasobów w `backend/config.py`

#### [MODIFY] `backend/config.py`
Dodanie funkcji `get_resource_path()` oraz stałej `FRONTEND_DIR`:

```python
def get_resource_path(relative_path: str) -> str:
    """Zwraca bezwzględną ścieżkę do zasobu, uwzględniając tryb zamrożony PyInstaller (_MEIPASS)."""
    if hasattr(sys, '_MEIPASS'):
        return os.path.join(sys._MEIPASS, relative_path)
    return os.path.join(BASE_DIR, relative_path)

FRONTEND_DIR = get_resource_path("frontend")
```

---

### 2. Aktualizacja Odwołań do Plików HTML/CSS w `backend/app.py`

#### [MODIFY] `backend/app.py`
Wykorzystanie stałej `FRONTEND_DIR` dla podpinania zasobów statycznych oraz szablonów:

```python
from backend.config import FRONTEND_DIR

# Mount static files folder
app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")

@app.get("/")
def get_index():
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))

# W funkcji explore_path:
with open(os.path.join(FRONTEND_DIR, "explore_dir.html"), "r", encoding="utf-8") as f:
    template = f.read()

with open(os.path.join(FRONTEND_DIR, "explore_file.html"), "r", encoding="utf-8") as f:
    template = f.read()
```

---

## Plan Weryfikacji

1. **Aktualizacja kodu**: Zastosowanie poprawek ścieżek w `backend/config.py` oraz `backend/app.py`.
2. **Kompilacja**: Uruchomienie `python build_exe.py`.
3. **Test Przenośności**:
   - Skopiowanie wygenerowanego pliku `release/AntigravitySkillsManager.exe` do osobnego, pustego katalogu tymczasowego (np. `C:\Users\konrad\Desktop\TestExe\`).
   - Uruchomienie `AntigravitySkillsManager.exe` z nowego folderu.
   - Potwierdzenie, że aplikacja uruchamia się bez błędów, wyświetla interfejs i tworzy w swoim nowym folderze tylko katalog `data/`.
