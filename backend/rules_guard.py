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

    # Claude Code project rules support: also inject/remove in CLAUDE.md if in project
    claude_md = Path(project_path) / "CLAUDE.md" if project_path and os.path.exists(project_path) else None

    if enable:
        rule_file.write_text(guard["content"], encoding="utf-8")
        if claude_md:
            existing = claude_md.read_text(encoding="utf-8") if claude_md.exists() else ""
            marker = f"<!-- GUARDRAIL:{rule_id} -->"
            if marker not in existing:
                new_content = existing.strip() + f"\n\n{marker}\n{guard['content']}\n"
                claude_md.write_text(new_content.strip() + "\n", encoding="utf-8")
        return {"status": "success", "action": "enabled", "rule_id": rule_id}
    else:
        if rule_file.exists():
            rule_file.unlink()
        if claude_md and claude_md.exists():
            content = claude_md.read_text(encoding="utf-8")
            marker = f"<!-- GUARDRAIL:{rule_id} -->"
            if marker in content:
                # Remove marker block
                parts = content.split(marker)
                cleaned = parts[0]
                if len(parts) > 1 and "\n<!-- GUARDRAIL:" in parts[1]:
                    cleaned += parts[1][parts[1].index("\n<!-- GUARDRAIL:"):]
                claude_md.write_text(cleaned.strip() + "\n", encoding="utf-8")
        return {"status": "success", "action": "disabled", "rule_id": rule_id}
