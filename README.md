# Antigravity & Claude AI Skills Manager

Projekt pozwala na łatwe przeglądanie, wyszukiwanie, instalowanie, odinstalowywanie oraz aktualizowanie umiejętności (skilli) dla asystentów agentowych (Google Gemini CLI, Antigravity CLI oraz Claude Code/Claude Desktop).

## Jak przenieść aplikację na inny komputer?

1. **Skopiuj cały folder projektu** (np. `SKILLE`) na pendrive'a lub prześlij na docelowy komputer.
2. Upewnij się, że na nowym komputerze zainstalowany jest **Python 3.10+** (podczas instalacji zaznacz opcję *Add Python to PATH*).
3. Wejdź do skopiowanego folderu i dwukrotnie kliknij plik `run.bat`.
   * Skrypt automatycznie utworzy wirtualne środowisko (`venv`), pobierze wymagane biblioteki (`fastapi`, `uvicorn`) i uruchomi serwer.
4. Otwórz w przeglądarce adres:
   * **http://localhost:8000** — interaktywny menedżer z pełną wyszukiwarką i funkcją instalowania.
   * **all_skills_report.html** — wygenerowany statyczny raport ze wszystkimi skillami (w pełni zsynchronizowany z nowym adresem serwera na porcie `8000`).

## Główne Funkcje

* **Wsparcie dla Google Gemini / Antigravity CLI** — instalacja skilli do katalogu `%USERPROFILE%\.gemini\antigravity-cli\skills\`.
* **Wsparcie dla Claude AI (Claude Code / Claude Desktop)** — automatyczna instalacja skilli do globalnego katalogu Claude `%USERPROFILE%\.claude\skills\`.
* **Zarządzanie Repozytoriami** — przycisk **Zarządzaj Repozytoriami** pozwala na klonowanie dowolnych repozytoriów git ze skillami (w formacie `SKILL.md`), które są automatycznie indeksowane.
* **Wersjonowanie** — menedżer śledzi zainstalowane wersje (na podstawie commitów git lub dat modyfikacji) i wyświetla pomarańczowy przycisk **Aktualizuj**, gdy dostępna jest nowsza wersja w repozytorium.
