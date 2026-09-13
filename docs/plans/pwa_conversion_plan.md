# Plan Wdrożenia: Konwersja Aplikacji na PWA (Progressive Web App)

## Cel i Odpowiedź na Pytania Użytkownika

### 1. Czy konwersja spowoduje dużo zmian?
**Nie. Zmiany są minimalne i w 100% bezinwazyjne.**
Nie modyfikujemy istniejącej logiki biznesowej FastAPI, skanera Snyk, instalacji skilli ani struktury danych. Konwersja sprowadza się do dodania 3-4 niewielkich plików statycznych oraz kilku linii konfiguracji w HTML i FastAPI.

### 2. Co zyskujemy dzięki PWA?
- **Instalacja jako aplikacja okienkowa Windows:** Przycisk „Zainstaluj aplikację" w przeglądarce tworzy dedykowane okno bez paska adresu, z własną ikoną na pasku zadań i w menu Start.
- **Błyskawiczne ładowanie UI:** Service Worker buforuje zasoby statyczne (HTML, CSS, JS, czcionki Google), dzięki czemu interfejs otwiera się natychmiastowo.
- **Zachowanie świeżości danych (Network-First):** Zapytania do API (`/api/*`) zawsze pobierają aktualne dane z serwera FastAPI, więc statusy skilli i podatności są zawsze na żywo.
- **Dedykowany motyw paska stanu:** Kolor nagłówka okna i paska zadań dopasowany do fioletowego gradientu aplikacji (`#8b5cf6`).

---

## Architektura Rozwiązania PWA

```mermaid
flowchart TD
    Browser[Przeglądarka / Okno PWA] -->|1. Rejestracja| SW[Service Worker sw.js]
    Browser -->|2. Wczytanie| Manifest[manifest.json + Ikony]
    SW -->|Cache-First| Cache[(Lokalny Cache Statyczny: CSS, JS, HTML)]
    SW -->|Network-First| API[Lokalny Backend FastAPI http://localhost:8000]
```

---

## Proponowane Zmiany

### 1. Nowe Pliki Statyczne

#### [NEW] `frontend/manifest.json`
Deklaracja nazwy, kolorów motywu, trybu `standalone` oraz odnośników do ikon.

```json
{
  "name": "Antigravity Skills Manager",
  "short_name": "Skills Manager",
  "description": "Zarządzanie i instalacja umiejętności agentowych AI dla Gemini i Claude Code",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#06050b",
  "theme_color": "#8b5cf6",
  "orientation": "any",
  "icons": [
    {
      "src": "/static/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any maskable"
    },
    {
      "src": "/static/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any maskable"
    }
  ]
}
```

#### [NEW] `frontend/sw.js` (Service Worker)
Obsługa buforowania i przesyłania zapytań:

```javascript
const CACHE_NAME = 'skills-manager-v1';
const STATIC_ASSETS = [
  '/',
  '/static/styles.css',
  '/static/app.js',
  '/explore_dir.html',
  '/explore_file.html'
];

// Instalacja i buforowanie zasobów statycznych
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// Aktywacja i czyszczenie starych cache
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((k) => k !== CACHE_NAME && caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Strategia: Network-First dla API, Stale-While-Revalidate dla statyki
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(e.request).catch(() => caches.match(e.request))
    );
  } else {
    e.respondWith(
      caches.match(e.request).then((cachedResponse) => {
        const fetchPromise = fetch(e.request).then((networkResponse) => {
          if (networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(e.request, responseClone));
          }
          return networkResponse;
        }).catch(() => cachedResponse);
        return cachedResponse || fetchPromise;
      })
    );
  }
});
```

#### [NEW] `frontend/icon-192.png` & `frontend/icon-512.png`
Wygenerujemy fioletowe ikony skilli w formacie PNG za pomocą skryptu Python.

---

### 2. Modyfikacje w Istniejących Plikach

#### [MODIFY] `frontend/index.html`
- Dodanie tagów nagłówkowych PWA w sekcji `<head>`:
```html
<link rel="manifest" href="/manifest.json">
<meta name="theme-color" content="#8b5cf6">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="apple-touch-icon" href="/static/icon-192.png">
```
- Dodanie rejestracji Service Workera w tagu `<script>`:
```javascript
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('PWA Service Worker zarejestrowany:', reg.scope))
      .catch(err => console.error('Błąd rejestracji SW:', err));
  });
}
```

#### [MODIFY] `backend/app.py`
Dodanie dedykowanych tras serwowania `manifest.json` oraz `sw.js` z poziomu głównej domeny `/`:

```python
@app.get("/manifest.json")
def get_manifest():
    return FileResponse("frontend/manifest.json", media_type="application/manifest+json")

@app.get("/sw.js")
def get_service_worker():
    return FileResponse("frontend/sw.js", media_type="application/javascript")
```

---

## Plan Weryfikacji

### Automatyczna / Skryptowa
1. Kompilacja plików Python (`python -m py_compile backend/app.py`).
2. Sprawdzenie składni JavaScript (`node --check frontend/sw.js`).
3. Wygenerowanie i weryfikacja istnienia plików ikon `icon-192.png` oraz `icon-512.png`.

### Manualna (Przeglądarka)
1. Otwarcie strony `http://localhost:8000`.
2. Otwarcie DevTools -> zakładka **Application / Aplikacja**:
   - **Manifest**: Sprawdzenie czy ikony, nazwa i `start_url` są zielone.
   - **Service Workers**: Sprawdzenie czy status to `Activated and is running`.
3. Kliknięcie ikony instalacji w pasku adresu Chrome/Edge („Zainstaluj Antigravity Skills Manager").
4. Uruchomienie aplikacji z pulpitu/menu Start w osobnym oknie.
