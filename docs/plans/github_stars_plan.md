# Plan Implementacji: Wyświetlanie Liczby Gwiazdek z GitHub dla Skilli i Repozytoriów

## Cel
Wzbogacenie interfejsu aplikacji o informację o popularności repozytoriów (liczbie gwiazdek ⭐ na GitHubie) na kafelkach poszczególnych skilli oraz w oknie zarządzania repozytoriami, z zachowaniem wydajnego mechanizmu cache'owania (ochrona przed limitami GitHub API) i asynchronicznego pobierania w tle.

---

## Wykorzystywane Skille Antigravity (Skills Matrix)

Podczas realizacji tej funkcjonalności zostaną aktywowane i wykorzystane następujące dedykowane skille:

1. **`frontend-design`** (UI/UX Engineering & Styling):
   - Projektowanie autorskich, estetycznych plakietek gwiazdek (`.skill-stars-badge`, `.repo-stars-badge`) ze złotą paletą barw (`#fbbf24` / `#f59e0b`), subtelnym efektem świetlnym (glow) i dopasowaniem typograficznym do ciemnego motywu aplikacji.
   - Integracja wskaźnika popularności w stopce kafelków obok identyfikatora repozytorium oraz w oknie modalnym repozytoriów.

2. **`impeccable`** (Design Polish, Micro-interactions & A11y):
   - Dopracowanie mikro-interakcji: płynne animacje przy najechaniu (hover scale), czytelne tooltipy informacyjne (`title="Liczba gwiazdek na GitHubie: 2,450"`), formatowanie liczb (np. `1.2k`, `34.5k`, `120`).
   - Weryfikacja kontrastu i hierarchii wizualnej, aby plakietka gwiazdek harmonizowała z istniejącymi wskaźnikami `AGY` i `CLAUDE`.

3. **`007`** (Security & Resilient Network Architecture):
   - Zabezpieczenie wywołań sieciowych do GitHub API: obsługa limitów zapytań (Rate Limiting HTTP 403), bezpieczne nagłówki `User-Agent`, restrykcyjne timeouty połączeń (10s).
   - Walidacja i sanityzacja danych wejściowych z API przed zapisem do cache oraz wstrzyknięciem do szablonu HTML/DOM.

---

## Wymagany Przegląd Użytkownika

> [!IMPORTANT]
> **Limit zapytań GitHub API (Rate Limiting)**:
> Niezautoryzowane zapytania do GitHub API mają limit 60 żądań na godzinę per adres IP. 
> W projekcie zastosujemy plik pamięci podręcznej `data/stars_cache.json` z czasem ważności (TTL) wynoszącym 12 godzin oraz pobieraniem asynchronicznym w osobnym wątku (nie blokując ładowania interfejsu).

---

## Proponowane Zmiany

### 1. Backend (`backend/config.py`, `backend/repositories.py`, `backend/skills.py`, `backend/app.py`)

#### [MODIFY] `backend/config.py`
- Dodanie ścieżki do pliku pamięci podręcznej gwiazdek:
  ```python
  STARS_CACHE_PATH = str(Path(DATA_DIR) / "stars_cache.json")
  ```

#### [MODIFY] `backend/repositories.py`
- Dodanie funkcji `get_github_repo_stars(owner: str, repo: str) -> int | None` do pobierania `stargazers_count` przez GitHub API (`https://api.github.com/repos/{owner}/{repo}`).
- Dodanie mechanizmu cache'owania `get_cached_stars()` oraz `update_stars_cache()` z TTL 12h.
- Dodanie funkcji pobierania w tle `fetch_all_repositories_stars()` uruchamianej asynchronicznie (w osobnym wątku `threading.Thread`) podczas startu aplikacji lub dodania/aktualizacji repozytorium.
- Wzbogacenie zwracanych obiektów w `get_repositories()` o pole `stars: int`.

#### [MODIFY] `backend/skills.py`
- W funkcji `load_skills()` powiązanie każdego skilla z liczbą gwiazdek repozytorium źródłowego:
  ```python
  s["repo_stars"] = repo_stars_map.get(s.get("repo_name"), 0)
  ```

#### [MODIFY] `backend/app.py`
- Rejestracja nowego endpointu `/api/repositories/refresh_stars` (POST) umożliwiającego wymuszenie odświeżenia liczby gwiazdek.
- Uruchomienie `fetch_all_repositories_stars()` w tle podczas startu aplikacji.

---

### 2. Frontend (`frontend/app.js`, `frontend/styles.css`, `frontend/index.html`)

#### [MODIFY] `frontend/app.js`
- Dodanie funkcji formatującej liczby gwiazdek:
  ```javascript
  function formatStars(count) {
      if (!count && count !== 0) return '0';
      if (count >= 1000000) return (count / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
      if (count >= 1000) return (count / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
      return count.toString();
  }
  ```
- **Karty Skilli (`.skill-card`)**: Dodanie plakietki z gwiazdkami ⭐ w nagłówku lub stopce karty:
  ```html
  <span class="skill-stars-badge" title="Liczba gwiazdek repozytorium na GitHubie: ${s.repo_stars || 0}">
      ⭐ ${formatStars(s.repo_stars)}
  </span>
  ```
- **Modal Zarządzania Repozytoriami (`#repo-modal`)**: Wyświetlanie badge'a gwiazdek przy każdym repozytorium w liście:
  ```html
  <span class="repo-stars-badge">⭐ ${formatStars(r.stars)}</span>
  ```

#### [MODIFY] `frontend/styles.css`
- Dodanie dedykowanych styli CSS dla plakietek gwiazdek (`.skill-stars-badge`, `.repo-stars-badge`):
  - Złoty akcent kolorystyczny (`#fbbf24` / `#f59e0b`).
  - Efekt subtelnego podświetlenia (`glow`).
  - Spójność z istniejącym ciemnym motywem UI.

---

## Plan Weryfikacji

### Testy Automatyczne
1. Uruchomienie testu jednostkowego w Pythonie sprawdzającego pobieranie i parsowanie gwiazdek z GitHub API dla domyślnych repozytoriów.
2. Weryfikacja zapisu i odczytu z pamięci podręcznej `data/stars_cache.json`.
3. Kompilacja plików backendu i walidacja składni JavaScript (`node --check frontend/app.js`).

### Weryfikacja Manualna
1. Otwarcie aplikacji i sprawdzenie, czy na kafelkach skilli wyświetla się plakietka `⭐ X.Xk`.
2. Otwarcie okna zarządzania repozytoriami i weryfikacja wyświetlania liczby gwiazdek przy każdym repozytorium.
3. Sprawdzenie zachowania przy braku połączenia z internetem (wyświetlanie wartości z cache lub fallback `0`).
