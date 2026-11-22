from __future__ import annotations
import json
import os
import re
import shutil
import stat
import sys
import subprocess
import threading
from pathlib import Path
from typing import Any, List, Union

CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000) if sys.platform == "win32" else 0

def get_resource_path(relative_path: str) -> str:
    if hasattr(sys, "_MEIPASS"):
        return str(Path(sys._MEIPASS) / relative_path)
    return str(Path(__file__).resolve().parent.parent / relative_path)

def get_base_dir() -> str:
    if getattr(sys, "frozen", False):
        return str(Path(sys.executable).resolve().parent)
    return str(Path(__file__).resolve().parent.parent)

BASE_DIR = get_base_dir()
FRONTEND_DIR = get_resource_path("frontend")
DATA_DIR = BASE_DIR

Path(DATA_DIR).mkdir(parents=True, exist_ok=True)

REPO_PATH = str(Path(BASE_DIR) / "cloned_repos" / "agentic-awesome-skills")
INDEX_PATH = str(Path(REPO_PATH) / "skills_index.json")
CLI_PATH = str(Path.home() / ".gemini" / "antigravity-cli")
CLAUDE_PATH = str(Path.home() / ".claude" / "skills")

REPOS_CONFIG_PATH = str(Path(DATA_DIR) / "repositories.json")
VERSIONS_CACHE_PATH = str(Path(DATA_DIR) / "versions_cache.json")
STARS_CACHE_PATH = str(Path(DATA_DIR) / "stars_cache.json")
SNYK_SCAN_PATH = str(Path(DATA_DIR) / "snyk_scan.json")
SNYK_LOG_PATH = str(Path(DATA_DIR) / "snyk_scan.log")
REPOS_DIR = str(Path(DATA_DIR) / "cloned_repos")
Path(REPOS_DIR).mkdir(parents=True, exist_ok=True)

DEV_CATS = ["development", "web-development", "backend", "frontend", "mobile", "framework", "code", "programming", "testing", "javascript", "granular-workflow-bundle"]
CLOUD_CATS = ["cloud", "devops", "kubernetes", "docker", "serverless", "infrastructure"]
AI_CATS = ["ai-ml", "ai-agents", "agentic", "data-science", "science", "math"]
SECURITY_CATS = ["security", "audit", "cyber", "penetration"]
BIZ_CATS = ["business", "marketing", "content", "copywriting", "seo", "sales", "crm"]
AUTO_CATS = ["automation", "workflow", "n8n", "zapier", "make", "integration"]

CATEGORY_MAP = {
    "Programowanie": ["dev", "code", "test", "javascript", "typescript", "python", "framework", "backend", "programming", "granular", "review", "debug", "refactor", "api", "sdk", "library"],
    "Web & Frontend": ["web", "front", "html", "css", "react", "vue", "angular", "artifact", "landing", "website", "component", "responsive", "tailwind"],
    "AI & Agentowe": ["ai", "ml", "agent", "agentic", "llm", "skill", "mcp", "model", "prompt", "embedding", "rag", "gpt", "claude", "gemini"],
    "Dokumenty & Pliki": ["docx", "pdf", "pptx", "xlsx", "word", "excel", "document", "spreadsheet", "slide", "presentation", "file", "template", "report"],
    "Automatyzacja": ["auto", "workflow", "n8n", "zapier", "make", "integr", "builder", "pipeline", "cron", "trigger", "hook", "script"],
    "Komunikacja & Treści": ["comms", "internal", "communic", "content", "copy", "email", "newsletter", "blog", "post", "social", "slack", "message", "writing"],
    "Design & Wizualizacja": ["design", "theme", "style", "visual", "gif", "image", "graphic", "ui", "ux", "figma", "branding", "color", "animation"],
    "Analityka": ["analyt", "analiz", "architect", "system", "evaluat", "assess", "benchmark", "diagnos", "insight", "spec", "requir", "solution", "strategy", "busines", "technical", "research"],
    "DevOps & Chmura": ["cloud", "infra", "ops", "docker", "kubernetes", "ci", "cd", "deploy", "serverless", "terraform", "ansible", "pipeline", "monitor"],
    "Bezpieczeństwo": ["sec", "cyber", "penetr", "vuln", "snyk", "attack", "threat", "encrypt", "token", "auth", "permission"],
    "Dane & Nauka": ["data", "science", "math", "analytics", "statistic", "chart", "graph", "dataset", "query", "sql", "database"],
    "Biznes & Marketing": ["biz", "market", "sales", "seo", "crm", "lead", "campaign", "brand", "customer", "product", "revenue"],
}

def get_high_level_group(cat: str) -> str:
    cat_lower = cat.lower()
    if cat_lower in DEV_CATS or any(k in cat_lower for k in ["dev", "web", "front", "back", "test", "code"]):
        return "Programowanie & Web"
    elif cat_lower in CLOUD_CATS or any(k in cat_lower for k in ["cloud", "infra", "ops"]):
        return "Chmura & DevOps"
    elif cat_lower in AI_CATS or any(k in cat_lower for k in ["ai", "ml", "agent", "sci", "data"]):
        return "AI & Agentic Systems"
    elif cat_lower in SECURITY_CATS or any(k in cat_lower for k in ["sec", "audit"]):
        return "Bezpieczeństwo & Audyt"
    elif cat_lower in BIZ_CATS or any(k in cat_lower for k in ["biz", "market", "content", "sales", "seo"]):
        return "Biznes & Marketing"
    elif cat_lower in AUTO_CATS or any(k in cat_lower for k in ["auto", "workf", "integr"]):
        return "Automatyzacja & Workflows"
    else:
        return "Inne / Nieskategoryzowane"

def get_skill_categories(cat: str, name: str = "", desc: str = "") -> List[str]:
    """Returns a list of category labels for a skill based on its category, name, and description."""
    text = f"{cat} {name} {desc}".lower()
    matched = [label for label, keywords in CATEGORY_MAP.items() if any(kw in text for kw in keywords)]
    return matched if matched else ["Inne / Nieskategoryzowane"]

def safe_remove(path: Union[str, Path]) -> None:
    p = Path(path)
    if not p.exists():
        return
    def remove_readonly(func, file_path, excinfo):
        try:
            os.chmod(file_path, stat.S_IWRITE)
            func(file_path)
        except Exception:
            pass
    if p.is_dir():
        shutil.rmtree(p, onerror=remove_readonly)
    else:
        try:
            os.chmod(p, stat.S_IWRITE)
            p.unlink()
        except Exception:
            try:
                p.unlink()
            except Exception:
                pass


def sanitize_skill_name(name: str) -> str:
    """
    Sanityzuje nazwę skilla, odrzucając sekwencje Path Traversal ('..', '/', '\\')
    oraz znaki spoza bezpiecznego zestawu [a-zA-Z0-9._-].
    """
    if not name or not isinstance(name, str):
        raise ValueError("Invalid skill name: empty or non-string")
    stripped = name.strip()
    if "/" in stripped or "\\" in stripped or ".." in stripped or stripped in (".", ".."):
        raise ValueError(f"Unsafe skill name rejected: {name!r}")
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "", stripped)
    if not cleaned or cleaned != stripped:
        raise ValueError(f"Unsafe characters in skill name: {name!r}")
    return cleaned


def atomic_write_json(filepath: Union[str, Path], data: Any) -> None:
    """Zapisuje dane JSON w sposób w pełni atomowy (ochrona przed wyścigami wątków i ucięciem pliku)."""
    filepath_str = str(filepath)
    dir_name = os.path.dirname(os.path.abspath(filepath_str))
    os.makedirs(dir_name, exist_ok=True)
    tmp_path = os.path.join(dir_name, f".{os.path.basename(filepath_str)}.tmp.{os.getpid()}_{threading.get_ident()}")
    try:
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, filepath_str)
    except Exception:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass
        raise


def is_safe_subpath(target_path: Union[str, Path], allowed_roots: List[Union[str, Path]]) -> bool:
    """
    Weryfikuje, czy ścieżka docelowa po rozwiązaniu dowiązań symbolicznych (resolve)
    znajduje się wewnątrz jednego z dozwolonych katalogów bazowych (Path Containment).
    """
    try:
        resolved_target = Path(target_path).resolve()
        for root in allowed_roots:
            if not root:
                continue
            resolved_root = Path(root).resolve()
            if resolved_target == resolved_root:
                return True
            try:
                resolved_target.relative_to(resolved_root)
                return True
            except ValueError:
                continue
    except Exception:
        return False
    return False
