# Plan Przeprojektowania Interfejsu UI/UX: Nowoczesny i Czytelny Katalog Skilli

## Wstęp i Ocena DFII

Obecny interfejs aplikacji zawiera pełną funkcjonalność, jednak posiada ograniczenia w obszarze czytelności i kompozycji:
- **Pionowe zagęszczenie kontrolek**: 4 osobne paski filtrów zajmują blisko 50% wysokości ekranu przed zobaczeniem pierwszej karty skilla.
- **Powtórzone nagłówki**: Nazwa aplikacji pojawia się dwukrotnie w nagłówku i badge.
- **Ciasny układ przycisków na kartach**: Przyciski akcji (`Eksploruj`, `Edytuj`, `Odinstaluj`, `Aktualizuj`) mieszczą się w ciasnej siatce `1fr 1fr 1fr 1fr`, co utrudnia ich klikanie i czytelność.

**Ocena DFII (Design Feasibility & Impact Index):**
- Wpływ wizualny (Impact): **4.5 / 5**
- Dopasowanie do kontekstu (Context Fit): **5 / 5**
- Feasibility (Wykonalność): **5 / 5**
- Wydajność (Performance Safety): **5 / 5**
- **Wskaźnik DFII:** **+18.5 (Doskonały)**.

---

## Szczegółowe Założenia Zmian UI/UX

### 1. Uproszczenie i Scalenie Nagłówka Aplikacji (`Header & Navigation`)
- Połączenie logo oraz przełącznika systemów (`Antigravity` / `Claude AI`) w jeden spójny górny pasek nawigacyjny:
  ```html
  <div class="top-nav-bar">
      <div class="brand-title">
          <span class="brand-icon">⚡</span>
          <h1>Repozytorium Umiejętności Agenta</h1>
          <span class="count-pill" id="total-skills-badge">2,137</span>
      </div>
      <div class="nav-actions">
          <div class="system-switch">...</div>
          <button class="repo-manager-btn" onclick="toggleRepoModal()">📁 Repozytoria</button>
      </div>
  </div>
  ```

---

### 2. Kompaktowy Pasek Wyboru Projektu (`Context Bar`)
- Przeprojektowanie paska wyboru projektu na elegancki **Context Bar** ze scalonym podglądem aktywnego trybu pracy (`🌐 Globalny` lub `📁 Projekt Lokalny`):
  - Wyraźne pole tekstowe ze wskaźnikiem fokusu oraz natywnym przyciskiem `📂 Wybierz folder`.

---

### 3. Kompaktowy Pasek Wyszukiwania i Filtrów (`Unified Control Panel`)
- **Redukcja wysokości kontrolek o 60%**:
  - **Główny wiersz**: Wyszukiwarka + natychmiastowe statusy (`Wszystkie`, `Zainstalowane`, `W projekcie`, `Globalnie`, `Podatności`).
  - **Drugi wiersz (Kategorie i Repozytoria)**: Czytelny, przewijany horyzontalnie pasek z kafelkami kategorii (chips/pills) z licznikami skilli.

---

### 4. Nowoczesne Karty Skilli (`Skill Cards Redesign`)
- **Estetyka Dark Luxury Tech / Glassmorphism**:
  - Tło kart z delikatnym efektem głębi i przezroczystości (`backdrop-filter: blur(12px)`).
  - Obramowanie reagujące na najechanie kursorem z niebiesko-fioletowym rozbłyskiem (`box-shadow: 0 8px 24px rgba(139, 92, 246, 0.15)`).
- **Czytelne Plakietki Zasięgu (Scope Badges)**:
  - **`🌐 Globalna`** (plakietka w odcieniach purpury).
  - **`📁 Projekt`** (plakietka w odcieniach szmaragdowo-błękitnych).
- **Przejrzyste Przyciski Akcji**:
  - Przebudowanie sekcji przycisków na czytelny układ z ikonami i dopasowaną typografią, zapewniający odpowiednią przestrzeń dla każdego przycisku.

---

### 5. Polerowanie Modali i Mikro-Animacji (`CSS System Polish`)
- Dodanie płynnych przejść tonalnych w `frontend/styles.css` (zmienne CSS, spójna typografia `Outfit` + `Plus Jakarta Sans`).
- Udoskonalenie widoków modali (Edytor Skilla, Snyk Vulnerabilities, Repozytoria).

---

## Proponowane Zmiany w Plikach

1. **`frontend/styles.css`**: Przebudowa zmiennych design systemu, styli dla `.top-nav-bar`, `.project-selector-container`, `.skill-card`, `.status-tabs`, oraz mikro-animacji hover.
2. **`frontend/index.html`**: Uporządkowanie struktury HTML według nowych sekcji.
3. **`frontend/app.js`**: Zaktualizowanie generowania HTML w `renderSkills()`, `updateStatusFilterCounts()` oraz filtry kategorii.

---

## Plan Weryfikacji

1. **Weryfikacja Wizualna**: Sprawdzenie czytelnosci układu po F5, eliminacja przewijania pionowego filtrów.
2. **Responsywność i Przechodzenie Przełączników**: Przetestowanie działania przycisków akcji na kartach oraz filtrów kategorii.
3. **Kompilacja EXE**: Brak ponownej kompilacji `.exe` (tylko na życzenie).
