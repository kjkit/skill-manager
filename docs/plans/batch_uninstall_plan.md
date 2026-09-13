# Plan wdrożenia: Masowe odinstalowywanie skilli (Batch Skill Uninstall Plan)

Ten dokument opisuje projekt, zmiany w interfejsie użytkownika oraz plan wdrożenia funkcji umożliwiającej jednoczesne zaznaczenie i usunięcie wielu skilli w widoku "Zainstalowane".

---

## 1. Cel i przepływ użytkownika (Goal & User Flow)

### A. Kontekst
Gdy użytkownik wybierze filtr statusu **"Zainstalowane"** (Installed), chcemy umożliwić mu masowe odinstalowanie wielu skilli jednocześnie. W pozostałych filtrach (np. "Wszystkie", "Niezainstalowane") funkcja ta powinna pozostać ukryta, aby zachować czysty interfejs.

### B. Przepływ użytkownika (User Flow)
1. Użytkownik klika na filtr statusu **"Zainstalowane"**.
2. Pojawia się pasek akcji masowych (Batch Actions Bar) z przyciskiem **"Zaznacz wszystkie"** oraz nieaktywnym przyciskiem **"Odinstaluj wybrane"**.
3. Na każdej karcie zainstalowanego skilla (skill-card) w lewym górnym rogu pojawia się checkbox wyboru.
4. Użytkownik zaznacza pożądane skille ręcznie lub klika **"Zaznacz wszystkie"** (co zaznacza tylko obecnie widoczne/odfiltrowane skille).
5. Przycisk **"Odinstaluj wybrane"** aktywuje się, pokazując liczbę wybranych skilli.
6. Po kliknięciu "Odinstaluj wybrane" i potwierdzeniu operacji przez standardowy dialog `confirm()`, frontend wykonuje sekwencyjne zapytania `POST /api/uninstall` do backendu dla każdego wybranego skilla dla aktywnego systemu (Gemini lub Claude).
7. Po ukończeniu wyświetla się komunikat o pomyślnym usunięciu, a lista skilli jest odświeżana.

---

## 2. Architektura UI (Batch Actions Bar UI)

```text
+-------------------------------------------------------------------------------+
| [ ] Zaznacz wszystkie    Wybrano: X                    [ Odinstaluj wybrane ] |
+-------------------------------------------------------------------------------+
| +-------------------------+ +-------------------------+ +-------------------+ |
| | [x]   Kategoria    v1.0 | | [ ]   Kategoria    v1.2 | | [ ]               | |
| |       Nazwa skilla      | |       Nazwa skilla      | |  (niezainstalowane| |
| |       (Zainstalowany)   | |       (Zainstalowany)   | |   brak checkboxa) | |
| +-------------------------+ +-------------------------+ +-------------------+ |
+-------------------------------------------------------------------------------+
```

---

## 3. Proponowane Zmiany w Kodzie

### Component: Frontend (HTML, CSS, JS)

#### [MODIFY] `frontend/index.html`
* Dodanie kontenera `#batch-actions-bar` z checkboxem "Zaznacz wszystkie" oraz przyciskiem "Odinstaluj wybrane" bezpośrednio nad siatką `#skills-container`.

#### [MODIFY] `frontend/styles.css`
* Dodanie stylów dla paska akcji masowych oraz ułożenia checkboxa na kartach skilli.

#### [MODIFY] `frontend/app.js`
* **Modyfikacja `renderSkills`:** Wstrzyknięcie elementu checkbox do szablonu karty skilla, jeśli dany skill jest zainstalowany.
* **Modyfikacja `filterSkills`:**
  * Kontrola widoczności `#batch-actions-bar` oraz checkboxów na kartach (tylko w filtrze `installed`).
  * Przesuwanie nagłówka skilla w prawo, gdy checkbox jest widoczny, aby uniknąć nakładania się tekstów.
  * Resetowanie zaznaczeń przy zmianie filtra.
* **Nowe funkcje:**
  * `updateBatchSelectionCount()` – dynamiczne przeliczanie zaznaczonych elementów i aktywacja przycisku usuwania.
  * Rejestracja listenera `change` na `#batch-select-all`.
  * Rejestracja delegowanego listenera `change` na `#skills-container` dla poszczególnych checkboxów.
  * `handleBatchUninstall()` – pętla asynchroniczna wywołująca API deinstalacji.

---

## 4. Plan Weryfikacji (Verification Plan)

### Weryfikacja Ręczna
1. Otworzymy panel Skill Manager.
2. Zainstalujemy przynajmniej 2 skille.
3. Przełączymy filtr na **"Zainstalowane"**.
4. Sprawdzimy, czy pasek akcji masowych oraz checkboxy są widoczne.
5. Zaznaczymy oba skille i klikniemy **"Odinstaluj wybrane"**.
6. Zweryfikujemy, czy po usunięciu zniknęły one z listy zainstalowanych.
7. Zmienimy filtr na **"Wszystkie"** i upewnimy się, że checkboxy oraz pasek akcji masowych zniknęły.

---

*Proszę o kliknięcie **Proceed**, aby przejść do wdrożenia kodu.*
