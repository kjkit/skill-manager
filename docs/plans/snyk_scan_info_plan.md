# Plan wdrożenia: Informacja o przeskanowaniu w oknie repozytoriów (Snyk Scan Info Plan)

Ten plan opisuje szczegółowe wyświetlenie potwierdzenia wykonania skanowania Snyk wraz ze znacznikiem czasu bezpośrednio przy każdym zarejestrowanym repozytorium w panelu zarządzania repozytoriami.

---

## 1. Cel i zakres zmian (Goal & Scope)

Chcemy dodać przejrzystą informację potwierdzającą przeskanowanie repozytorium przez Snyk Agent Scan oraz lokalny skaner statyczny. Informacja ta będzie prezentować status (np. *Bezpieczne* lub *Znaleziono podatności*) wraz z datą i godziną ostatniego audytu.

### Wygląd statusów w UI (Modal zarządzania repozytoriami):
1. **Skanowanie w toku:** `⏳ Skanowanie Snyk...`
2. **Brak podatności:** `✅ Przeskanowano: Bezpieczne (2026-07-17 01:30:15)`
3. **Wykryte luki:** `⚠️ Przeskanowano: Podatności (3) (2026-07-17 01:31:02)`
4. **Brak logu:** `Status: Nieznany`

---

## 2. Proponowane Zmiany (Proposed Changes)

### Component: Frontend (JS)

#### [MODIFY] `frontend/app.js`
Modyfikacja metody `loadRepositories()` odpowiedzialnej za generowanie elementów listy modalnej repozytoriów. Do statusów bezpieczeństwa `vulnerable` i `clean` dodana zostanie wbudowana informacja o dacie ostatniego skanowania pobierana ze zmiennej `r.snyk_scan_time`.

---

## 3. Plan Weryfikacji (Verification Plan)

### Weryfikacja Ręczna
1. Otworzymy modal repozytoriów.
2. Zweryfikujemy, czy domyślne repozytorium ma etykietę `Przeskanowano: Bezpieczne` wraz z datą.
3. Wykonamy aktualizację repozytorium (klikając przycisk "Aktualizuj") i zaobserwujemy zmianę statusu na `Skanowanie Snyk...`, a po zakończeniu – powrót do statusu z nowym znacznikiem czasu.

---

*Proszę o kliknięcie **Proceed**, aby zatwierdzić plan.*
