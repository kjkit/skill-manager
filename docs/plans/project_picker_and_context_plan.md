# Plan Wdrożenia: Wybór Folderu Projektu, Nazwa Aplikacji i Zasięg Skilli (Globalny vs Projektowy)

## Wstęp i Cele Zmian

Użytkownik zgłosił 3 wymagania funkcjonalne:
1. **Wybór folderu w Projekcie Lokalnym**: Dodanie przycisku otwierającego natywne okno dialogowe Windows (`folder picker`) do wyboru folderu projektu.
2. **Nazwa aplikacji w menu górnym**: Wyświetlanie czytelnej nazwy aplikacji `Antigravity Skills Manager` w górnym pasku nawigacyjnym.
3. **Jasne rozróżnienie Skilli Globalnych i Projektowych**: Wyświetlanie informacji o kontekście działania (Zasięg Globalny vs Zasięg Projektu) na kartach skilli, w widoku paska statusu oraz na filtrach.

---

## Proponowane Zmiany w Kodzie

### 1. Wybór Folderu Projektu (Natywne Okno Dialogowe)

#### [MODIFY] `backend/app.py`
Dodanie endpointu `POST /api/select_project_folder`:
- Uruchamia natywne okno dialogowe Windows (`tkinter.filedialog.askdirectory` z podwieszonym okna `topmost` lub PowerShell `FolderBrowserDialog` w przypadku braku UI).
- Zwraca wybraną bezwzględną ścieżkę do folderu projektu `{ "status": "success", "path": "C:\\sciezka\\do\\projektu" }`.

#### [MODIFY] `frontend/index.html` & `frontend/app.js`
- Obok pola wpisywania ścieżki w sekcji "Projekt lokalny" dodamy przycisk `📂 Wybierz folder`.
- Kliknięcie przycisku wywołuje `/api/select_project_folder`, wpisuje wybraną ścieżkę do pola tekstowego, zapisuje w `localStorage` i odświeża katalog skilli.

---

### 2. Nazwa Aplikacji w Menu Górnym

#### [MODIFY] `frontend/index.html` & `frontend/styles.css`
W górnej sekcji menu (`.logo-area`) dodamy wyróżnioną plakietkę z nazwą aplikacji:
```html
<div class="app-brand-badge" style="display: flex; align-items: center; gap: 8px; background: rgba(139, 92, 246, 0.15); border: 1px solid rgba(139, 92, 246, 0.3); padding: 6px 14px; border-radius: 12px;">
    <span style="font-size: 1rem;">⚡</span>
    <span style="font-weight: 800; font-size: 0.95rem; color: #fff; font-family: var(--font-display);">Antigravity Skills Manager</span>
</div>
```

---

### 3. Wizualne Rozróżnienie Skilli Globalnych i Projektowych

#### A. Wprowadzenie Dedykowanych Plakietek na Kartach Skilli (`frontend/app.js`)
Na każdej karcie skilla wprowadzimy czytelne odznaki określające zakres instalacji:
- **`🌐 Globalna`** (fioletowy/niebieski gradient): zainstalowana w katalogu użytkownika (`~/.gemini/antigravity-cli/skills` lub `~/.claude/skills`).
- **`📁 Projektowa`** (zielony/szmaragdowy gradient): zainstalowana w aktywnym projekcie lokalnym (`.agents/skills` lub `.claude/skills`).
- Jeżeli skill jest zainstalowany w obu miejscach naraz, na karcie pojawią się obie odznaki.

#### B. Wskaźnik Kontekstu w Pasku Wyboru Projektu
- **Gdy brak projektu**: Plakietka informacyjna `🌐 KONTEKST: GLOBALNY (~/.gemini/skills)`.
- **Gdy aktywano projekt**: Plakietka informacyjna `📁 KONTEKST PROJEKTU: [NazwaProjektu] (.agents/skills)`.

#### C. Dedykowane Filtry Statusowe
W pasku filtrów `#status-tabs-container` dodamy dwa filtry statusowe:
- `Zainstalowane w projekcie`
- `Zainstalowane globalnie`

---

## Plan Weryfikacji

### Testowanie Manualne
1. **Wybór Folderu**: Kliknięcie przycisku `📂 Wybierz folder` – weryfikacja czy otwiera się okno wyboru katalogów Windows i poprawnie wczytuje ścieżkę.
2. **Menu i Nazwa**: Sprawdzenie czy w lewym górnym rogu paska nawigacji widnieje logo i nazwa `Antigravity Skills Manager`.
3. **Rozróżnienie Kontekstu**:
   - Zainstalowanie skilla globalnie oraz zainstalowanie innego skilla w projekcie lokalnym.
   - Weryfikacja czy karty zawierają odznaki `🌐 Globalna` oraz `📁 Projektowa`.
   - Przetestowanie filtrowania przyciskami w menu.
4. **Kompilacja EXE**: Plik `.exe` nie będzie tworzony bez wyraźnego polecenia.
