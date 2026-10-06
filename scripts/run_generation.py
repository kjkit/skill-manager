import sys
import subprocess
from pathlib import Path

def run_task(prompt: str, task: str = "code"):
    cmd = [sys.executable, "scripts/lms_client.py", prompt, "--task", task, "--summary"]
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if res.stdout:
        print(res.stdout)
    if res.stderr:
        print("ERR:", res.stderr, file=sys.stderr)
    return res.returncode

if __name__ == "__main__":
    if len(sys.argv) > 1:
        prompt_file = sys.argv[1]
        task = sys.argv[2] if len(sys.argv) > 2 else "code"
        text = Path(prompt_file).read_text(encoding="utf-8")
        sys.exit(run_task(text, task))
