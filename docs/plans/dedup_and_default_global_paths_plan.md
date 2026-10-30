# Plan Implementacji: Deduplikacja Skilli Multi-Repo oraz Domyślne Ścieżki Globalne (Agy & Claude)

Niniejszy dokument przedstawia plan realizacji dwóch nowych wymagań zgłoszonych przez użytkownika w metodyce **Spec-Driven Development (SDD)**.

---

## 1. Wymaganie 1: Inteligentna Deduplikacja Skilli Multi-Repo i Intra-Repo

### 1.1. Diagnoza Stanu Obecnego
- Dotychczas, jeśli skill występował w kilku repozytoriach, a **nie był zainstalowany**, w katalogu pojawiały się wszystkie kafelki ze wszystkich repozytoriów (użytkownik widział np. 3 karty `frontend-design` lub 2 karty `caveman`).
- Deduplikacja ukrywała duplikaty dopiero po instalacji skilla z wybranego repozytorium.

### 1.2. Nowe Wymagania Funkcjonalne (REQ-CAT-DEDUP-02)
1. **Deduplikacja Multi-Repo (konkurencja między repozytoriami):**
   - Jeśli ta sama nazwa skilla (`skill.name`) występuje w wielu różnych repozytoriach:
     - W katalogu głównym pozostawiamy **tylko JEDNĄ kartę skilla**.
     - Wybór zwycięzcy: skill pochodzący z repozytorium posiadającego **największą liczbę gwiazdek na GitHubie** (`repo_stars` / `allRepositories.stars`).
     - W przypadku równej liczby gwiazdek (lub obu = 0): wybieramy pierwszy napotkany wpis deterministycznie.
     - **Wyjątek dla zainstalowanych:** Jeśli skill został już zainstalowany z określonego repozytorium, priorytet ma wersja zainstalowana (aby użytkownik widział i mógł zarządzać swoim zainstalowanym skillem).
2. **Deduplikacja Intra-Repo (duplikaty w tym samym repozytorium):**
   - Jeśli ten sam skill powtarza się w obrębie tego samego repozytorium (np. bundle/plugin w różnych podkatalogach):
     - Zostaje **wyłącznie pierwszy napotkany** wpis.
3. **Filtrowanie wg Repozytorium:**
   - Gdy użytkownik kliknie w zakładkę konkretnego repozytorium (np. `antrophics_oficial`), widzi skille z tego repozytorium (z zachowaniem zasady: w obrębie tego repo zostaje pierwszy napotkany duplikat).

### 1.3. Realizacja Techniczna
- W [`frontend/js/app.js`](file:///C:/Projekty/SKILLE/frontend/js/app.js):
  - Utworzenie funkcji `resolveDeduplicatedSkills(skillsList, installedOrigins, currentRepoFilter)`.
  - Zbudowanie mapy gwiazdek per repozytorium na podstawie `allRepositories`.
  - Integracja w funkcji `filterSkills()` przed wyliczaniem statystyk kategorii i projekcją widoku.
- W [`tests/test_skill_dedup.js`](file:///C:/Projekty/SKILLE/tests/test_skill_dedup.js):
  - Aktualizacja i rozszerzenie testów jednostkowych o przypadki:
    - Wybór skilla o wyższej liczbie gwiazdek GitHub.
    - Eliminacja duplikatów z tego samego repozytorium (pierwszy wpis wygrywa).
    - Zachowanie priorytetu dla skilli już zainstalowanych.

---

## 2. Wymaganie 2: Przycisk „Użyj domyślnych ścieżek” z weryfikacją fizycznego folderu

### 2.1. Diagnoza Stanu Obecnego
- Przy wejściu w widok globalny użytkownik widział modal z instrukcją i ścieżkami tekstowymi, musiał kliknąć „Wskaż folder” i ręcznie nawigować w oknie dialogowym przeglądarki do ukrytych katalogów `~/.gemini/...` lub `~/.claude/...`.

### 2.2. Nowe Wymagania Funkcjonalne (REQ-GLOBAL-DEFAULT-01)
1. **Przycisk szybkiej autoryzacji:**
   - W modalu onboardingu (`#global-folder-onboarding-modal`) oraz w panelu statusu projektu dodajemy przycisk:
     `[⚡ Użyj domyślnej ścieżki]` (np. `~/.gemini/antigravity-cli/skills` dla Antigravity lub `~/.claude/skills` dla Claude Code).
2. **Weryfikacja istnienia folderu przez backend:**
   - Nowy endpoint: `GET /api/system/check_default_global_path?system=gemini` (lub `claude`).
   - Endpoint sprawdza na dysku serwera/komputera:
     - Czy katalog fizycznie istnieje (`os.path.exists`),
     - Rozwiązuje pełną ścieżkę absolutną,
     - Zlicza liczbę zainstalowanych w nim skilli (`skills_count`) oraz listuje ich nazwy (`skills`).
3. **Przebieg interakcji (UX Flow):**
   - **Gdy folder istnieje:**
     - System natychmiast aktywuje ten profil w trybie globalnym:
     - Plakietka statusu zmienia się na zieloną: `🌐 Globalny (Agy): ~/.gemini/... (7 skilli)`.
     - Skille zainstalowane w folderze domyślnym otrzymują zielone znaczniki w katalogu.
     - Wyświetla się powiadomienie sukcesu: `Wykryto i aktywowano domyślny folder globalny (~/.gemini/... - 7 skilli)`.
   - **Gdy folder NIE istnieje na dysku:**
     - System informuje użytkownika: `Domyślny folder nie istnieje jeszcze na dysku: <ścieżka>. Czy chcesz, aby został utworzony?`
     - Po zatwierdzeniu backend tworzy katalog (`os.makedirs`) i go rejestruje.

---

## 3. Plan Plików do Modyfikacji

1. [`backend/app.py`](file:///C:/Projekty/SKILLE/backend/app.py):
   - Dodanie endpointu `GET /api/system/check_default_global_path` z parametrem `system` (`gemini` lub `claude`).
   - Opcjonalny endpoint `POST /api/system/create_default_global_path` do tworzenia folderu, jeśli użytkownik tego zażąda.
2. [`frontend/index.html`](file:///C:/Projekty/SKILLE/frontend/index.html):
   - Dodanie przycisku `[⚡ Użyj domyślnej ścieżki]` w `#global-folder-onboarding-modal`.
3. [`frontend/js/i18n.js`](file:///C:/Projekty/SKILLE/frontend/js/i18n.js):
   - Klucze językowe PL i EN:
     - `modal.global_onboard.use_default_btn`
     - `modal.global_onboard.default_found`
     - `modal.global_onboard.default_not_found`
     - `modal.global_onboard.create_default_prompt`
4. [`frontend/js/app.js`](file:///C:/Projekty/SKILLE/frontend/js/app.js):
   - Implementacja `useDefaultGlobalPath(system)`.
   - Zaimplementowanie algorytmu deduplikacji wg gwiazdek i reguły pierwszego wystąpienia.
5. [`tests/test_skill_dedup.js`](file:///C:/Projekty/SKILLE/tests/test_skill_dedup.js):
   - Aktualizacja testów deduplikacji pod kątem gwiazdek GitHub i eliminacji duplikatów.
6. [`tests/test_installation_targets.py`](file:///C:/Projekty/SKILLE/tests/test_installation_targets.py):
   - Dodanie testów jednostkowych dla endpointu weryfikacji domyślnych ścieżek.
