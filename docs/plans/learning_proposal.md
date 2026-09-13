# Propozycja Nowych Reguł i Dobrych Praktyk (Learning Proposal)

Zidentyfikowano dwa kluczowe wnioski techniczne i dobre praktyki z ostatnich napraw błędów:

## 1. Klasyfikacja i Rationale

### A. Bezpieczne renderowanie szablonów HTML w Pythonie (Rule / Skill)
* **Problem:** Stosowanie metody `.format()` na całych plikach HTML zawierających sekcje `<style>` lub `<script>` powoduje błąd `KeyError`, ponieważ klamry CSS/JS `{}` są błędnie interpretowane przez Pythona jako placeholdery formatowania.
* **Rozwiązanie:** Należy stosować metodę `.replace("{placeholder}", wartość)` zamiast `.format()`.
* **Klasyfikacja:** Reguła techniczna kodu (Technical Rule).

### B. Parsowanie wielolinijkowego formatu YAML (Skill)
* **Problem:** Proste czytanie YAML linijka po linijce gubi opisy wielolinijkowe zadeklarowane za pomocą operatorów blokowych (`>`, `|`, `>-`, `|-`), pozostawiając sam symbol operatora jako opis.
* **Rozwiązanie:** Należy stosować parser uwzględniający wcięcia kolejnych linii po napotkaniu operatora bloku.
* **Klasyfikacja:** Praktyka implementacji (Skill).

---

## 2. Proponowane Zmiany w Plikach

Proponuje się zaktualizowanie Twojego globalnego pliku reguł **`~/.gemini/GEMINI.md`** o sekcję dobrych praktyk technicznych dla Pythona:

```diff
  # Antigravity Global Git and Execution Rules
  
  1. **Git Commit & Push Guard**:
     * Do NOT execute `git commit` or `git push` commands automatically under any circumstances.
     * Always ask for explicit user command before staging, committing, or pushing code to any remote repository.
  
  2. **Server Execution Lifecycle**:
     * Do NOT leave any FastAPI/web servers running in the background after finishing tool invocations.
     * If you need to run `python backend/app.py`, `python -m backend.app` or any other development server to test/verify code, you must kill the process immediately after checking the logs/status.
     * Never leave server ports occupied when you end your turn.
+ 
+ 3. **Python Development & Template Safeguards**:
+    * **HTML Template Rendering**: NEVER use `.format()` on raw HTML templates that contain `<style>` or `<script>` blocks (as CSS/JS curly braces `{}` trigger `KeyError`). Always use `.replace("{placeholder}", value)` or standard templating engines (Jinja2).
+    * **YAML Parsing**: When parsing Markdown frontmatter or YAML without external packages, always support multiline block indicators (`>`, `|`) by checking indentations of subsequent lines, preventing truncated attributes.
```

---

*Proszę o kliknięcie przycisku **Proceed**, jeśli akceptujesz powyższe reguły. Po zatwierdzeniu zostaną one automatycznie dopisane do Twojego globalnego pliku `~/.gemini/GEMINI.md`.*
