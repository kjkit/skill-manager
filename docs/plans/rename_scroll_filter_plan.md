# Plan wdrożenia: Limit scrolla repozytoriów, zmiana przyjaznej nazwy oraz nowy filtr statusu (Rename, Scroll & Filter Plan)

Ten plan opisuje wdrożenie trzech usprawnień w panelu Skill Manager:
1. Ograniczenie wysokości listy repozytoriów do wysokości 5 wierszy (powyżej 5 włącza się scroll).
2. Dodanie możliwości edycji i zmiany przyjaznej nazwy repozytorium wraz ze spójną aktualizacją plików metadata.
3. Wdrożenie nowego przycisku filtrowania: **„Skille bez podatności”**.

---

## 1. Założenia i Architektura (Architecture)

### A. Zmiana nazwy przyjaznej repozytorium (Rename friendly name)
Podczas zmiany nazwy:
1. Backend zaktualizuje plik `repositories.json` (zmieniając klucz `name`).
2. Aby zachować spójność, backend zaktualizuje również powiązania w:
   - `installed_metadata.json` (klucz `repo_name` pod zaktualizowanymi skillami).
   - `versions_cache.json` (klucze cache o strukturze `stara-nazwa:sciezka` na `nowa-nazwa:sciezka`).
3. Frontend zaoferuje użytkownikowi ikonę ołówka ✏️ obok nazwy repozytorium, która wywoła customowy prompt wejściowy stylizowany na motyw strony.

### B. Ograniczenie scrolla
W pliku `frontend/styles.css` zmienimy parametr `max-height` klasy `.repo-list-container` z `480px` na `295px`. Zapewni to wyświetlenie 5 repozytoriów bez scrolla, a pasek przewijania pojawi się od 6. pozycji.

### C. Nowy filtr statusu: „Skille bez podatności”
Dodamy filtr statusu o identyfikatorze `clean`. Będzie on dopasowywał skille, których pole `security_status` na backendzie oraz atrybut `data-security` na frontendzie przyjmują wartość `"clean"`.

---

## 2. Proponowane Zmiany w Kodzie (Proposed Changes)

### Component: Backend (Python)

#### [MODIFY] `backend/repositories.py`
* Implementacja funkcji `rename_repository(old_name, new_name)` realizującej transakcyjną zmianę nazwy i aktualizację powiązań w plikach metadata oraz cache.

#### [MODIFY] `backend/app.py`
* Rejestracja nowego endpointu POST `/api/repositories/rename?old_name=...&new_name=...` obsługującego proces zmiany nazwy.

### Component: Frontend (HTML, CSS, JS)

#### [MODIFY] `frontend/styles.css`
* Zmniejszenie `max-height` w `.repo-list-container` do `295px`.

#### [MODIFY] `frontend/index.html`
* Dodanie przycisku statusu `<button class="status-btn" data-status="clean">` ("Skille bez podatności") w sekcji `#status-tabs-container`.

#### [MODIFY] `frontend/app.js`
* Implementacja metody `showCustomPrompt(title, message, defaultValue)` za pomocą transformacji istniejącego modala komunikatów.
* Dodanie obsługi edycji nazwy przyjaznej w `loadRepositories()` poprzez ikonę ołówka i wywołanie endpointu zmiany nazwy.
* Implementacja nowej logiki filtrowania `clean` w `filterSkills()`.

---

## 3. Plan Weryfikacji (Verification Plan)

### Weryfikacja Ręczna
1. Otworzymy modal repozytoriów i sprawdzimy, czy wysokość listy mieści 5 pozycji, a przy dodaniu 6. pojawia się scroll.
2. Klikniemy ikonę ołówka ✏️ przy repozytorium i zmienimy jego nazwę. Sprawdzimy, czy nazwa zaktualizowała się na liście i czy pliki w katalogu roboczym zachowały spójność.
3. Wybierzemy filtr **„Skille bez podatności”** i upewnimy się, że wyświetlają się tylko zielone skille.

---

*Proszę o kliknięcie **Proceed**, aby zatwierdzić plan.*
