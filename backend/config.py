import os
import shutil
import stat

import sys

def get_resource_path(relative_path: str) -> str:
    if hasattr(sys, '_MEIPASS'):
        return os.path.join(sys._MEIPASS, relative_path)
    return os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), relative_path)

def get_base_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BASE_DIR = get_base_dir()
FRONTEND_DIR = get_resource_path("frontend")

if getattr(sys, 'frozen', False):
    DATA_DIR = os.path.join(BASE_DIR, "data")
else:
    DATA_DIR = BASE_DIR

os.makedirs(DATA_DIR, exist_ok=True)

REPO_PATH = os.path.join(BASE_DIR, "repositories", "agentic-awesome-skills")
INDEX_PATH = os.path.join(REPO_PATH, "skills_index.json")
CLI_PATH = os.path.join(os.path.expanduser("~"), ".gemini", "antigravity-cli")
CLAUDE_PATH = os.path.join(os.path.expanduser("~"), ".claude", "skills")

REPOS_CONFIG_PATH = os.path.join(DATA_DIR, "repositories.json")
VERSIONS_CACHE_PATH = os.path.join(DATA_DIR, "versions_cache.json")
INSTALLED_META_PATH = os.path.join(DATA_DIR, "installed_metadata.json")
SNYK_SCAN_PATH = os.path.join(DATA_DIR, "snyk_scan.json")
SNYK_LOG_PATH = os.path.join(DATA_DIR, "snyk_scan.log")
REPOS_DIR = os.path.join(DATA_DIR, "cloned_repos")
os.makedirs(REPOS_DIR, exist_ok=True)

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

def get_high_level_group(cat):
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

def get_skill_categories(cat, name="", desc=""):
    """Returns a list of category labels for a skill based on its category, name, and description."""
    text = f"{cat} {name} {desc}".lower()
    matched = []
    for label, keywords in CATEGORY_MAP.items():
        if any(kw in text for kw in keywords):
            matched.append(label)
    return matched if matched else ["Inne / Nieskategoryzowane"]

def safe_remove(path):
    if not os.path.exists(path):
        return
    def remove_readonly(func, p, excinfo):
        try:
            os.chmod(p, stat.S_IWRITE)
            func(p)
        except Exception:
            pass
    if os.path.isdir(path):
        shutil.rmtree(path, onerror=remove_readonly)
    else:
        try:
            os.chmod(path, stat.S_IWRITE)
            os.remove(path)
        except Exception:
            try:
                os.remove(path)
            except Exception:
                pass

def get_high_level_group(cat):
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
