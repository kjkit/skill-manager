# Plan wdrożenia: Skanowanie bezpieczeństwa Snyk oraz automatyczne wykrywanie skilli (Snyk Scan & Skill Discovery Plan)

Ten dokument opisuje projekt, architekturę oraz plan wdrożenia automatycznego skanowania bezpieczeństwa repozytoriów za pomocą **Snyk Agent Scan** (`snyk-agent-scan`) oraz elastycznego przeszukiwania katalogów pod kątem plików `SKILL.md` (case-insensitive) w przypadku braku standardowej struktury folderów na głównej gałęzi repozytorium.

---

## 1. Cel i scenariusze biznesowe (Goal & Scenarious)

### A. Skanowanie Bezpieczeństwa za pomocą Snyk
* **Metoda:** Uruchomienie narzędzia `uvx snyk-agent-scan@latest --skills` na ścieżce repozytorium.
* **Integracja:** Skanowanie będzie wywoływane automatycznie po pomyślnym sklonowaniu nowego repozytorium oraz po każdym wykonaniu aktualizacji (`git pull`).
* **Zapis logów:** Rezultat skanowania (stdout/stderr/status) zostanie zapisany do pliku `snyk_scan.log` wewnątrz katalogu danego repozytorium (np. `repositories/<nazwa-repo>/snyk_scan.log`).

### B. Dynamiczne przeszukiwanie i wykrywanie skilli
* **Problem:** Niektóre repozytoria nie posiadają folderu `skills/` na poziomie głównym (ani pliku `skills_index.json`).
* **Rozwiązanie:** W przypadku braku folderu `skills/` w katalogu głównym repozytorium, algorytm przeszuka rekurencyjnie całe repozytorium w poszukiwaniu dowolnych plików `SKILL.md` (lub `skill.md` – wielkość liter nie ma znaczenia). Foldery zawierające te pliki zostaną automatycznie zarejestrowane jako osobne umiejętności możliwe do zainstalowania.

---

## 2. Architektura Przepływu (Snyk & Search Flow)

```mermaid
graph TD
    A[Dodanie / Aktualizacja Repozytorium] --> B[Wykonanie operacji Git clone/pull]
    B --> C[Uruchomienie w tle: uvx snyk-agent-scan@latest --skills]
    C --> D[Zapis wyniku skanowania do snyk_scan.log]
    D --> E[Skanowanie skilli w repozytorium]
    E --> F{Czy istnieje folder 'skills/'?}
    F -- Tak --> G[Użyj skills_index.json (jeśli istnieje)]
    F -- Nie --> H[Rekurencyjne przeszukanie i dodanie folderów z skill.md / SKILL.md]
```

---

## 3. Proponowane Zmiany w Kodzie

### Component: Backend (Python)

#### [MODIFY] `backend/repositories.py`
* Import `datetime`.
* Dodanie pomocniczej funkcji `run_snyk_scan(repo_path)`, która uruchamia subproces `uvx snyk-agent-scan@latest --skills <repo_path>` i zapisuje logi do `snyk_scan.log`.
* Wywołanie `run_snyk_scan()` na końcu funkcji `add_repository()` oraz `update_repository()`.

#### [MODIFY] `backend/skills.py`
* Zaktualizowanie funkcji `scan_repo_skills(repo_path, repo_name)` tak, aby:
  1. Sprawdzała, czy folder `skills` istnieje w katalogu głównym repozytorium.
  2. Jeśli folder nie istnieje, omijała `skills_index.json` i przechodziła od razu do rekurencyjnego przeszukiwania.
  3. Dokonywała wyszukiwania plików `SKILL.md` w sposób **nieczuły na wielkość liter** (sprawdzenie `f.lower() == "skill.md"`).

---

## 4. Plan Weryfikacji (Verification Plan)

### Weryfikacja Ręczna
1. Dodamy testowe repozytorium nieposiadające folderu `skills/` w katalogu głównym (np. prosty testowy folder ze skillem).
2. Sprawdzimy, czy asystent prawidłowo przeskanował i wykrył plik `skill.md` (pisany małymi literami) w podfolderach.
3. Zweryfikujemy, czy plik `snyk_scan.log` został wygenerowany w folderze repozytorium i czy zawiera raport podatności/błędów (np. brak zmiennej `SNYK_TOKEN`).

---

*Proszę o kliknięcie **Proceed**, aby zatwierdzić ten plan i przejść do wdrożenia.*
