"""
LMS Qwen2 Client Helper for AgentsSkillsManager
Allows delegating implementation tasks to the local LM Studio server running Qwen2.5-Coder.
API Endpoint: http://127.0.0.1:1234/v1/chat/completions
Model Identifier: qwen2.5-coder-7b-instruct
"""

import json
import urllib.request
import urllib.error
import sys
import os

if sys.stdout.encoding and sys.stdout.encoding.lower() != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

LMS_API_URL = os.environ.get("LMS_API_URL", "http://127.0.0.1:1234/v1/chat/completions")
MODEL_NAME = os.environ.get("LMS_MODEL", "qwen2.5-coder-7b-instruct")

def query_qwen(prompt: str, system_prompt: str = None, temperature: float = 0.2, max_tokens: int = 4096) -> str:
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    else:
        messages.append({
            "role": "system",
            "content": (
                "You are an expert software engineer implementing precise code changes for AgentsSkillsManager. "
                "Output only production-ready, clean code and exact instructions without conversational filler."
            )
        })
    messages.append({"role": "user", "content": prompt})

    payload = {
        "model": MODEL_NAME,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens
    }

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        LMS_API_URL,
        data=data,
        headers={"Content-Type": "application/json"}
    )

    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            if resp.status == 200:
                res_data = json.loads(resp.read().decode("utf-8"))
                return res_data["choices"][0]["message"]["content"]
            else:
                raise RuntimeError(f"LMS Server returned HTTP {resp.status}")
    except urllib.error.URLError as e:
        raise ConnectionError(f"Failed to connect to LMS server at {LMS_API_URL}: {e}")

if __name__ == "__main__":
    if len(sys.argv) > 1:
        user_prompt = " ".join(sys.argv[1:])
    else:
        user_prompt = sys.stdin.read()

    if not user_prompt.strip():
        print("Usage: python scripts/lms_client.py 'your prompt' OR piped input", file=sys.stderr)
        sys.exit(1)

    try:
        output = query_qwen(user_prompt)
        print(output)
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)
