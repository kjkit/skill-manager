# Plan wdrożenia: Kontekstowa adaptacja skilli pod specyfikę agy oraz Claude Code (Target-Specific Adaptation)

Ten dokument opisuje ulepszoną architekturę automatycznej adaptacji skilli. Rozróżnia ona formatowanie i ograniczenia nagłówka YAML frontmatter dla **Antigravity (Gemini)** oraz **Claude Code (Claude)** w celu uzyskania maksymalnej skuteczności aktywacji skilli.

---

## 1. Różnice w aktywacji skilli (agy vs. Claude Code)

### A. System Gemini / Antigravity (`agy`)
* **Sposób działania:** Agenty w Antigravity czytają pole `description` w celu dopasowania kontekstu. Pole to może być długie, opisowe i zawierać wiele synonimów oraz list wyzwalaczy (np. *"Aktywuj ten skill, gdy użytkownik wspomina o..."*).
* **Format frontmatter:** standardowe pola `name`, `description`.

### B. System Claude / Claude Code (`claude`)
* **Sposób działania:** Claude Code wykorzystuje technikę progresywnego ładowania. Aby dopasowanie (triggering) było wysoce niezawodne, Anthropic rekomenduje, by pole `description` było **bardzo zwięzłe (maksymalnie 200 znaków)**.
* **Format frontmatter:** Claude Code obsługuje dodatkowe, specyficzne pola sterujące:
  * `user-invocable: true` (umożliwia ręczne uruchomienie skilla przez użytkownika za pomocą ukośnika `/nazwa-skilla`).
  * `allowed-tools: [Read, Write, Bash, Grep, Glob]` (lista narzędzi, do których skill ma dostęp).

---

## 2. Architektura dedykowanej adaptacji (Sequence Flow)

```mermaid
sequenceDiagram
    participant BE as Backend (FastAPI)
    participant CLI as Lokalne CLI (agy / claude)
    participant FS as System Plików (Gemini/Claude)

    rect rgb(245, 240, 255)
        Note over BE, FS: Dla celu Gemini:
        BE->>CLI: agy -p "Dostosuj SKILL.md dla Gemini (brak limitu znaków description)"
        CLI-->>BE: Zwraca zoptymalizowany SKILL.md
        BE->>FS: Zapisuje w ~/.gemini/antigravity-cli/skills/
    end

    rect rgb(240, 245, 255)
        Note over BE, FS: Dla celu Claude:
        BE->>CLI: agy -p "Dostosuj SKILL.md dla Claude (opis max 200 znaków + allowed-tools + user-invocable)"
        CLI-->>BE: Zwraca zoptymalizowany SKILL.md
        BE->>FS: Zapisuje w ~/.claude/skills/
    end
```

---

## 3. Prompty dla AI w zależności od systemu docelowego

### A. Dla celu `gemini` (Antigravity):
```text
Przeanalizuj plik SKILL.md dla skilla '{skill_name}'.
Zadania:
1. Dostosuj wszystkie komendy powłoki pod Windows (PowerShell/CMD).
2. Rozszerz pole 'description' we frontmatter o listę słów kluczowych, synonimów oraz fraz wyzwalających.

Zwróć odpowiedź WYŁĄCZNIE jako JSON:
{
  "adapted_md": "treść SKILL.md z bogatym polem description",
  "hooks": { ... }
}
```

### B. Dla celu `claude` (Claude Code):
```text
Przeanalizuj plik SKILL.md dla skilla '{skill_name}'.
Zadania:
1. Dostosuj wszystkie komendy powłoki pod Windows (PowerShell/CMD).
2. Sformatuj opis w polu 'description' we frontmatter tak, aby był MAKSYMALNIE ZWIĘZŁY (limit 200 znaków) i precyzyjnie opisywał przeznaczenie skilla.
3. Dodaj pole 'user-invocable: true' do YAML frontmatter.
4. Przeanalizuj kroki skilla i zidentyfikuj wymagane narzędzia spośród: [Read, Write, Bash, Grep, Glob]. Dodaj je do pola 'allowed-tools: [lista]' w nagłówku frontmatter.

Zwróć odpowiedź WYŁĄCZNIE jako JSON:
{
  "adapted_md": "treść SKILL.md z nowymi polami frontmatter i zwięzłym opisem",
  "hooks": { ... }
}
```

---

## 4. Szczegółowy Plan Wdrożenia

### Krok 1: Aktualizacja funkcji adaptacji (`backend/adapters.py`) [MODIFY]
Zmienimy sygnaturę na `adapt_skill_via_cli(skill_dir, skill_name, target)`. Na podstawie parametru `target` ("gemini" lub "claude") dobierany będzie właściwy prompt systemowy oraz instrukcje limitowania znaków i narzędzi.

### Krok 2: Wpięcie do instalatora (`backend/skills.py`) [MODIFY]
Przekażemy docelowy system przy wywołaniach adaptacji:
* Dla Gemini: `adapt_skill_via_cli(dest_skills, name, target="gemini")`
* Dla Claude: `adapt_skill_via_cli(dest_claude, name, target="claude")`

---

## 5. Pytania do Ciebie (Open Questions)
> [!IMPORTANT]
> Brak pytań otwartych. Zaproponowany podział i formatowanie w pełni realizują różnice w architekturze obu CLI.

---

*Proszę o zatwierdzenie zaktualizowanego planu (klikając **Proceed**). Po aprobacie przejdę do wdrożenia kodu.*
