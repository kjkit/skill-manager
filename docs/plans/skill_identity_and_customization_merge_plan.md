# Plan Jednoznacznej Identyfikacji Skilli oraz Zachowania Własnych Zmian przy Aktualizacji (3-Way Merge)

## Wstęp i Cele

W niniejszym planie rozwiązujemy dwa kluczowe wyzwania:
1. **Jednoznaczne Rozróżnianie Skilli (`Unique Identity`)**: W przypadku gdy dwa repozytoria posiadają skille o tej samej nazwie (np. `python-pro`), system identyfikuje i śledzi źródło z wykorzystaniem klucza composite: **`repo_name:path`** (np. `agentic-awesome-skills:skills/python-pro`).
2. **Zachowanie Własnych Zmian podczas Aktualizacji (`3-Way Line Merge`)**: Gdy użytkownik wyedytował skill (`SKILL.md`), a następnie klika "Aktualizuj", nowa wersja z repozytorium **nie zastępuje w ciemno** pliku użytkownika. System wykonuje **inteligentne 3-drożne scalanie tekstowe (3-Way Merge)**, zachowując autorskie instrukcje użytkownika.

---

## Prezentowanie Jednoczesnej Instalacji Globalnej i Projektowej (`Dual Scope Display`)

> [!TIP]
> **Jak prezentowany jest skill zainstalowany ZARÓWNO globalnie, jak i w projekcie lokalnym?**
> 1. **Karta Skilla**: Wyświetla **obie odznaki jednocześnie**: **`🌐 Globalna`** oraz **`📁 Projekt`**.
> 2. **Filtry Statusu**:
>    - Wybór filtra **`W projekcie`** wyświetli kartę z podświetloną odznaką **`📁 Projekt`**.
>    - Wybór filtra **`Globalnie`** wyświetli kartę z podświetloną odznaką **`🌐 Globalna`**.
> 3. **Edycja i Aktualizacja (`Contextual Action`)**:
>    - Przy kliknięciu `Edytuj` lub `Aktualizuj`, gdy skill istnieje w obu miejscach, modal pozwala wybrać docelowy zakres (np. *"Edytuj w projekcie"* vs *"Edytuj globalnie"*), dzięki czemu użytkownik ma 100% kontroli nad zakresem swoich zmian.

---

## Miejsca Przechowywania Metadanych Instalacji (`installed_metadata.json`)

Plik metadanych instalacji przechowywany jest w zależności od systemu (Antigravity vs Claude) oraz kontekstu (Globalny vs Projekt):

> [!IMPORTANT]
> 1. **Dla instalacji globalnych (`Global Scope`)**:
>    - **Antigravity (Gemini)**:
>      - Ścieżka skilli: `C:\Users\<User>\.gemini\antigravity-cli\skills\<nazwa>`
>      - Ścieżka metadanych: `C:\Users\<User>\.gemini\antigravity-cli\installed_metadata.json`
>    - **Claude AI**:
>      - Ścieżka skilli: `C:\Users\<User>\.claude\skills\<nazwa>`
>      - Ścieżka metadanych: `C:\Users\<User>\.claude\installed_metadata.json`
> 
> 2. **Dla instalacji w projekcie lokalnym (`Project Scope`)**:
>    - **Antigravity (Gemini)**: `[Katalog_Projektu]\.agents\skills\<nazwa>` oraz `[Katalog_Projektu]\.agents\installed_metadata.json`
>    - **Claude AI**: `[Katalog_Projektu]\.claude\skills\<nazwa>` oraz `[Katalog_Projektu]\.claude\installed_metadata.json`
> 
> Dzięki temu przeniesienie folderu projektu na inny dysk lub maszynę zachowuje kompletny stan zainstalowanych w nim skilli oraz własnych modyfikacji w obu systemach AI!

---

## Architektura i Przepływ Danych

### 1. Złożony Klucz Identyfikacji Skilla (`Composite Unique Key`)
- Każdy skill w systemie operuje na unikalnym kluczu `skill_key = f"{repo_name}:{path}"`.
- Metadane w `installed_metadata.json` będą przechowywane pod kluczem composite z pełnym zapasem kompatybilności wstecznej dla wpisów z samymi nazwami.

Struktura wpisu w `installed_metadata.json`:
```json
{
  "agentic-awesome-skills:skills/python-pro": {
    "name": "python-pro",
    "repo_name": "agentic-awesome-skills",
    "path": "skills/python-pro",
    "version": "2026-07-20",
    "installed_at": "2026-07-27 00:00:00",
    "targets": ["gemini", "claude"],
    "is_customized": true,
    "user_custom_content": "... treść z modyfikacjami użytkownika ...",
    "original_base_content": "... oryginalna treść z repo z momentu instalacji ..."
  }
}
```

---

### 2. Silnik Inteligentnego Scalania Zmian (`3-Way Merge Engine`)

Podczas wykonywania aktualizacji (`install_skill` z flagą aktualizacji):
1. **Brak modyfikacji własnych (`is_customized == False`)**: Wykonywana jest standardowa czysta instalacja nowej wersji z repo.
2. **Występują modyfikacje własne (`is_customized == True`)**:
   - System pobiera 3 wersje pliku `SKILL.md`:
     - **Base**: `original_base_content` (wersja z bazowego repo w momencie edycji/instalacji).
     - **Mine**: `user_custom_content` (wyedytowana wersja użytkownika z dysku).
     - **Theirs**: `repo_new_content` (najnowsza wersja skilla w zaktualizowanym repozytorium).
   - Za pomocą algorytmu różnicowego Python (`difflib` + line 3-way merge logic):
     - Zmiany wprowadzone przez użytkownika są nanoszone na nową wersję repozytorium.
     - W przypadku braku bezpośrednich konfliktów — scalanie przebiega automatycznie.
     - W przypadku konfliktów w tych samych liniach — autorskie sekcje użytkownika są bezpiecznie dołączane w sekcji `## Autorskie Modyfikacje Użytkownika`.
   - Nowo scalony plik zostaje zapisany w docelowym katalogu skilli (`.agents/skills/name` lub `~/.gemini/skills/name`).
   - W metadanych odświeżana jest treść `original_base_content` do nowej wersji z repo.

---

### 3. Oznaczenie Wizualne we Frontendzie (`UI Customization Badge`)
- Na kartach skilli wyedytowanych przez użytkownika pojawi się wyraźna badge w odcieniach fioletu/szmaragdu:
  **`✏️ Zmiany własne`** (informująca, że plik posiada autorskie modyfikacje, które zostaną połączone przy aktualizacji).

---

## Proponowane Zmiany w Plikach

1. **`backend/skills.py`**:
   - Ujednolicenie odczytu/zapisu `installed_metadata.json` z uwzględnieniem ścieżek globalnych (`.gemini` oraz `.claude`) i ścieżek projektu (`.agents` oraz `.claude`).
   - Aktualizacja `install_skill()` o logikę 3-way merge przy aktualizacji customizowanych skilli.
   - Aktualizacja `save_installed_skill_content()` o zapis flagi `is_customized: True` i snapshotu `user_custom_content`.
2. **`backend/app.py`**:
   - Przekazywanie `repo_name` i `path` w zapytaniach instalacji/aktualizacji.
3. **`frontend/app.js`**:
   - Wyświetlanie obu odznak `🌐 Globalna` i `📁 Projekt` oraz badge `✏️ Zmiany własne` na kartach skilli.

---

## Plan Weryfikacji

### 1. Testy Jednostkowe i Integracyjne Pythona
- Utworzenie testu symulującego edycję skilla przez użytkownika, a następnie wywołanie aktualizacji repozytorium i weryfikacja scalonego pliku `SKILL.md`.

### 2. Testy Ręczne
- Wyedytowanie pliku `SKILL.md` w edytorze.
- Weryfikacja wyświetlania plakietki `✏️ Zmiany własne`.
- Uruchomienie aktualizacji skilla i sprawdzenie obecności połączonych zmian.
- Plik `.exe` nie będzie tworzony bez wyraźnego polecenia.
