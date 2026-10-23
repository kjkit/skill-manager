"""
Narzędzie CLI dla Antigravity i użytkownika do uruchamiania poleceń na serwerze LM Studio.

Użycie:
  python scripts/ask_lms.py "Treść polecenia / user_prompt" \
      --target backend/sciezka/plik.py \
      --context backend/skills.py backend/config.py \
      --test "python -m unittest tests/test_plik.py"
"""

import argparse
import sys
from pathlib import Path

# Dodanie katalogu głównego i scripts do sys.path
sys.path.insert(0, str(Path(__file__).parent.parent))
sys.path.insert(0, str(Path(__file__).parent))

try:
    from scripts.lms_client import lms_task, call_lms, DEFAULT_MODEL, DEFAULT_TEMPERATURE, DEFAULT_MAX_TOKENS
except ImportError:
    from lms_client import lms_task, call_lms, DEFAULT_MODEL, DEFAULT_TEMPERATURE, DEFAULT_MAX_TOKENS


def main():
    parser = argparse.ArgumentParser(
        description="Generyczny interfejs do generowania kodu i samonaprawy za pomocą LM Studio dla AgentsSkillsManager"
    )
    parser.add_argument("prompt", type=str, help="Główny user_prompt z poleceniem dla modelu")
    parser.add_argument("--target", "-t", type=str, default=None, help="Ścieżka do docelowego pliku do utworzenia lub edycji")
    parser.add_argument("--context", "-c", nargs="*", default=None, help="Lista plików kontekstowych do dołączenia do promptu")
    parser.add_argument("--test", type=str, default=None, help="Polecenie testowe (np. 'python -m unittest tests/test_repo_bootstrap.py')")
    parser.add_argument("--max-retries", "-r", type=int, default=2, help="Liczba prób samonaprawy przy nieudanym teście")
    parser.add_argument("--system-prompt", "-s", type=str, default=None, help="Opcjonalny własny system_prompt")
    parser.add_argument("--model", "-m", type=str, default=DEFAULT_MODEL, help=f"Nazwa modelu w LM Studio (domyślnie: {DEFAULT_MODEL})")
    parser.add_argument("--task-type", type=str, default="code", help="Typ zadania (np. code, refactor, review, test)")
    parser.add_argument("--temperature", type=float, default=DEFAULT_TEMPERATURE, help=f"Temperatura generowania (domyślnie: {DEFAULT_TEMPERATURE})")
    parser.add_argument("--max-tokens", type=int, default=DEFAULT_MAX_TOKENS, help=f"Maksymalna liczba tokenów (domyślnie: {DEFAULT_MAX_TOKENS})")
    parser.add_argument("--no-project-context", action="store_true", help="Wyłącza automatyczne dołączanie kontekstu architektury do promptu")

    args = parser.parse_args()

    kwargs = {
        "user_prompt": args.prompt,
        "target_file": args.target,
        "context_files": args.context,
        "test_cmd": args.test,
        "include_project_context": not args.no_project_context,
        "max_retries": args.max_retries,
        "model": args.model,
        "task_type": args.task_type,
        "temperature": args.temperature,
        "max_tokens": args.max_tokens
    }
    if args.system_prompt:
        kwargs["system_prompt"] = args.system_prompt

    result = lms_task(**kwargs)

    if not args.target and result.get("code"):
        print("\nODPOWIEDŹ Z MODELU:")
        print("-" * 60)
        print(result["code"])
        print("-" * 60)

    print("\n" + "=" * 60)
    print(f"PODSUMOWANIE ZADANIA LMS:")
    print(f"Status: {'[SUKCES]' if result['success'] else '[BLAD]'}")
    print(f"Liczba prób: {result['attempts']}")
    if result['test_output']:
        print(f"Ostatni log testu:\n{result['test_output']}")
    print("=" * 60)

    if not result['success']:
        sys.exit(1)


if __name__ == "__main__":
    main()
