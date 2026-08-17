# 🚀 Antigravity & Claude AI Skills Manager

> **Menedżer Umiejętności (Skills Manager)** dla asystentów agentowych AI — **Google Antigravity CLI (agy)** oraz **Claude AI (Claude Code / Claude Desktop)**.

Pozwala na szybkie przeglądanie, wyszukiwanie, instalowanie, odinstalowywanie, edycję oraz bezpieczne aktualizowanie pakietów umiejętności (*skills*) z zachowaniem autorskich zmian użytkownika.

---

## ⚡ Główne Funkcje

* **Podwójne Wsparcie dla Środowisk AI**:
  * **Google Gemini / Antigravity CLI (`agy`)**: Instalacja skilli w katalogu `%USERPROFILE%\.gemini\antigravity-cli\skills\`.
  * **Claude AI (Claude Code & Desktop)**: Instalacja skilli w katalogu `%USERPROFILE%\.claude\skills\`.
* **Wsparcie dla Projektów Lokalnych**:
  * Wybór docelowej lokalizacji instalacji: w folderze konkretnego projektu (`.agents/skills` lub `.claude/skills`) albo w systemie globalnym.
  * Automatyczne zliczanie i przełączanie zakładek statusu (*Zainstalowane*, *W projekcie*, *Globalnie*).
* **Algorytm 3-Way Merge (`✏️ Zmiany własne`)**:
  * Podczasa aktualizacji skilli system wykorzystuje algorytm scalania 3-way merge (`difflib.SequenceMatcher`), który zachowuje autorskie modyfikacje wprowadzone przez użytkownika w plikach `SKILL.md`.
* **Asynchroniczna Adaptacja AI (Non-Blocking AI CLI)**:
  * Instalacja wykonuje się natychmiastowo (<0.05 s), a dostosowywanie poleceń powłoki pod system Windows/Unix przez agenta AI zachodzi asynchronicznie w tle.
* **Automatyczny Audyt Bezpieczeństwa (Snyk & AST Scanner)**:
  * Program automatycznie uruchamia w tle skaner Snyk (`uvx snyk-agent-scan@latest`) przy każdym dodaniu lub aktualizacji repozytorium skilli.
  * Posiada wbudowany awaryjny skaner statyczny (AST), który zawsze skanuje instrukcje pod kątem niebezpiecznych komend (`curl | sh`, `rm -rf`, `chmod 777`) oraz wycieków kluczy API/sekretów.
* **Natywna Aplikacja Desktopowa oraz Serwer Web**:
  * Uruchamianie w oknie aplikacji natywnej (`pywebview`) lub w przeglądarce WWW.
  * Skróty klawiszowe dla Power Userów (`/` – szybkie wyszukiwanie, `Esc` – zamykanie okien / czyszczenie).

---

## 🛠️ Jak uruchomić aplikację?

### 1. Wymagania
* **Python 3.10+** (zaznacz opcję *Add Python to PATH* podczas instalacji).
* Opcjonalnie: `uv` (błyskawiczny menedżer pakietów Python).

### 2. Szybkie uruchomienie

#### A. Wersja Desktop (Zalecana dla Windows)
Uruchom plik `run_desktop.bat` lub wpisz w terminalu:
```bash
python desktop.py
```
Aplikacja automatycznie znajdzie wolny port TCP, uruchomi serwer FastAPI w tle i otworzy natywne okno desktopowe.

#### B. Wersja Serwer Web (Przeglądarka)
Uruchom plik `run.bat` lub wpisz w terminalu:
```bash
python backend/app.py
```
Następnie otwórz w przeglądarce adres:  
👉 **[http://localhost:8000](http://localhost:8000)**

---

## 📦 Budowanie Wersji Samodzielnej (.EXE)

Aplikację można skompilować do pojedynczego pliku wykonywalnego `dist/AntigravitySkillsManager.exe` za pomocą PyInstaller:

```bash
python build_exe.py
```

---

## 🏛️ Architektura Projektu

```text
SKILLE/
├── backend/                  # Serwer FastAPI & logika biznesowa
│   ├── app.py                # Endpointy REST API, middleware & routing
│   ├── skills.py             # Pobieranie, 3-way merge, instalacja skilli & cache
│   ├── repositories.py       # Klonowanie git, pobieranie ZIP & audyt Snyk
│   ├── adapters.py           # Adaptacja CLI dla agy / claude code
│   └── config.py             # Zmienne środowiskowe & mapowanie kategorii
├── frontend/                 # Interfejs użytkownika (Industrial Developer Design)
│   ├── index.html            # Główny widok katalogu z semantyką ARIA
│   ├── styles.css            # Zmienne design tokenów, ciemny motyw 60fps
│   └── app.js                # Obsługa DOM, filtrowanie, edytor SKILL.md
├── desktop.py                # Wrapper natywnego okna pywebview
├── build_exe.py              # Skrypt kompilacji do PyInstaller EXE
├── LICENSE                   # Licencja MIT
└── README.md
```

---

## ⚖️ Zastrzeżenia Prawne & Znaki Towarowe (Noty Prawne)

- **Snyk®**: Nazwa, marka oraz znaki towarowe *Snyk* należą do firmy **Snyk Limited**. Niniejszy projekt jest niezależnym oprogramowaniem typu open-source i **nie jest** oficjalnie powiązany, sponsorowany ani zatwierdzony przez Snyk Limited. Integracja ze skanerem automatycznie wykorzystuje publicznie dostępne narzędzia CLI (`snyk-agent-scan`). Użytkownik korzystający ze skanera Snyk jest odpowiedzialny za przestrzeganie regulaminu oraz warunków świadczenia usług Snyk Limited.
- **Google Antigravity / Gemini & Anthropic Claude**: Nazwy i znaki *Google*, *Gemini*, *Anthropic*, *Claude* oraz *Claude Code* należą odpowiednio do Google LLC oraz Anthropic PBC.

---

## 📄 Licencja

Projekt jest udostępniany na licencji **[MIT](LICENSE)**.
