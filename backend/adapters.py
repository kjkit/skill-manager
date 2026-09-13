import os
import json
import re
import shutil
import subprocess
import logging
from backend.config import CLI_PATH, CLAUDE_PATH, CREATE_NO_WINDOW

logger = logging.getLogger("skill_adapter")

# ==============================================================================
# SILNIK ADAPTACJI MIĘDZYŚRODOWISKOWEJ (CROSS-PLATFORM AI ADAPTER & HOOK ENGINE)
#
# Kontekst analityczny (Wymaganie REQ-ADP-01):
# Większość umiejętności open-source w społeczności tworzona jest z myślą o systemach
# Unix/macOS z założeniem powłoki Bash (np. 'export VAR=val', '&&', 'rm -rf').
# Wdrożenie takich skilli na stacjach Windows powoduje błędy wykonawcze powłoki PowerShell/CMD.
#
# Rozwiązanie projektowe:
# Moduł wykorzystuje lokalnie zainstalowanego agenta CLI (Google 'agy' lub 'claude')
# w trybie wsadowym (headless batch processing), realizując 4 zadania transformacyjne:
# 1. Transformacja komend powłoki: Bash -> Cross-platform (PowerShell / Bash).
# 2. Wzbogacenie pola 'description': Dodanie słów kluczowych i fraz wyzwalających aktywację modelu.
# 3. Analiza i detekcja hooków: Identyfikacja potrzeby walidacji, formatowania lub lintera.
# 4. Sekcja wyzwalaczy: 'When to use this skill' (eliminacja fałszywych aktywacji).
#
# Zasada Graceful Degradation:
# Jeśli użytkownik nie posiada zainstalowanego agenta CLI w zmiennej PATH, operacja
# adaptacji jest bezpiecznie pomijana bez zgłaszania błędów blokujących instalację.
# ==============================================================================

def get_cli_engine():
    """
    Identyfikuje dostępny w środowisku uruchomieniowym silnik agenta CLI.
    
    Priorytetyzacja:
    1. 'agy' (Google Antigravity CLI) - podstawowy silnik z natywnym wsparciem reguł agy.
    2. 'claude' / 'claudecode' - silnik Claude Code CLI.
    Zwraca identyfikator silnika lub None w przypadku braku agenta na stacji.
    """
    if shutil.which("agy"):
        return "agy"
    if shutil.which("claude"):
        return "claude"
    if shutil.which("claudecode"):
        return "claudecode"
    return None

def adapt_skill_via_cli(skill_dir, skill_name, target="gemini"):
    """
    Orkiestruje proces asynchronicznej adaptacji pliku SKILL.md przez agenta CLI.
    
    Przepływ danych:
    1. Odczyt oryginalnego pliku SKILL.md.
    2. Weryfikacja dostępności silnika CLI (get_cli_engine). W razie braku -> natychmiastowy exit (O(1)).
    3. Zbudowanie ustrukturyzowanego promptu z precyzyjnymi regułami transformacji składniowej.
    4. Uruchomienie podprocesu CLI w trybie pojedynczego promptu ('-p') z limitem czasu (timeout=60s).
    5. Walidacja formatu odpowiedzi (ekstrakcja bloku JSON z potoku stdout).
    6. Atomowy zapis zoptymalizowanej zawartości pliku SKILL.md.
    """
    skill_md_path = os.path.join(skill_dir, "SKILL.md")
    if not os.path.exists(skill_md_path):
        logger.info(f"SKILL.md not found at {skill_md_path}. Skipping AI adaptation.")
        return None

    try:
        with open(skill_md_path, "r", encoding="utf-8") as f:
            original_content = f.read()
    except Exception as e:
        logger.warning(f"Error reading SKILL.md: {e}")
        return None

    engine = get_cli_engine()
    if not engine:
        logger.info("No local CLI engine (agy/claude) found on path. Skipping AI adaptation.")
        return None

    if target == "gemini":
        prompt = f"""Przeanalizuj załączony plik `SKILL.md` dla skilla `{skill_name}` w systemie Antygravity CLI (agy) i wykonaj wszystkie trzy zadania poniżej, a następnie zwróć wynik **wyłącznie** jako pojedynczy obiekt JSON — bez żadnego dodatkowego tekstu, komentarzy ani markdown poza blokiem JSON.

---

## Zadanie 1 — Adaptacja komend powłoki do Windows i Unix/macOS

Przepisz wszystkie komendy powłoki tak, aby działały bezbłędnie zarówno na Windows (PowerShell i CMD) jak i w bash (Linux, macOS). Dla poleceń specyficznych dla systemu operacyjnego użyj następujących zasad:
- `&&` → `;` (PowerShell) lub zachowaj `&&` dla bash — jeśli to możliwe, użyj operatorów kompatybilnych z oboma,
- `export VAR=val` → `$env:VAR = "val"` (PowerShell) lub `export VAR=val` (bash),
- ścieżki z `/` → `\\\\` (Windows) lub zachowaj `/` (Unix) — preferuj `/` jako bardziej przenośny,
- `rm` → `Remove-Item` (PowerShell) / `rm` (Unix),
- `ls` → `dir` (CMD) / `ls` (Unix).
Dla poleceń, które wymagają dwóch wersji, zanotuj w polu `instructions` alternatywę dla Linux/macOS.
Zachowaj oryginalną logikę i cel każdej komendy.

## Zadanie 2 — Rozbudowanie pola `description` w YAML frontmatter

Zastąp lub rozszerz istniejące pole `description` w nagłówku YAML o bogatą, wielowarstwową treść zawierającą:
- opis funkcji skilla jednym zdaniem,
- listę słów kluczowych i synonimów dotyczących domeny skilla,
- frazy wyzwalające dla modeli AI w stylu: `"Aktywuj ten skill, gdy użytkownik pyta o..."`, `"Użyj tego skilla przy zadaniach związanych z..."`,
- typowe scenariusze użycia i konteksty, w których skill powinien być wybierany w kontekście systemu agy.

Brak limitu długości — im bogatszy opis, tym lepiej dla trafności aktywacji przez model AI.

## Zadanie 3 — Detekcja i konfiguracja hooków

Na podstawie zawartości skilla **automatycznie** określ, czy wymaga on hooków takich jak: pre-tool linter, formatter, walidator, post-tool cleanup, lub inne hooki wspierane przez system agy. Wykryj wszystkie hooki, które są logicznie wskazane na podstawie treści i typu skilla. Jeśli skill wymaga hooków — wygeneruj odpowiednią konfigurację. Jeśli skill nie wymaga żadnych hooków, zwróć pusty obiekt `{{}}`.

## Zadanie 4 — Sekcja wyzwalaczy `## When to use this skill`

Dodaj lub zaktualizuj dedykowaną sekcję `## When to use this skill` bezpośrednio w treści pliku Markdown (poniżej frontmatter, przed główną treścią skilla). Sekcja powinna zawierać:
- co najmniej 5–8 konkretnych punktów bullet z przykładami fraz użytkownika i scenariuszy, które powinny aktywować ten skill,
- co najmniej 2–3 punkty opisujące sytuacje, w których skill **nie powinien** być używany (aby unikać fałszywych aktywacji),
- przykłady w stylu: `"Użyj tego skilla, gdy użytkownik pyta o..."`, `"Aktywuj, gdy zadanie dotyczy..."`, `"Nie używaj gdy..."`,
- konteksty specyficzne dla systemu agy, w których skill ma wyraźną przewagę nad innymi dostępnymi skillami.

---

## Format odpowiedzi — WYŁĄCZNIE ten JSON, nic poza nim:

```json
{{
  "adapted_md": "pełna treść zoptymalizowanego SKILL.md z zaktualizowanym polem description i dostosowanymi komendami Windows",
  "hooks": {{ }}
}}
```

Pole `adapted_md` musi zawierać kompletny plik Markdown w formacie SKILL.md — gotowy do zapisu, bez fragmentów, diffów ani skrótów.

Oto treść oryginalnego SKILL.md:
{original_content}"""
    else:
        prompt = f"""Przeanalizuj plik `SKILL.md` dla skilla `{skill_name}` pod kątem uruchamiania w Claude Code i zwróć wynik WYŁĄCZNIE jako obiekt JSON (bez żadnego tekstu przed ani po nim).

**Wykonaj następujące zadania:**

1. **Kompatybilność Windows i Unix** — Przepisz wszystkie komendy powłoki tak, aby działały bezbłędnie zarówno w PowerShell/CMD jak i w bash (Linux, macOS). Dla poleceń specyficznych dla systemu: użyj składni PowerShell/CMD i zanotuj w polu `instructions` alternatywy dla Linux/macOS. Zastąp składnię: `&&` → `;` (PowerShell) lub użyj warunkowych operatorów kompatybilnych; `export VAR=val` → `$env:VAR = "val"` (PowerShell) lub `export VAR=val` (bash); ścieżki z `/` → `\\\\` (Windows) lub zachowaj `/` (Unix). Zapewnij, że skill działa niezawodnie w obu środowiskach.

2. **Pole `description` w YAML frontmatter** — Zaktualizuj wartość `description` o bogatą, wielowarstwową treść zawierającą:
   - Opis funkcji skilla jednym zdaniem
   - Listę słów kluczowych i synonimów dotyczących domeny skilla
   - Frazy wyzwalające dla modeli AI (np. "Aktywuj ten skill, gdy użytkownik pyta o...", "Użyj tego skilla przy zadaniach związanych z...")
   - Typowe scenariusze użycia i konteksty, w których skill powinien być wybierany w Claude Code
   
   Brak limitu długości — im bogatszy opis, tym lepsza trafność aktywacji przez model AI.

3. **Pole `allowed-tools`** — Przeanalizuj instrukcje skilla i wylistuj wyłącznie narzędzia faktycznie potrzebne spośród: `Read`, `Write`, `Bash`, `Grep`, `Glob`. Dodaj je jako `allowed-tools: [narzędzia]` w YAML frontmatter.

4. **Hooki** — Na podstawie zawartości skilla automatycznie określ, czy wymaga on hooków (pre-tool linter, formatter, walidator, post-tool cleanup, lub inne hooki wspierane przez system). Wykryj wszystkie hooki logicznie wskazane na podstawie treści i typu skilla. Jeśli skill wymaga hooków, wygeneruj odpowiednią konfigurację. Jeśli skill hooków nie potrzebuje, zwróć pusty obiekt: `{{}}`.

5. **Sekcja wyzwalaczy `## When to use this skill`** — Dodaj lub zaktualizuj dedykowaną sekcję `## When to use this skill` bezpośrednio w treści pliku Markdown (poniżej frontmatter). Sekcja powinna zawierać:
   - co najmniej 5–8 konkretnych punktów bullet z przykładami fraz użytkownika i scenariuszy aktywujących skill w Claude Code,
   - co najmniej 2–3 punkty z przypadkami, w których skill **nie powinien** być używany (aby unikać fałszywych aktywacji),
   - przykłady w stylu: `"Użyj tego skilla, gdy użytkownik pyta o..."`, `"Aktywuj, gdy zadanie dotyczy..."`, `"Nie używaj gdy..."`.

**Format odpowiedzi — wyłącznie JSON:**

```json
{{
  "adapted_md": "pełna treść zoptymalizowanego SKILL.md z zaktualizowanym polem description, dostosowanymi komendami Windows, polem allowed-tools i konfiguracją hooków — gotowy do zapisu, bez fragmentów ani skrótów",
  "hooks": {{}}
}}
```

Nie dodawaj żadnych wyjaśnień, komentarzy ani tekstu poza tym obiektem JSON.

Oto treść oryginalnego SKILL.md:
{original_content}"""

    print(f"Running AI adaptation for '{skill_name}' using engine '{engine}'...")
    try:
        res = subprocess.run(
            [engine, "-p", prompt],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=60,
            creationflags=CREATE_NO_WINDOW
        )
        if res.returncode != 0:
            print(f"CLI engine returned non-zero code {res.returncode}: {res.stderr}")
            return None

        # Search for the JSON block in stdout
        match = re.search(r"(\{.*\})", res.stdout, re.DOTALL)
        if not match:
            print("Failed to parse JSON block from AI output.")
            return None

        data = json.loads(match.group(1))
        
        # Save adapted SKILL.md
        if "adapted_md" in data and data["adapted_md"]:
            with open(skill_md_path, "w", encoding="utf-8") as f:
                f.write(data["adapted_md"])
            logger.info(f"Successfully adapted SKILL.md for '{skill_name}'.")

        return data.get("hooks")
    except Exception as e:
        logger.warning(f"Error during AI adaptation of skill '{skill_name}': {e}")
        return None

def register_hooks(skill_name, target, hooks_config):
    """Saves hook configuration under the key skill-{name} in hooks.json of the target."""
    if not hooks_config:
        return

    if target == "gemini":
        hooks_path = os.path.join(CLI_PATH, "hooks.json")
    elif target == "claude":
        hooks_path = os.path.join(os.path.dirname(CLAUDE_PATH), "hooks.json")
    else:
        return

    existing = {}
    if os.path.exists(hooks_path):
        try:
            with open(hooks_path, "r", encoding="utf-8") as f:
                existing = json.load(f)
        except Exception:
            pass

    key = f"skill-{skill_name}"
    existing[key] = hooks_config

    try:
        os.makedirs(os.path.dirname(hooks_path), exist_ok=True)
        with open(hooks_path, "w", encoding="utf-8") as f:
            json.dump(existing, f, indent=2, ensure_ascii=False)
        logger.info(f"Successfully registered hooks for '{skill_name}' in {hooks_path}.")
    except Exception as e:
        logger.error(f"Error saving hooks.json for target {target}: {e}")

def unregister_hooks(skill_name, target):
    """Removes the key skill-{name} from the target hooks.json."""
    if target == "gemini":
        hooks_path = os.path.join(CLI_PATH, "hooks.json")
    elif target == "claude":
        hooks_path = os.path.join(os.path.dirname(CLAUDE_PATH), "hooks.json")
    else:
        return

    if not os.path.exists(hooks_path):
        return

    try:
        with open(hooks_path, "r", encoding="utf-8") as f:
            existing = json.load(f)

        key = f"skill-{skill_name}"
        if key in existing:
            del existing[key]
            with open(hooks_path, "w", encoding="utf-8") as f:
                json.dump(existing, f, indent=2, ensure_ascii=False)
            logger.info(f"Successfully unregistered hooks for '{skill_name}' from {hooks_path}.")
    except Exception as e:
        logger.error(f"Error unregistering hooks for target {target}: {e}")
