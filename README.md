# Antigravity & Claude AI Skills Manager

Projekt pozwala na łatwe przeglądanie, wyszukiwanie, instalowanie, odinstalowywanie oraz aktualizowanie umiejętności (skilli) dla asystentów agentowych (Google Gemini CLI, Antigravity CLI oraz Claude Code/Claude Desktop).

## Jak przenieść i uruchomić aplikację?

1. **Skopiuj cały folder projektu** (np. `SKILLE`) lub sklonuj go z repozytorium GitHub na docelowy komputer.
2. Upewnij się, że na nowym komputerze zainstalowany jest **Python 3.10+** (podczas instalacji zaznacz opcję *Add Python to PATH*).
3. Wejdź do folderu i uruchom plik `run.bat`.
   * Skrypt sprawdzi dostępność Pythona.
   * Jeśli w systemie zainstalowane jest narzędzie `uv`, skrypt użyje go do błyskawicznej instalacji wymaganych pakietów (`fastapi`, `uvicorn`). W przeciwnym razie użyje standardowego instalatora `pip`.
   * Instalacja odbywa się bezpośrednio w lokalnym środowisku Python (bez tworzenia wirtualnego środowiska `venv`).
4. Otwórz w przeglądarce adres:
   * **http://localhost:8000** — interaktywny, nowoczesny menedżer z pełną wyszukiwarką, obsługą wielu repozytoriów i funkcją instalowania/aktualizacji.

## Główne Funkcje

* **Wsparcie dla Google Gemini / Antigravity CLI** — instalacja skilli do katalogu `%USERPROFILE%\.gemini\antigravity-cli\skills\`.
* **Wsparcie dla Claude AI (Claude Code / Claude Desktop)** — automatyczna instalacja skilli do globalnego katalogu Claude `%USERPROFILE%\.claude\skills\`.
* **Szybkie Filtry Statusu** — natychmiastowe filtrowanie skilli zainstalowanych, niezainstalowanych oraz tych **wymagających aktualizacji**.
* **Aktualizowanie Repozytoriów** — panel "Repozytoria" pozwala na dodawanie/usuwanie zewnętrznych repozytoriów git ze skillami oraz ich aktualizację w locie (git pull + czyszczenie cache wersji).
* **Wersjonowanie i Wskaźniki Aktualizacji** — system automatycznie wykrywa nowsze wersje w repozytoriach, podświetla karty skilli delikatnym pomarańczowym blaskiem i wyświetla dodatkowy przycisk **Aktualizuj** obok opcji odinstalowania.
