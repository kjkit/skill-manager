import os
import shutil
import stat

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO_PATH = os.path.join(BASE_DIR, "repositories", "agentic-awesome-skills")
INDEX_PATH = os.path.join(REPO_PATH, "skills_index.json")
CLI_PATH = os.path.join(os.path.expanduser("~"), ".gemini", "antigravity-cli")
CLAUDE_PATH = os.path.join(os.path.expanduser("~"), ".claude", "skills")
REPOS_CONFIG_PATH = os.path.join(BASE_DIR, "repositories.json")

DEV_CATS = ["development", "web-development", "backend", "frontend", "mobile", "framework", "code", "programming", "testing", "javascript", "granular-workflow-bundle"]
CLOUD_CATS = ["cloud", "devops", "kubernetes", "docker", "serverless", "infrastructure"]
AI_CATS = ["ai-ml", "ai-agents", "agentic", "data-science", "science", "math"]
SECURITY_CATS = ["security", "audit", "cyber", "penetration"]
BIZ_CATS = ["business", "marketing", "content", "copywriting", "seo", "sales", "crm"]
AUTO_CATS = ["automation", "workflow", "n8n", "zapier", "make", "integration"]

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
