"""
Uniwersalny klient LM Studio (Qwen / Claude / DeepSeek / Gemma) dla Antigravity i AgentsSkillsManager.
Pozwala na jednorazowe lub wielokrotne generowanie kodu, wstrzykiwanie kontekstu plików
oraz autonomiczne pętle samonaprawy (Self-Healing) na podstawie wyników testów.
"""

from __future__ import annotations
import argparse
import json
import re
import subprocess
import sys
import time
import urllib.request
import urllib.error
from pathlib import Path
from typing import List, Optional, Tuple, Dict, Any

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

LM_STUDIO_URL = "http://127.0.0.1:1234/v1/chat/completions"
LM_STUDIO_MODELS_URL = "http://127.0.0.1:1234/v1/models"
DEFAULT_MODEL = "qwen3.5-9b-claude-4.6-opus-reasoning-distilled-v2"
DEFAULT_TEMPERATURE = 0.3
DEFAULT_MAX_TOKENS = 6144


def get_active_lms_model(endpoint: str = LM_STUDIO_MODELS_URL) -> str:
    """Automatycznie odpytuje serwer LM Studio o aktualnie załadowany model, preferując model domyślny."""
    try:
        req = urllib.request.Request(endpoint, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            models = [
                m["id"] for m in data.get("data", [])
                if "embed" not in m.get("id", "").lower()
            ]
            if DEFAULT_MODEL in models:
                return DEFAULT_MODEL
            if models:
                return models[0]
    except Exception:
        pass
    return DEFAULT_MODEL


SYSTEM_ROLES = {
    "python": """Jesteś Głównym Inżynierem Oprogramowania Python (Principal Software & Security Architect) w projekcie AgentsSkillsManager.

TWOJA ROLA I STANDARDY JAKOŚCI:
1. Piszesz produkcyjny, w pełni otypowany kod w Pythonie 3.10-3.12+ zgodnie z najwyższymi standardami inżynierii oprogramowania.
2. Projekt prowadzony jest w metodologii Spec-Driven Development (SDD) – specyfikacja w `docs/LIVE_SPECS.md` jest nadrzędnym źródłem prawdy (SSOT).
3. Bezwzględnie dbasz o bezpieczeństwo operacji (brak Zip-Slip, walidacja ścieżek, ochrona przed Path Traversal CWE-22, bezpieczny atomowy zapis plików).
4. Do zarządzania zależnościami stosujesz `uv` (np. `uv pip install`, `uv run pytest`).
5. Jeśli w zadaniu proszono o kod, zwracasz WYŁĄCZNIE kompletny, gotowy do uruchomienia kod wewnątrz bloku ```python ... ``` bez żadnego zbędnego tekstu ani wyjaśnień przed i po bloku.
""",

    "javascript": """Jesteś Głównym Architektem Frontend & UI/UX (Senior Frontend Engineer) w projekcie AgentsSkillsManager.

TWOJA ROLA I STANDARDY JAKOŚCI:
1. Tworzysz nowoczesny, responsywny interfejs użytkownika w czystym JavaScript (ES6+), HTML5 i CSS3 bez zbędnych bundlerów.
2. Korzystasz z nowoczesnych API przeglądarki (Web File System Access API, IndexedDB `catalog_fs_db`, Server-Sent Events).
3. Dbasz o czytelność kart skilli, modalnych edytorów, filtrów wielowymiarowych i płynność micro-interakcji.
4. Jeśli w zadaniu proszono o kod, zwracasz WYŁĄCZNIE kompletny kod wewnątrz bloku ```javascript ... ``` bez zbędnego tekstu przed i po bloku.
""",

    "html": """Jesteś Głównym Architektem UI/UX & CSS w projekcie AgentsSkillsManager.

TWOJA ROLA I STANDARDY JAKOŚCI:
1. Tworzysz dopracowane, czytelne komponenty interfejsu (modale, karty skilli, tagi bezpieczeństwa, paski postępu).
2. Dbasz o estetykę (Glassmorphism, dark/light mode, spójne kolory i czytelną typografię).
3. Jeśli w zadaniu proszono o kod, zwracasz WYŁĄCZNIE kod HTML/CSS wewnątrz bloku ```html ... ``` bez zbędnego tekstu przed i po bloku.
""",

    "markdown": """Jesteś Głównym Architektem Instrukcji i Skilli AI (Agent Skills & Prompts Architect).

TWOJA ROLA I STANDARDY JAKOŚCI:
1. Tworzysz precyzyjne definicje `SKILL.md` z poprawnym nagłówkiem YAML Frontmatter (`name`, `description`).
2. Dbaj o zwięzłość, instrukcje proceduralne, przykłady i reguły bezpieczeństwa dla agentów (Gemini CLI / Antigravity, Claude Code).
3. Jeśli w zadaniu proszono o zawartość Markdown, zwracasz WYŁĄCZNIE treść wewnątrz bloku ```markdown ... ``` bez zbędnego tekstu.
"""
}

DEFAULT_SYSTEM_PROMPT = SYSTEM_ROLES["python"]


def resolve_system_prompt(
    target_file: Optional[str | Path] = None,
    system_prompt: Optional[str] = None
) -> str:
    """Automatycznie dobiera rolę inżynierską na podstawie rozszerzenia docelowego pliku."""
    if system_prompt and system_prompt != DEFAULT_SYSTEM_PROMPT:
        return system_prompt
    if not target_file:
        return SYSTEM_ROLES["python"]

    ext = Path(target_file).suffix.lower()
    if ext in [".js", ".mjs"]:
        return SYSTEM_ROLES["javascript"]
    elif ext in [".html", ".htm", ".css"]:
        return SYSTEM_ROLES["html"]
    elif ext in [".md"]:
        return SYSTEM_ROLES["markdown"]
    return SYSTEM_ROLES["python"]


PROJECT_CONTEXT_BRIEF = """KONTEKST PROJEKTU (AGENTS SKILLS MANAGER):
- System: Zaawansowana platforma enterprise do zarządzania skillami dla agentów AI: Google Antigravity (`agy`) i Claude Code (`claude`).
- Backend: FastAPI (Python 3.10-3.12+), ASGI Uvicorn, czysta biblioteka standardowa i moduły dedykowane.
- Kluczowe moduły w `backend/`:
  * `backend/skills.py`: dwupoziomowe skanowanie skilli, parsowanie frontmatter SKILL.md, instalacja/deinstalacja, Web FS Access bundle i ZIP.
  * `backend/repositories.py`: zarządzanie wieloma repozytoriami Git (`cloned_repos/`), globalna synchronizacja `_REPOS_LOCK = threading.RLock()`, atomowy zapis `atomic_write_json`, silnik auto-odzyskiwania osieroconych repozytoriów (REQ-REPO-07).
  * `backend/security_analyzer.py`: audyt SecOps (Snyk, wzorce regex), reguły CWE / OWASP Top 10, kalkulacja Trust Score (0-100).
  * `backend/profiles_manager.py`: profile narzędziowe użytkownika (Stack as Code).
  * `backend/rules_guard.py`: strażnik reguł egzekwowanych w `GEMINI.md` / `CLAUDE.md`.
- Metodologia: Spec-Driven Development (SDD) z SSOT w `docs/LIVE_SPECS.md`.
- Narzędzie do zarządzania pakietami i testami: `uv` (polecenie `python -m unittest discover tests` lub `uv run pytest`).
"""


def format_telemetry_report(
    model: str,
    task_type: str = "code",
    duration_s: float = 0.0,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    total_tokens: int = 0,
    tok_per_s: float = 0.0,
    temperature: float = DEFAULT_TEMPERATURE,
    max_tokens: int = DEFAULT_MAX_TOKENS,
    reasoning_tokens: int = 0,
    indent: str = "    "
) -> str:
    """Generuje sformatowany raport telemetrii LM Studio."""
    duration_ms = int(duration_s * 1000)
    resp_tokens_str = f"{completion_tokens}"
    if reasoning_tokens > 0:
        resp_tokens_str += f" (w tym Myślenie: {reasoning_tokens})"

    lines = [
        f"{indent}───────────────────────────────────────────────────────────────",
        f"{indent}🤖 LM Studio Telemetria ({model}) [Typ zadania: {task_type}]",
        f"{indent}───────────────────────────────────────────────────────────────",
        f"{indent}⏱️  Czas pracy:          {duration_s:.2f} s ({duration_ms} ms)",
        f"{indent}📊 Zużyte tokeny:       Prompt: {prompt_tokens} | Odpowiedź: {resp_tokens_str} | Razem: {total_tokens}",
        f"{indent}⚡ Szybkość generowania: {tok_per_s:.1f} tok/s",
        f"{indent}⚙️  Parametry:            temp={temperature}, max_tokens={max_tokens}",
        f"{indent}───────────────────────────────────────────────────────────────"
    ]
    return "\n".join(lines)


LAST_TELEMETRY: Optional[Dict[str, Any]] = None


def call_lms(
    user_prompt: str,
    system_prompt: str = DEFAULT_SYSTEM_PROMPT,
    model: Optional[str] = None,
    temperature: float = DEFAULT_TEMPERATURE,
    max_tokens: int = DEFAULT_MAX_TOKENS,
    timeout: int = 600,
    endpoint: str = LM_STUDIO_URL,
    task_type: str = "code",
    show_telemetry: bool = True
) -> str:
    """Wysyła zapytanie do serwera LM Studio, rejestruje i wyświetla telemetrię oraz zwraca treść odpowiedzi."""
    global LAST_TELEMETRY
    active_model = model or get_active_lms_model()
    payload = {
        "model": active_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
        "top_p": 0.95
    }

    req = urllib.request.Request(
        endpoint,
        headers={"Content-Type": "application/json"},
        data=json.dumps(payload).encode("utf-8")
    )

    start_time = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            duration_s = time.perf_counter() - start_time
            res_data = json.loads(response.read().decode("utf-8"))
            choice_msg = res_data["choices"][0]["message"]
            content = choice_msg.get("content") or ""
            reasoning_content = choice_msg.get("reasoning_content") or ""

            # Jeśli treść główna jest pusta z powodu budżetu zużytego na reasoning, użyj reasoning_content
            if not content.strip() and reasoning_content.strip():
                content = reasoning_content

            usage = res_data.get("usage", {})
            prompt_tokens = usage.get("prompt_tokens", 0)
            completion_tokens = usage.get("completion_tokens", 0)
            total_tokens = usage.get("total_tokens", prompt_tokens + completion_tokens)
            reasoning_tokens = usage.get("completion_tokens_details", {}).get("reasoning_tokens", 0)
            actual_model = res_data.get("model", active_model)
            tok_per_s = round(completion_tokens / duration_s, 1) if duration_s > 0 else 0.0

            telemetry_data = {
                "model": actual_model,
                "task_type": task_type,
                "duration_s": duration_s,
                "duration_ms": int(duration_s * 1000),
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "reasoning_tokens": reasoning_tokens,
                "total_tokens": total_tokens,
                "tok_per_s": tok_per_s,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "report": format_telemetry_report(
                    model=actual_model,
                    task_type=task_type,
                    duration_s=duration_s,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_tokens=total_tokens,
                    tok_per_s=tok_per_s,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    reasoning_tokens=reasoning_tokens
                )
            }
            LAST_TELEMETRY = telemetry_data

            if show_telemetry:
                try:
                    print(f"\n{telemetry_data['report']}\n")
                except UnicodeEncodeError:
                    safe_report = telemetry_data['report'].encode('ascii', errors='replace').decode('ascii')
                    print(f"\n{safe_report}\n")

            return content
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Błąd komunikacji z serwerem LM Studio na {endpoint}: {e} -> {err_body}") from e
    except Exception as e:
        raise RuntimeError(f"Błąd komunikacji z serwerem LM Studio na {endpoint}: {e}") from e


def strip_thinking_tags(text: str) -> str:
    """Usuwa tagi <think>...</think> z odpowiedzi modeli reasoningowych."""
    return re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()


def extract_code_block(text: str, language: Optional[str] = None) -> str:
    """Wyciąga zawartość bloku kodu Markdown (np. ```python, ```javascript, ```html lub generyczny ```)."""
    if language:
        pattern = rf"```{language}\s*(.*?)\s*```"
        match = re.search(pattern, text, re.DOTALL | re.IGNORECASE)
        if match:
            return match.group(1).strip()

    common_langs = ["python", "javascript", "js", "html", "css", "sql", "json", "yaml", "sh", "bash"]
    for lang in common_langs:
        match = re.search(rf"```{lang}\s*(.*?)\s*```", text, re.DOTALL | re.IGNORECASE)
        if match:
            return match.group(1).strip()

    generic_match = re.search(r"```\s*(.*?)\s*```", text, re.DOTALL)
    if generic_match:
        return generic_match.group(1).strip()
    return strip_thinking_tags(text)


def run_command(command: str) -> Tuple[bool, str]:
    """Wykonuje polecenie systemowe i zwraca krotkę (czy_sukces, stdout+stderr)."""
    res = subprocess.run(command, shell=True, capture_output=True, text=True)
    return (res.returncode == 0, (res.stdout + res.stderr).strip())


def lms_task(
    user_prompt: str,
    target_file: Optional[str | Path] = None,
    context_files: Optional[List[str | Path]] = None,
    test_cmd: Optional[str] = None,
    system_prompt: str = DEFAULT_SYSTEM_PROMPT,
    include_project_context: bool = True,
    max_retries: int = 2,
    model: Optional[str] = None,
    task_type: str = "code",
    temperature: float = DEFAULT_TEMPERATURE,
    max_tokens: int = DEFAULT_MAX_TOKENS
) -> Dict[str, Any]:
    """
    Generyczna funkcja realizująca zadanie deweloperskie z modelem na LM Studio:
    1. Buduje pełny prompt doklejając kontekst projektu oraz pliki kontekstowe.
    2. Wysyła zapytanie do LM Studio z dedykowaną rolą programisty.
    3. Jeśli podano target_file: zapisuje wygenerowany kod do pliku.
    4. Jeśli podano test_cmd: odpala testy.
    5. Jeśli testy zawiodą i max_retries > 0: realizuje pętlę samonaprawy (Self-Healing).
    """
    active_model = model or get_active_lms_model()
    print(f"\n[LMS-TASK] Start zadania ({active_model}): {user_prompt[:80]}...")

    # 1. Dołączanie kontekstu projektu i plików
    context_blocks = []
    if include_project_context:
        context_blocks.append(PROJECT_CONTEXT_BRIEF)

    if context_files:
        for cf in context_files:
            p = Path(cf)
            if p.exists():
                content = p.read_text(encoding="utf-8", errors="replace")
                context_blocks.append(f"Plik: `{p.as_posix()}`:\n```\n{content}\n```")
            else:
                print(f"[WARN] Plik kontekstowy {cf} nie istnieje, pomijam.")

    if target_file:
        tf = Path(target_file)
        if tf.exists() and (not context_files or tf not in [Path(c) for c in context_files]):
            current_code = tf.read_text(encoding="utf-8", errors="replace")
            context_blocks.append(f"Obecna zawartość pliku do modyfikacji `{tf.as_posix()}`:\n```\n{current_code}\n```")

    if context_blocks:
        full_prompt = "\n\n".join(context_blocks) + f"\n\nPOLECENIE ZADANIA:\n{user_prompt}"
    else:
        full_prompt = user_prompt

    # 2. Generowanie kodu
    active_system_prompt = resolve_system_prompt(target_file, system_prompt)
    print(f"[LMS-TASK] Wysyłanie do {active_model}...")
    response = call_lms(
        full_prompt,
        system_prompt=active_system_prompt,
        model=active_model,
        temperature=temperature,
        max_tokens=max_tokens,
        task_type=task_type
    )

    ext = Path(target_file).suffix.lower() if target_file else ""
    lang_map = {".py": "python", ".js": "javascript", ".html": "html", ".css": "css", ".md": "markdown", ".json": "json"}
    target_lang = lang_map.get(ext)
    code = extract_code_block(response, language=target_lang)

    if target_file:
        Path(target_file).parent.mkdir(parents=True, exist_ok=True)
        Path(target_file).write_text(code, encoding="utf-8")
        print(f"[LMS-TASK] Zapisano kod do {target_file} ({len(code)} znaków).")

    # 3. Weryfikacja testem
    test_output = ""
    test_passed = True
    if test_cmd:
        print(f"[LMS-TASK] Uruchamianie testu: {test_cmd}")
        test_passed, test_output = run_command(test_cmd)
        print(f"[LMS-TASK] Wynik testu: {'PASSED' if test_passed else 'FAILED'}")

    # 4. Pętla samonaprawy (Self-Healing)
    attempt = 1
    while not test_passed and attempt <= max_retries:
        print(f"\n[LMS-HEAL] Próba samonaprawy {attempt}/{max_retries}...")
        healing_prompt = f"""
Kod zapisany w `{target_file}` nie przeszedł testów poleceniem: `{test_cmd}`.
Wynik błędu:
{test_output}

Obecny kod w `{target_file}`:
```python
{code}
```

Popraw błąd w kodzie, upewnij się, że importy i sygnatury są w 100% zgodne,
i zwróć kompletny, naprawiony plik w bloku ```python ... ```.
"""
        response = call_lms(
            healing_prompt,
            system_prompt=system_prompt,
            model=active_model,
            temperature=temperature,
            max_tokens=max_tokens,
            task_type=f"{task_type}-healing"
        )
        code = extract_code_block(response)
        if target_file:
            Path(target_file).write_text(code, encoding="utf-8")

        test_passed, test_output = run_command(test_cmd)
        print(f"[LMS-HEAL] Wynik próby {attempt}: {'PASSED' if test_passed else 'FAILED'}")
        if test_passed:
            break
        attempt += 1

    return {
        "success": test_passed,
        "attempts": attempt,
        "code": code,
        "test_output": test_output,
        "telemetry": LAST_TELEMETRY
    }


def query_qwen(prompt: str, task_type: str = "code", **kwargs) -> str:
    """Kompatybilny alias dla call_lms."""
    return call_lms(prompt, task_type=task_type, **kwargs)
