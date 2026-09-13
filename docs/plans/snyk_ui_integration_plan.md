# Plan wdrożenia: Integracja Snyk z UI, lokalny skaner podatności oraz customowe dialogi (Snyk UI & Custom Dialogs Plan)

Ten dokument opisuje rozszerzenie panelu Skill Manager o wizualne wskaźniki bezpieczeństwa Snyk, lokalny statyczny analizator kodu skilli, nowy filtr statusu, zabezpieczenie przed usuwaniem obcych plików oraz w pełni spersonalizowany motyw komunikatów dialogowych (zamiast systemowych alertów).

---

## 1. Założenia i Architektura (Core Architecture)

### A. Lokalny Skaner Podatności (Static Analysis & Snyk Merge)
Aby aplikacja mogła wykrywać zagrożenia w plikach `SKILL.md` (nawet przy braku zmiennej `SNYK_TOKEN`), wdrożymy lokalny statyczny analizator kodu w Pythonie. Analizator ten będzie szukał:
1. **SEC-W001:** Niebezpiecznych komend systemowych (np. `rm -rf` bez flag Windows).
2. **SEC-W002:** Nadmiernych uprawnień (`chmod 777` lub `chmod +x`).
3. **SEC-W003:** Wykonywania niezweryfikowanego kodu z internetu (`curl | sh`, `bash`).
4. **SEC-W004:** Zaszytych sekretów / kluczy API (np. `API_KEY = "12345..."`).

Wyniki skanowania lokalnego oraz skanowania Snyk zostaną scalone i zapisane w pliku `snyk_scan.json` w każdym repozytorium.
Podczas wywołania `/api/skills` backend załaduje ten plik i wstrzyknie statusy bezpieczeństwa do obiektów skilli.

### B. Nowe elementy UI
1. **W oknie repozytoriów:** Wskaźnik statusu skanowania w czasie rzeczywistym:
   * `Skanowanie w tle (Snyk)... ⚡` (dla statusu `"scanning"`)
   * `Bezpieczne` (dla `"clean"`)
   * `Podatności: X` (dla `"vulnerable"`)
2. **Na liście skilli:** Etykieta statusu bezpieczeństwa:
   * **Zielona:** `Przeskanowane - brak podatności`
   * **Czerwona/Pomarańczowa (klikalna):** `Przeskanowano - wykryto podatność (szczegóły)`
3. **Modal podatności:** Kliknięcie w czerwoną etykietę otworzy customowe okienko z listą podatności, ich lokalizacją (plik, linia) oraz opisem w języku polskim.
4. **Filtr statusu:** Dodanie przycisku `Uwaga: podatność!` w sekcji statusów.

### C. Bezpieczeństwo Deinstalacji
W module `backend/skills.py` funkcja `uninstall_skill` sprawdzi, czy nazwa skilla znajduje się na liście skilli dostarczanych przez zarejestrowane repozytoria (`load_skills()`). Jeśli nie, folder w `~/.gemini/antigravity-cli/skills/<nazwa>` zostanie nienaruszony (ochrona wbudowanych/manualnych skilli).

### D. Customowe Okna Dialogowe (Dialog Modal Theme)
Wprowadzimy w pełni spersonalizowany modal HTML/CSS w `index.html` stylizowany na motyw *dark glassmorphism*. Metody `confirm` oraz `alert` w JS zostaną zastąpione asynchronicznymi funkcjami `showCustomConfirm` oraz `showCustomAlert`.

---

## 2. Diagram Sekwencji Skanowania w Tle

```mermaid
sequenceDiagram
    participant User as Użytkownik
    participant FE as Frontend (JS)
    participant BE as Backend (API)
    participant TH as Background Thread
    participant Snyk as Snyk Agent CLI
    participant FS as System Plików (snyk_scan.json)

    User->>FE: Dodaj / Aktualizuj repozytorium
    FE->>BE: POST /api/repositories/add
    Note over BE: Zapis statusu: "scanning" do snyk_scan.json
    BE-->>FE: Sukces (Zwraca od razu)
    Note over BE: Uruchomienie wątku w tle
    FE->>User: Wyświetla status: Skanowanie w tle...
    
    rect rgb(240, 245, 255)
        Note over TH, FS: Wątek w tle:
        TH->>Snyk: Uruchomienie snyk-agent-scan
        Snyk-->>TH: Wyniki JSON
        TH->>TH: Uruchomienie lokalnego analizatora SKILL.md
        TH->>FS: Zapisz scalone wyniki do snyk_scan.json
    end
    
    FE->>BE: GET /api/repositories (odpytywanie o status)
    BE-->>FE: Zwraca status: "vulnerable" lub "clean"
    FE->>User: Wyświetla ostateczny status repozytorium i skilli
```

---

## 3. Proponowane Zmiany w Kodzie

### Component: Backend (Python)

#### [MODIFY] `backend/repositories.py`
* Implementacja funkcji `check_skill_vulnerabilities(skill_dir)` wykonującej statyczny audyt.
* Aktualizacja `run_snyk_scan(repo_path)` w taki sposób, aby:
  1. Wywoływała `snyk-agent-scan` i zbierała wyniki (jeśli token jest skonfigurowany).
  2. Iterowała po folderach skilli w repozytorium i wywoływała `check_skill_vulnerabilities`.
  3. Scalała rezultaty i zapisywała plik `snyk_scan.json`.
* Dodanie `write_initial_scan_status(repo_path, status)`.
* Zmiana wywołań `run_snyk_scan` w `add_repository()` i `update_repository()` na asynchroniczne uruchamianie w osobnym wątku `threading.Thread`.

#### [MODIFY] `backend/skills.py`
* Zaktualizowanie `load_skills()`: wczytywanie pliku `snyk_scan.json` z każdego repozytorium i wstrzykiwanie informacji o podatnościach (`security_status`, `vulnerabilities`) do każdego skilla.
* Zabezpieczenie deinstalacji w `uninstall_skill()` poprzez weryfikację nazwy skilla w zbiorze znanych nazw skilli z repozytoriów.

#### [MODIFY] `backend/app.py`
* Zaktualizowanie endpointu `/api/repositories` tak, aby wstrzykiwał `snyk_status`, `snyk_scan_time` oraz `snyk_vulnerabilities` do odpowiedzi.

### Component: Frontend (HTML, CSS, JS)

#### [MODIFY] `frontend/index.html`
* Dodanie przycisku statusu `<button class="status-btn" data-status="vulnerable">` ("Uwaga: podatność!").
* Dodanie modala dialogowego `#custom-dialog-modal` dla alertów/potwierdzeń.
* Dodanie modala szczegółów podatności `#vulnerability-modal`.

#### [MODIFY] `frontend/styles.css`
* Dodanie stylów dla customowych modalów oraz plakietek statusu podatności (zielona / czerwona).

#### [MODIFY] `frontend/app.js`
* Implementacja `showCustomAlert(title, message, type)` oraz `showCustomConfirm(title, message)`.
* Podmiana natywnych funkcji `confirm` i `alert` na nowo wdrożone dialogi.
* Modyfikacja `renderSkills()`: wyświetlanie plakietki statusu bezpieczeństwa pod opisem skilla.
* Modyfikacja `filterSkills()`: obsługa statusu `vulnerable` dla nowego przycisku filtrowania.
* Aktualizacja wyświetlania repozytoriów w `loadRepositories()` o status skanowania Snyk w czasie rzeczywistym.

---

## 4. Plan Weryfikacji (Verification Plan)

### Weryfikacja Ręczna
1. Dodamy testowy skill z niebezpiecznym zapisem w `SKILL.md` (np. komendą `rm -rf /` lub zaszytym sekretem).
2. Sprawdzimy, czy po dodaniu/aktualizacji repozytorium status skanowania w oknie repozytoriów zmieni się na `"scanning"`, a po chwili na `"vulnerable"`.
3. Zweryfikujemy, czy dany skill ma czerwoną plakietkę podatności i czy kliknięcie na nią otwiera modal z opisem luki po polsku.
4. Klikniemy filtr **"Uwaga: podatność!"** i sprawdzimy, czy na liście zostaną tylko skille z lukami.
5. Spróbujemy odinstalować testowy skill i sprawdzimy customowy dialog potwierdzenia.

---

*Proszę o kliknięcie **Proceed**, aby zatwierdzić ten plan i rozpocząć implementację.*
