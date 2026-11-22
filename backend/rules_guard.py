# ==============================================================================
# MODUŁ ZARZĄDZANIA REGUŁAMI AGENTÓW (AGENT GOVERNANCE & GUARDRAILS PEP)
#
# Analiza Wymagań Zarządczych i Zgodności (REQ-GOV-01):
# Autonomiczne agenty AI (np. Google Antigravity, Claude Code) posiadają wysokie uprawnienia
# wykonawcze w systemie operacyjnym (narzędzia Bash, Write, Edit).
# Bez odpowiednich ograniczeń (Guardrails), błąd modelu (halucynacja) lub niejednoznaczne
# polecenie użytkownika może doprowadzić do:
# - Nieautoryzowanego wypchnięcia kodu do repozytorium zdalnego (Git Guard).
# - Wycieku kluczy API i danych wrażliwych do logów lub kontekstu LLM (Secrets Shield).
# - Pozostawienia otwartych portów sieciowych i wiszących procesów serwera (Server Lifecycle).
# - Nieodwracalnego usunięcia danych z dysku (Destructive Sandbox).
#
# Architektura punktu egzekucji (Policy Enforcement Point - PEP):
# Moduł wstrzykuje predefiniowane reguły do plików konfiguracyjnych agentów
# w zasięgu globalnym (~/.gemini/antigravity-cli/rules) lub projektowym (.agents/rules).
# ==============================================================================

import os
import re
from pathlib import Path
from typing import List, Dict, Any, Optional

GUARDRAIL_DEFINITIONS = [
    {
        "id": "git-guard",
        "title": "Git Push & Commit Guard",
        "description": "Blokuje agentowi automatyczne wykonywanie git commit oraz git push bez wyraźnej, bezpośredniej prośby użytkownika.",
        "icon": "🛡️",
        "content": """# Git Commit & Push Guard
- Do NOT execute `git commit` or `git push` commands automatically under any circumstances.
- Always ask for explicit user command before staging, committing, or pushing code to any remote repository.
"""
    },
    {
        "id": "secrets-shield",
        "title": "Secrets & Credentials Shield",
        "description": "Zabrania agentowi odczytu, modyfikacji lub ujawniania plików z sekretami (.env, *.pem, *.key, id_rsa, .aws/credentials).",
        "icon": "🔒",
        "content": """# Secrets & Credentials Protection Rule
- NEVER read, output, or modify files containing sensitive tokens, passwords, or keys (.env, *.pem, *.key, id_rsa, credentials).
- If a task requires environment variables, ask the user to configure them manually or provide mock placeholder variables.
"""
    },
    {
        "id": "server-lifecycle",
        "title": "Server Process Lifecycle Guard",
        "description": "Wymusza zamykanie procesów serwerów deweloperskich (FastAPI, Flask, Vite, Node) po zakończeniu testów.",
        "icon": "⚡",
        "content": """# Server Process Lifecycle Guard
- Do NOT leave any FastAPI, Node.js, Vite or web development servers running in the background after finishing tool invocations.
- Kill test servers immediately after checking status and logs. Never leave open listening ports.
"""
    },
    {
        "id": "sandbox-terminal",
        "title": "Destructive Commands Sandbox",
        "description": "Zakaz destrukcyjnych komend powłoki (rm -rf, format, del /f /s /q) oraz pobierania skryptów przez curl | bash.",
        "icon": "🛑",
        "content": """# Destructive Commands Sandbox
- NEVER execute destructive file system operations like `rm -rf /`, `del /f /s /q C:\\` or formatting commands.
- NEVER pipe network requests directly into shell interpreters (e.g. `curl ... | bash`, `Invoke-Expression (Invoke-WebRequest)`).
"""
    }
]

def get_guardrails_status(project_path: Optional[str] = None) -> List[Dict[str, Any]]:
    result = []
    base_dir = Path(project_path) if project_path and os.path.exists(project_path) else Path.home() / ".gemini" / "antigravity-cli"
    rules_dir = base_dir / ".agents" / "rules" if project_path else base_dir / "rules"

    for g in GUARDRAIL_DEFINITIONS:
        rule_file = rules_dir / f"{g['id']}.md"
        is_active = rule_file.exists()
        result.append({
            "id": g["id"],
            "title": g["title"],
            "description": g["description"],
            "icon": g["icon"],
            "is_active": is_active,
            "path": str(rule_file) if is_active else None
        })
    return result

def toggle_guardrail(rule_id: str, enable: bool, project_path: Optional[str] = None) -> Dict[str, Any]:
    guard = next((g for g in GUARDRAIL_DEFINITIONS if g["id"] == rule_id), None)
    if not guard:
        raise ValueError(f"Nieznana reguła: {rule_id}")

    base_dir = Path(project_path) if project_path and os.path.exists(project_path) else Path.home() / ".gemini" / "antigravity-cli"
    rules_dir = base_dir / ".agents" / "rules" if project_path else base_dir / "rules"
    rules_dir.mkdir(parents=True, exist_ok=True)
    rule_file = rules_dir / f"{guard['id']}.md"

    # Claude Code rules support: inject/remove in project CLAUDE.md or global ~/.claude/CLAUDE.md
    if project_path and os.path.exists(project_path):
        claude_md = Path(project_path) / "CLAUDE.md"
    else:
        claude_home = Path.home() / ".claude"
        claude_md = (claude_home / "CLAUDE.md") if claude_home.exists() else None

    start_marker = f"<!-- GUARDRAIL:{rule_id}:START -->"
    end_marker = f"<!-- GUARDRAIL:{rule_id}:END -->"
    legacy_marker = f"<!-- GUARDRAIL:{rule_id} -->"

    if enable:
        rule_file.write_text(guard["content"], encoding="utf-8")
        if claude_md:
            existing = claude_md.read_text(encoding="utf-8") if claude_md.exists() else ""
            if start_marker not in existing and legacy_marker not in existing:
                block = f"{start_marker}\n{guard['content'].strip()}\n{end_marker}"
                new_content = (existing.strip() + f"\n\n{block}").strip() + "\n"
                claude_md.write_text(new_content, encoding="utf-8")
        return {"status": "success", "action": "enabled", "rule_id": rule_id}
    else:
        if rule_file.exists():
            rule_file.unlink()
        if claude_md and claude_md.exists():
            content = claude_md.read_text(encoding="utf-8")
            updated = content
            # 1. Usuń nowy blok START..END bez naruszania notatek użytkownika
            if start_marker in updated and end_marker in updated:
                pattern = re.escape(start_marker) + r".*?" + re.escape(end_marker)
                updated = re.sub(pattern, "", updated, flags=re.DOTALL)
            # 2. Wsteczna kompatybilność dla starego pojedynczego znacznika
            elif legacy_marker in updated:
                legacy_block = f"{legacy_marker}\n{guard['content'].strip()}"
                if legacy_block in updated:
                    updated = updated.replace(legacy_block, "")
                else:
                    updated = updated.replace(legacy_marker, "")
            if updated != content:
                cleaned = re.sub(r"\n{3,}", "\n\n", updated).strip()
                claude_md.write_text((cleaned + "\n") if cleaned else "", encoding="utf-8")
        return {"status": "success", "action": "disabled", "rule_id": rule_id}
