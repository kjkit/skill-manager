# Plan Implementacji: Globalny Folder Skilli i Onboarding na Nowym Komputerze

## 1. Kontekst Biznesowy i Problem
Gdy użytkownik wchodzi do aplikacji **Agents Skills Manager** po raz pierwszy z nowego komputera (nowa przeglądarka, brak ciasteczek i pamięci lokalnej):
1. **Brak wybranego projektu** (`projectPath` jest pusty) oznacza, że aplikacja domyślnie działa w **zasięgu globalnym** (Global Scope) dla wybranego agenta: **Google Antigravity (Agy)** lub **Anthropic Claude Code**.
2. W środowisku przeglądarkowym piaskownica (sandbox) uniemożliwia przeglądarce bezpośredni odczyt lokalnego dysku użytkownika (`~/.gemini/antigravity-cli/skills` lub `~/.claude/skills`) bez jednorazowej zgody użytkownika uzyskanej przez **Web File System Access API** (`window.showDirectoryPicker()`).
3. W efekcie użytkownik na nowym komputerze widzi niespójny stan: albo stan serwera zdalnego, albo brak informacji o tym, które skille ma już zainstalowane na swoim urządzeniu.

---

## 2. Cele Architektoniczne
1. **Automatyczna detekcja pierwszego wejścia (First-Run Detection)**: Rozpoznanie, że na danym komputerze/przeglądarce nie powiązano jeszcze globalnego folderu skilli dla aktywnego środowiska (`gemini` lub `claude`).
2. **Onboarding i Prośba o Dostęp (Global Folder Authorization)**:
   - Elegancki, intuicyjny modal powitalny / baner kontekstowy z jasną informacją dla użytkownika, do którego folderu menedżer potrzebuje wglądu:
     - Dla **Antigravity (Agy)**: `%USERPROFILE%\.gemini\antigravity-cli\skills` (Win) lub `~/.gemini/antigravity-cli/skills` (Mac/Linux).
     - Dla **Claude Code**: `%USERPROFILE%\.claude\skills` (Win) lub `~/.claude/skills` (Mac/Linux).
   - Opcja jednoklikowego wskazania katalogu lub kontynuacji w trybie tylko do odczytu / serwerowym.
3. **Persystencja w IndexedDB (`FSStore`)**:
   - Trwałe zapamiętanie uchwytów `globalAgyDirHandle` i `globalClaudeDirHandle`.
   - Automatyczna weryfikacja i odnawianie uprawnień (`queryPermission` / `requestPermission`) przy ponownych odwiedzinach.
4. **Skanowanie i Wykrywanie Zainstalowanych Skilli (Deep Discovery)**:
   - Skanowanie podfolderów w globalnym katalogu klienta.
   - Odczyt tożsamości z `.skill-identity.json` oraz weryfikacja zawartości `SKILL.md`.
   - Oznaczanie skilli w UI jako zainstalowane globalnie (zielone plakietki, liczniki, filtry `Zainstalowane`).
5. **Wskaźnik Globalny w Nagłówku (Global Scope Indicator)**:
   - Wizualizacja aktywnego folderu globalnego w pasku kontekstu obok przełącznika projektów.
   - Dynamiczny przycisk `[Połącz folder globalny]` / `[Zmień folder]` / `[Odśwież skan]`.
   - Płynna zmiana kontekstu przy przełączaniu między zakładkami **ANTIGRAVITY** a **CLAUDE AI**.
6. **Wsparcie dla Web Client Deployment**:
   - Możliwość instalowania i odinstalowywania skilli bezpośrednio w globalnym folderze klienta przez przeglądarkę (Web FS API), nawet jeśli backend działa na zdalnym serwerze w kontenerze.

---

## 3. Szczegółowy Zakres Prac Implementacyjnych

### Krok 1: Rozbudowa modułu persystencji `frontend/js/modules/fs_store.js`
- Dodanie obsługi kluczy `globalAgyHandle` oraz `globalClaudeHandle` w obiekcie IndexedDB.
- Funkcje:
  - `saveGlobalHandle(system, handle)`
  - `getGlobalHandle(system)`
  - `clearGlobalHandle(system)`
  - `scanSkillsFromDirectoryHandle(dirHandle)` – uniwersalny skaner katalogu skilli (zwracający nazwy, metadane tożsamości z `.skill-identity.json` i sygnatury skilli).

### Krok 2: Komponent Onboardingu Globalnego w `frontend/index.html`
- Nowy modal / baner powitalny: `global-folder-onboarding-modal`.
- Wyjaśnienie celu wglądu do folderu skilli (bezpieczeństwo, zero-cloud storage, pełna prywatność).
- Podpowiedź ze ścieżką domyślną zależnie od systemu operacyjnego (detekcja `navigator.userAgent`).
- Wielojęzyczność (PL / EN) zintegrowana ze słownikiem `i18n.js`.

### Krok 3: Integracja Logiki Stanu w `frontend/js/app.js`
- W funkcji `init()`:
  - Gdy `!projectPath`:
    - Pobranie `getGlobalHandle(activeSystem)`.
    - Jeśli uchwyt istnieje i uprawnienia są nadane -> przeskanowanie folderu i zasilenie zbioru `installedGemini` / `installedClaude`.
    - Jeśli uchwyt nie istnieje i jest to pierwsze uruchomienie -> aktywacja banera/modalu prośby o dostęp do globalnego folderu.
- Obsługa przełącznika `selectSystem(system)`:
  - Automatyczne przeładowanie i sprawdzenie uchwytu dla przełączonego agenta (`gemini` <-> `claude`).
- Obsługa instalacji/deinstalacji skilla:
  - Jeśli `!projectPath` i posiadamy uchwyt do globalnego katalogu klienta -> zapisywanie/usuwanie bezpośrednio w tym uchwycie z odświeżeniem widoku.

### Krok 4: Wskaźnik Stanu Globalnego w UI (`project-status-badge`)
- Gdy brak aktywnego projektu:
  - Stan zautoryzowany: `🌐 Globalny [Agy/Claude]: [folder_name]` z zieloną diodą.
  - Stan niezautoryzowany: `⚠️ Globalny [Agy/Claude]: Wymaga wskazania folderu` z żółtą diodą i interaktywnym kliknięciem otwierającym dialog wyboru.

### Krok 5: Aktualizacja Słowników `frontend/js/i18n.js`
- Dodanie kluczy tłumaczeń dla modalu onboardingu, ścieżek podpowiedzi, powiadomień o pomyślnym połączeniu oraz komunikatów o braku uprawnień.

### Krok 6: Testy i Walidacja
- Testy jednostkowe JavaScript weryfikujące poprawność parsowania tożsamości skilli w `scanSkillsFromDirectoryHandle`.
- Uruchomienie pełnego zestawu testów Python (`python -m unittest discover tests`) w celu potwierdzenia braku regresji.

---

## 4. Schemat Przepływu (Workflow)

```mermaid
flowchart TD
    Start["Użytkownik wchodzi na stronę (nowy komputer)"] --> CheckProj{"Czy wybrano projekt deweloperski?"}
    
    CheckProj -- Tak --> ProjMode["Tryb Projektu (Local / Web FS)"]
    CheckProj -- Nie --> CheckHandle{"Czy istnieje uchwyt do globalnego folderu w IndexedDB dla Agy/Claude?"}
    
    CheckHandle -- Tak --> VerifyPerm{"Weryfikacja uprawnień (queryPermission)"}
    VerifyPerm -- Przyznane --> ScanSkills["Skanowanie folderu i odczyt zainstalowanych skilli"]
    VerifyPerm -- Wymaga zapytania --> RequestPerm["Zapytanie o odnowienie uprawnień (requestPermission)"]
    RequestPerm -- Przyznane --> ScanSkills
    RequestPerm -- Odrzucone --> ShowWarning["Wskaźnik: Folder wymaga ponownej autoryzacji"]
    
    CheckHandle -- Nie --> ShowOnboarding["Wyświetlenie Banera / Modalu Onboardingu:<br/>'Wskaż swój globalny folder skilli Agy/Claude'"]
    ShowOnboarding --> UserAction{"Decyzja użytkownika"}
    UserAction -- Wskaż folder --> PickDir["showDirectoryPicker() -> Wybór folderu"]
    PickDir --> SaveHandle["Zapis uchwytu w IndexedDB"]
    SaveHandle --> ScanSkills
    UserAction -- Pomiń --> ServerDefault["Użyj domyślnego widoku serwera"]
    
    ScanSkills --> UpdateUI["Oznaczenie zainstalowanych skilli w UI (zielone plakietki, liczniki)"]
```
