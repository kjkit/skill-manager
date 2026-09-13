# Plan Naprawy: Automatyczne Odświeżanie Statusu Skanowania i Liczników Podatności

## Problem i Analiza Przyczyny

Użytkownik zgłosił dwa problemy występujące po aktualizacji repozytorium i przeskanowaniu podatności:
1. **Status w oknie Repozytorium nie zmienia się automatycznie**: Po kliknięciu "Aktualizuj" w oknie repozytoriów status ustawiał się na `🔄 Skanowanie Snyk...`, ale po zakończeniu skanowania w tle przez backend nie ulegał automatycznemu odświeżeniu na `✅ Bezpieczne` lub `⚠️ Podatności`.
2. **Liczba podatności na filtrach nie aktualizowała się**: Przyciski filtrów statusowych (np. `Uwaga: podatność!`, `Skille bez podatności`, `Do aktualizacji`) nie posiadały dynamicznych liczników ani nie odświeżały się automatycznie po zakończeniu skanowania Snyk w tle.

### Przyczyna techniczna:
* Skanowanie Snyk (`run_snyk_scan`) jest uruchamiane asynchronicznie w osobnym wątku demonicznym na backendzie (`threading.Thread`).
* Frontend po zgłoszeniu aktualizacji wykonywał tylko jednorazowe pobranie `/api/repositories` i `/api/skills` w momencie, gdy skanowanie Snyk w tle jeszcze trwało (`status = scanning`).
* W frontendzie brakowało mechanizmu odpytywania okresowego (smart polling) w czasie trwania skanowania, oraz dynamicznego zliczania i odświeżania stanów filtrów.

---

## Proponowane Rozwiązanie i Zmiany w Kodzie

### 1. Dynamiczne Liczniki na Przyciskach Filtrów Statusowych

#### [MODIFY] `frontend/app.js`
Dodanie funkcji `updateStatusFilterCounts()`, która zlicza aktualne stany skilli i aktualizuje etykiety na przyciskach filtrów w `#status-tabs-container`:

- `Wszystkie (${totalCount})`
- `Zainstalowane (${installedCount})`
- `Niezainstalowane (${notInstalledCount})`
- `Do aktualizacji (${toUpdateCount})`
- `Uwaga: podatność! (${vulnerableCount})`
- `Skille bez podatności (${cleanCount})`

Etykiety te będą aktualizowane automatycznie przy każdej zmianie stanu skilli.

---

### 2. Inteligentny Mechanizm Pollingu (`startScanPolling()`)

#### [MODIFY] `frontend/app.js`
Wprowadzenie lekkiego mechanizmu odpytywania w tle (`startScanPolling()`), który uaktywnia się tylko w trakcie skanowania:

```javascript
let scanPollInterval = null;

function startScanPolling() {
    if (scanPollInterval) return;
    
    scanPollInterval = setInterval(async () => {
        try {
            const res = await fetch('/api/repositories');
            if (!res.ok) return;
            const repos = await res.json();
            
            const isScanning = repos.some(r => r.snyk_status === 'scanning');
            
            // Odśwież listę w oknie modala repozytoriów
            renderRepositoriesList(repos);
            
            // Gdy wszystkie skanowania zakończą się:
            if (!isScanning) {
                clearInterval(scanPollInterval);
                scanPollInterval = null;
                
                // Pobierz zaktualizowane skille wraz z nowymi wynikami Snyk
                const skillsRes = await fetch('/api/skills');
                if (skillsRes.ok) {
                    skills = await skillsRes.json();
                    renderSkills();
                    updateStatusFilterCounts();
                    filterSkills();
                }
            }
        } catch (e) {
            console.error("Błąd podczas odpytywania statusu skanowania:", e);
        }
    }, 2000);
}
```

* Mechanizm uruchamia się natychmiast przy kliknięciu **"Aktualizuj"**, **"Aktualizuj wszystkie"** lub **"Klonuj i Dodaj"**.
* Gdy skanowanie dobiegnie końca, status w oknie repozytoriów automatycznie zmienia się na `✅ Bezpieczne` / `⚠️ Podatności`, a baza skilli i liczniki filtrów odświeżają się samoczynnie.

---

## Plan Weryfikacji

1. **Weryfikacja w przeglądarce**:
   - Otwarcie okna zarządzania repozytoriami i kliknięcie **"Aktualizuj"**.
   - Obserwacja statusu: zmiana z `Skanowanie Snyk...` na `✅ Przeskanowano: Bezpieczne` lub `⚠️ Przeskanowano: Podatności (X)` w czasie rzeczywistym bez zamykania modala ani przeładowywania strony.
   - Weryfikacja przycisków filtrów statusu: automatyczne przeliczenie i wyświetlenie liczników (np. `Uwaga: podatność! (2)`).
2. **Kompilacja EXE**: Brak wywołania kompilacji `.exe` (zgodnie z wytyczną – tylko na wyraźne życzenie).
