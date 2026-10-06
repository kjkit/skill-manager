"""
Uniwersalny klient LM Studio (Qwen2 / Qwen2.5-Coder) dla Gemini i AgentsSkillsManager.
Umożliwia delegowanie dowolnych zadań inżynieryjnych, generowanie kodu, refaktoryzację i testy
z pełną telemetrią wykonania: czasem trwania, zużyciem tokenów oraz parametrami środowiskowymi.
"""

from __future__ import annotations
import json
import urllib.request
import urllib.error
import sys
import os
import time
from typing import Optional, Dict, Any

if sys.stdout.encoding and sys.stdout.encoding.lower() != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

LMS_API_URL = os.environ.get("LMS_API_URL", "http://127.0.0.1:1234/v1/chat/completions")
MODEL_NAME = os.environ.get("LMS_MODEL", "qwen2.5-coder-7b-instruct")

# Presety ról i promptów systemowych dla różnych typów zadań
SYSTEM_PRESETS: Dict[str, str] = {
    "code": (
        "You are an expert principal software engineer for AgentsSkillsManager. "
        "Write robust, production-ready, clean and secure code. "
        "Return ONLY valid, executable raw code without markdown blocks or code fences (no ```). "
        "Do NOT include conversational preamble or explanations."
    ),
    "refactor": (
        "You are a code refactoring and optimization specialist. "
        "Analyze the provided code and rewrite it for maximum performance, clarity and security, "
        "preserving all existing contracts, interfaces and comments. "
        "Return ONLY valid, executable raw code without markdown blocks or code fences (no ```)."
    ),
    "test": (
        "You are a Quality Assurance and Test Automation Engineer. "
        "Write comprehensive, self-contained unit tests covering edge cases, failures and happy paths. "
        "Follow project unittest / pytest conventions. "
        "Return ONLY valid, executable raw test code without markdown blocks or code fences (no ```)."
    ),
    "review": (
        "You are a Lead Security Architect (OWASP, CWE, SecOps). "
        "Review the provided code for potential vulnerabilities, bugs, path traversals or regressions. "
        "Provide actionable fixes."
    ),
    "analysis": (
        "You are a Senior Systems Analyst. Provide structured, precise architectural analysis, "
        "trade-off evaluations and technical specifications."
    ),
    "general": (
        "You are a helpful and precise AI coding assistant."
    )
}

def strip_code_fences(text: str) -> str:
    """
    Automatycznie usuwa ewentualne otaczające znaczniki bloków kodu markdown (```, ```python, ```javascript itd.)
    zwracając w 100% czysty, bezpośrednio wykonywalny kod źródłowy.
    """
    cleaned = text.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        # Usuń pierwszą linię (np. ```python, ```js lub ```)
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        # Usuń ostatnią linię (zamykające ```)
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return cleaned

class LMSResponse(str):
    """
    Uniwersalny obiekt odpowiedzi dziedziczący po str.
    Zapewnia 100% wsteczną kompatybilność (działa wszędzie tam gdzie zwykły string),
    a jednocześnie przechowuje pełną telemetrię i parametry wykonania.
    """
    content: str
    elapsed_seconds: float
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    tokens_per_second: float
    model: str
    parameters: Dict[str, Any]

    def __new__(cls, content: str, **metadata):
        obj = super().__new__(cls, content)
        obj.content = content
        obj.elapsed_seconds = metadata.get("elapsed_seconds", 0.0)
        obj.prompt_tokens = metadata.get("prompt_tokens", 0)
        obj.completion_tokens = metadata.get("completion_tokens", 0)
        obj.total_tokens = metadata.get("total_tokens", 0)
        obj.tokens_per_second = metadata.get("tokens_per_second", 0.0)
        obj.model = metadata.get("model", MODEL_NAME)
        obj.parameters = metadata.get("parameters", {})
        return obj

    def to_dict(self) -> Dict[str, Any]:
        """Zwraca metryki wykonania w postaci słownika."""
        return {
            "content": self.content,
            "elapsed_seconds": round(self.elapsed_seconds, 3),
            "prompt_tokens": self.prompt_tokens,
            "completion_tokens": self.completion_tokens,
            "total_tokens": self.total_tokens,
            "tokens_per_second": round(self.tokens_per_second, 2),
            "model": self.model,
            "parameters": self.parameters
        }

    def summary(self) -> str:
        """Formatuje czytelny raport z telemetrii zadania."""
        tps_str = f"{self.tokens_per_second:.1f} tok/s" if self.tokens_per_second > 0 else "b/d"
        temp = self.parameters.get("temperature", "b/d")
        max_t = self.parameters.get("max_tokens", "b/d")
        task_t = self.parameters.get("task_type", "custom")
        return (
            f"───────────────────────────────────────────────────────────────\n"
            f"🤖 LM Studio Telemetria ({self.model}) [Typ zadania: {task_t}]\n"
            f"───────────────────────────────────────────────────────────────\n"
            f"⏱️  Czas pracy:          {self.elapsed_seconds:.2f} s ({self.elapsed_seconds * 1000:.0f} ms)\n"
            f"📊 Zużyte tokeny:       Prompt: {self.prompt_tokens} | Odpowiedź: {self.completion_tokens} | Razem: {self.total_tokens}\n"
            f"⚡ Szybkość generowania: {tps_str}\n"
            f"⚙️  Parametry:            temp={temp}, max_tokens={max_t}\n"
            f"───────────────────────────────────────────────────────────────"
        )


def query_qwen(
    prompt: str,
    system_prompt: Optional[str] = None,
    task_type: str = "code",
    temperature: float = 0.2,
    max_tokens: int = 4096,
    timeout: int = 180,
    model: Optional[str] = None,
    strip_fences: bool = True
) -> LMSResponse:
    """
    Uniwersalna funkcja zlecania zadań do lokalnego modelu Qwen w LM Studio.
    
    Zwraca obiekt `LMSResponse`, który zachowuje się jak standardowy string z tekstem odpowiedzi,
    a dodatkowo udostępnia metryki:
      - res.elapsed_seconds (czas pracy)
      - res.prompt_tokens, res.completion_tokens, res.total_tokens (zużycie tokenów)
      - res.tokens_per_second (szybkość generowania)
      - res.parameters (parametry wywołania)
      - res.summary() (tekstowy raport podsumowujący)
    """
    target_model = model or MODEL_NAME
    resolved_system = system_prompt or SYSTEM_PRESETS.get(task_type, SYSTEM_PRESETS["code"])

    messages = [
        {"role": "system", "content": resolved_system},
        {"role": "user", "content": prompt}
    ]

    payload = {
        "model": target_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens
    }

    params_snapshot = {
        "model": target_model,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "task_type": task_type,
        "strip_fences": strip_fences,
        "timeout": timeout,
        "endpoint": LMS_API_URL
    }

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        LMS_API_URL,
        data=data,
        headers={"Content-Type": "application/json"}
    )

    start_time = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            elapsed = time.perf_counter() - start_time
            if resp.status == 200:
                res_data = json.loads(resp.read().decode("utf-8"))
                choice = res_data.get("choices", [{}])[0]
                content = choice.get("message", {}).get("content", "")
                
                # Automatyczne czyszczenie bloków markdown (```python ... ```) dla zadań programistycznych
                if strip_fences and task_type in ("code", "refactor", "test"):
                    content = strip_code_fences(content)

                usage = res_data.get("usage", {})
                prompt_tokens = usage.get("prompt_tokens", 0)
                completion_tokens = usage.get("completion_tokens", 0)
                total_tokens = usage.get("total_tokens", prompt_tokens + completion_tokens)
                
                tps = (completion_tokens / elapsed) if elapsed > 0 else 0.0

                return LMSResponse(
                    content,
                    elapsed_seconds=elapsed,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_tokens=total_tokens,
                    tokens_per_second=tps,
                    model=target_model,
                    parameters=params_snapshot
                )
            else:
                raise RuntimeError(f"LMS Server returned HTTP {resp.status}")
    except urllib.error.URLError as e:
        raise ConnectionError(f"Nie udało się połączyć z serwerem LM Studio pod adresem {LMS_API_URL}: {e}")


def delegate_task(
    prompt: str,
    task_type: str = "code",
    system_prompt: Optional[str] = None,
    temperature: float = 0.2,
    max_tokens: int = 4096,
    print_telemetry: bool = True
) -> LMSResponse:
    """
    Wygodny alias dla agenta Gemini do delegowania zadań inżynieryjnych.
    Opcjonalnie wypisuje raport telemetryczny na stdout.
    """
    res = query_qwen(
        prompt=prompt,
        system_prompt=system_prompt,
        task_type=task_type,
        temperature=temperature,
        max_tokens=max_tokens
    )
    if print_telemetry:
        print(res.summary(), file=sys.stderr)
    return res


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Uniwersalny klient LM Studio dla AgentsSkillsManager")
    parser.add_argument("prompt", nargs="?", help="Treść promptu dla modelu")
    parser.add_argument("--task", default="code", choices=list(SYSTEM_PRESETS.keys()), help="Typ zadania (preset)")
    parser.add_argument("--temp", type=float, default=0.2, help="Temperatura (domyślnie: 0.2)")
    parser.add_argument("--max-tokens", type=int, default=4096, help="Maksymalna liczba tokenów (domyślnie: 4096)")
    parser.add_argument("--summary", action="store_true", help="Wyświetl podsumowanie telemetryczne")
    parser.add_argument("--json", action="store_true", help="Zwróć wynik jako JSON wraz z telemetrią")
    args = parser.parse_args()

    user_prompt = args.prompt
    if not user_prompt:
        if not sys.stdin.isatty():
            user_prompt = sys.stdin.read()
        else:
            parser.print_help()
            sys.exit(1)

    try:
        response = query_qwen(
            prompt=user_prompt,
            task_type=args.task,
            temperature=args.temp,
            max_tokens=args.max_tokens
        )
        if args.json:
            print(json.dumps(response.to_dict(), ensure_ascii=False, indent=2))
        else:
            print(response)
            if args.summary:
                print("\n" + response.summary(), file=sys.stderr)
    except Exception as err:
        print(f"Błąd LM Studio: {err}", file=sys.stderr)
        sys.exit(1)
