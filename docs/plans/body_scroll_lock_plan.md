# Plan wdrożenia: Blokada przewijania tła pod oknami modalnymi (Body Scroll Lock Plan)

Ten plan opisuje wdrożenie automatycznej blokady przewijania strony głównej (`body`), gdy na ekranie wyświetlone jest jakiekolwiek okno modalne (zarządzanie repozytoriami, szczegóły podatności lub customowe komunikaty alert/confirm). Zapobiega to zjawisku "scroll chaining" (jednoczesnemu przewijaniu tła podczas scrollowania listy).

---

## 1. Cel i zakres zmian (Goal & Scope)

Zapewnimy, że otwarcie dowolnego okna modalnego automatycznie zablokuje przewijanie głównej zawartości strony, a zamknięcie przywróci standardowe działanie. Zrealizujemy to poprzez:
1. Klasę `.modal-open` w pliku CSS, która nadaje `overflow: hidden` na element `body`.
2. Dynamiczną funkcję pomocniczą `updateBodyScrollLock()` w pliku JavaScript, wywoływaną przy każdej zmianie stanu aktywności modalów.

---

## 2. Proponowane Zmiany (Proposed Changes)

### Component: Frontend (CSS)

#### [MODIFY] `frontend/styles.css`
* Dodanie klasy `.modal-open` blokującej overflow:
  ```css
  body.modal-open {
      overflow: hidden;
  }
  ```

### Component: Frontend (JS)

#### [MODIFY] `frontend/app.js`
* Implementacja funkcji `updateBodyScrollLock()` zliczającej aktywne modale na ekranie.
* Wywołanie `updateBodyScrollLock()` w:
  - `toggleRepoModal()`
  - `showVulnerabilityDetails()`
  - `closeVulnerabilityModal()`
  - `showCustomAlert()` (zarówno przy otwarciu, jak i usunięciu klasy `active`)
  - `showCustomConfirm()` (przy otwarciu i usunięciu klasy `active`)
  - `showCustomPrompt()` (przy otwarciu i usunięciu klasy `active`)

---

## 3. Plan Weryfikacji (Verification Plan)

### Weryfikacja Ręczna
1. Otworzymy modal repozytoriów z 6 lub więcej pozycjami.
2. Spróbujemy przewijać listę repozytoriów do dołu. Upewnimy się, że strona główna pod spodem nie porusza się (jest zablokowana).
3. Zamkniemy modal i sprawdzimy, czy strona główna znowu daje się przewijać.
4. Powtórzymy test dla modalu szczegółów podatności oraz komunikatów potwierdzenia.

---

*Proszę o kliknięcie **Proceed**, aby zatwierdzić plan.*
