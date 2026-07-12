import os
import json
import shutil
import uvicorn
import stat
import datetime
from fastapi import FastAPI, Query, HTTPException
from fastapi.responses import HTMLResponse
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Antigravity Skills Manager")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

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


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_PATH = os.path.join(BASE_DIR, "agentic-awesome-skills")
INDEX_PATH = os.path.join(REPO_PATH, "skills_index.json")
CLI_PATH = os.path.join(os.path.expanduser("~"), ".gemini", "antigravity-cli")
CLAUDE_PATH = os.path.join(os.path.expanduser("~"), ".claude", "skills")
REPOS_CONFIG_PATH = os.path.join(BASE_DIR, "repositories.json")

# Sub-categories mapping to high-level groups
DEV_CATS = ["development", "web-development", "backend", "frontend", "mobile", "framework", "code", "programming", "testing", "javascript", "granular-workflow-bundle"]
CLOUD_CATS = ["cloud", "devops", "kubernetes", "docker", "serverless", "infrastructure"]
AI_CATS = ["ai-ml", "ai-agents", "agentic", "data-science", "science", "math"]
SECURITY_CATS = ["security", "audit", "cyber", "penetration"]
BIZ_CATS = ["business", "marketing", "content", "copywriting", "seo", "sales", "crm"]
AUTO_CATS = ["automation", "workflow", "n8n", "zapier", "make", "integration"]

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

# Scan repository for skills
def scan_repo_skills(repo_path, repo_name):
    skills = []
    # Check for index first
    index_file = os.path.join(repo_path, "skills_index.json")
    if os.path.exists(index_file):
        try:
            with open(index_file, "r", encoding="utf-8") as f:
                items = json.load(f)
                for s in items:
                    s["repo_name"] = repo_name
                    s["abs_path"] = f"/explore/{repo_name}/{s['path']}"
                    if "name" in s and "path" in s:
                        skills.append(s)
            return skills
        except Exception as e:
            print(f"Error reading index file: {e}")
            
    # Fallback: scan recursively for SKILL.md
    for root, dirs, files in os.walk(repo_path):
        dirs[:] = [d for d in dirs if d not in ['.git', '.claude', '.gemini', 'node_modules', 'venv', '__pycache__']]
        if "SKILL.md" in files:
            skill_dir = root
            relative_path = os.path.relpath(skill_dir, repo_path).replace("\\", "/")
            skill_name = os.path.basename(skill_dir)
            
            description = ""
            skill_md_path = os.path.join(skill_dir, "SKILL.md")
            try:
                with open(skill_md_path, "r", encoding="utf-8") as f:
                    content = f.read(1000)
                    if content.startswith("---"):
                        parts = content.split("---", 2)
                        if len(parts) >= 3:
                            yaml_text = parts[1]
                            for line in yaml_text.split("\n"):
                                if line.startswith("description:") or line.startswith("summary:"):
                                    description = line.split(":", 1)[1].strip().strip('"').strip("'")
                                    break
                    if not description:
                        lines = [line.strip() for line in content.split("\n") if line.strip() and not line.startswith("#") and not line.startswith("---")]
                        if lines:
                            description = lines[0][:150]
            except Exception:
                description = "No description available."
                
            parent_dir = os.path.basename(os.path.dirname(skill_dir))
            category = parent_dir if parent_dir else "general"
            
            skills.append({
                "id": skill_name,
                "path": relative_path,
                "category": category,
                "name": skill_name,
                "description": description or f"Specialized skill playbooks for {skill_name}.",
                "source": "community",
                "repo_name": repo_name,
                "abs_path": f"/explore/{repo_name}/{relative_path}"
            })
    return skills

# Load and process skills data
def load_skills():
    all_skills = []
    
    # Load repositories configuration
    repos = []
    if os.path.exists(REPOS_CONFIG_PATH):
        try:
            with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                repos = json.load(f)
        except Exception:
            pass
            
    if not repos:
        repos = [{
            "name": "agentic-awesome-skills",
            "url": "https://github.com/sickn33/agentic-awesome-skills.git",
            "path": REPO_PATH,
            "is_default": True
        }]
        os.makedirs(BASE_DIR, exist_ok=True)
        with open(REPOS_CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(repos, f, indent=2, ensure_ascii=False)
            
    # Load cache of git versions
    cache_path = os.path.join(BASE_DIR, "versions_cache.json")
    versions_cache = {}
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                versions_cache = json.load(f)
        except Exception:
            pass
            
    cache_updated = False
    
    for repo in repos:
        repo_path = repo.get("path")
        repo_name = repo.get("name")
        if not os.path.exists(repo_path):
            continue
            
        repo_skills = scan_repo_skills(repo_path, repo_name)
        for s in repo_skills:
            s["group"] = get_high_level_group(s.get("category", "uncategorized"))
            
            cache_key = f"{repo_name}:{s['path']}"
            version = versions_cache.get(cache_key)
            if not version:
                if "date_added" in s:
                    version = s["date_added"]
                else:
                    try:
                        full_skill_path = os.path.join(repo_path, s["path"])
                        skill_md = os.path.join(full_skill_path, "SKILL.md")
                        target_path = skill_md if os.path.exists(skill_md) else full_skill_path
                        mtime = os.path.getmtime(target_path)
                        version = datetime.date.fromtimestamp(mtime).strftime("%Y-%m-%d")
                    except Exception:
                        version = "1.0.0"
                        
                versions_cache[cache_key] = version
                cache_updated = True
                
            s["version"] = version
            all_skills.append(s)
            
    if cache_updated:
        try:
            with open(cache_path, "w", encoding="utf-8") as f:
                json.dump(versions_cache, f, indent=2, ensure_ascii=False)
        except Exception:
            pass
            
    return all_skills

# API Endpoints
@app.get("/api/skills")
def api_get_skills():
    return load_skills()

@app.get("/api/installed")
def api_get_installed():
    gemini_sub = os.path.join(CLI_PATH, "skills")
    gemini_installed = []
    
    # Scan skills subfolder
    if os.path.exists(gemini_sub) and os.path.isdir(gemini_sub):
        for name in os.listdir(gemini_sub):
            full_path = os.path.join(gemini_sub, name)
            if os.path.isdir(full_path):
                gemini_installed.append(name)
                
    claude_installed = []
    # Scan Claude skills folder
    if os.path.exists(CLAUDE_PATH) and os.path.isdir(CLAUDE_PATH):
        for name in os.listdir(CLAUDE_PATH):
            full_path = os.path.join(CLAUDE_PATH, name)
            if os.path.isdir(full_path):
                claude_installed.append(name)
                
    return {
        "gemini": gemini_installed,
        "claude": claude_installed
    }

@app.post("/api/install")
def api_install_skill(name: str = Query(...), path: str = Query(...), repo_name: str = Query("agentic-awesome-skills"), targets: str = Query("gemini,claude")):
    # Resolve repository path
    repos = []
    if os.path.exists(REPOS_CONFIG_PATH):
        try:
            with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                repos = json.load(f)
        except Exception:
            pass
            
    repo_path = REPO_PATH
    for r in repos:
        if r.get("name") == repo_name:
            repo_path = r.get("path")
            break
            
    src = os.path.join(repo_path, path)
    dest_skills = os.path.join(CLI_PATH, "skills", name)
    dest_claude = os.path.join(CLAUDE_PATH, name)
    dest_legacy = os.path.join(CLI_PATH, name)
    
    if not os.path.exists(src):
        raise HTTPException(status_code=404, detail=f"Source skill folder not found: {src}")
        
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    
    try:
        # Clean up legacy folders in root CLI_PATH if they exist
        if os.path.exists(dest_legacy):
            safe_remove(dest_legacy)
            
        if "gemini" in target_list:
            os.makedirs(os.path.join(CLI_PATH, "skills"), exist_ok=True)
            if os.path.exists(dest_skills):
                safe_remove(dest_skills)
            shutil.copytree(src, dest_skills)
            
        if "claude" in target_list:
            os.makedirs(CLAUDE_PATH, exist_ok=True)
            if os.path.exists(dest_claude):
                safe_remove(dest_claude)
            shutil.copytree(src, dest_claude)
            
        # Save version metadata
        meta_path = os.path.join(CLI_PATH, "installed_metadata.json")
        meta = {}
        if os.path.exists(meta_path):
            try:
                with open(meta_path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
            except Exception:
                pass
                
        version = "unknown"
        cache_path = os.path.join(BASE_DIR, "versions_cache.json")
        if os.path.exists(cache_path):
            try:
                with open(cache_path, "r", encoding="utf-8") as f:
                    cache = json.load(f)
                    version = cache.get(f"{repo_name}:{path}", "unknown")
            except Exception:
                pass
                
        if version == "unknown":
            try:
                import subprocess
                res = subprocess.run(
                    ["git", "log", "-1", "--format=%h", "--", path],
                    cwd=repo_path, capture_output=True, text=True, check=True
                )
                if res.stdout.strip():
                    version = res.stdout.strip()
            except Exception:
                try:
                    mtime = os.path.getmtime(src)
                    version = datetime.date.fromtimestamp(mtime).strftime("%Y-%m-%d")
                except Exception:
                    version = "1.0.0"
                    
        # Update metadata targets
        existing_meta = meta.get(name, {})
        existing_targets = existing_meta.get("targets", [])
        combined_targets = list(set(existing_targets + target_list))
        
        meta[name] = {
            "version": version,
            "repo_name": repo_name,
            "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "targets": combined_targets
        }
        
        try:
            with open(meta_path, "w", encoding="utf-8") as f:
                json.dump(meta, f, indent=2, ensure_ascii=False)
        except Exception:
            pass
            
        return {"status": "success", "message": f"Skill '{name}' installed successfully."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/uninstall")
def api_uninstall_skill(name: str = Query(...), targets: str = Query("gemini,claude")):
    dest_skills = os.path.join(CLI_PATH, "skills", name)
    dest_claude = os.path.join(CLAUDE_PATH, name)
    dest_legacy = os.path.join(CLI_PATH, name)
    
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    
    try:
        # Always clean up legacy folders in root CLI_PATH if they exist
        if os.path.exists(dest_legacy):
            safe_remove(dest_legacy)
            
        if "gemini" in target_list:
            if os.path.exists(dest_skills):
                safe_remove(dest_skills)
        if "claude" in target_list:
            if os.path.exists(dest_claude):
                safe_remove(dest_claude)
            
        # Remove from metadata
        meta_path = os.path.join(CLI_PATH, "installed_metadata.json")
        if os.path.exists(meta_path):
            try:
                with open(meta_path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                if name in meta:
                    old_targets = meta[name].get("targets", ["gemini", "claude"])
                    new_targets = [t for t in old_targets if t not in target_list]
                    if not new_targets:
                        del meta[name]
                    else:
                        meta[name]["targets"] = new_targets
                with open(meta_path, "w", encoding="utf-8") as f:
                    json.dump(meta, f, indent=2, ensure_ascii=False)
            except Exception:
                pass
                
        return {"status": "success", "message": f"Skill '{name}' uninstalled successfully from selected targets."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/repositories")
def api_get_repositories():
    repos = []
    if os.path.exists(REPOS_CONFIG_PATH):
        try:
            with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                repos = json.load(f)
        except Exception:
            pass
    if not repos:
        repos = [{
            "name": "agentic-awesome-skills",
            "url": "https://github.com/sickn33/agentic-awesome-skills.git",
            "path": REPO_PATH,
            "is_default": True
        }]
    return repos

@app.post("/api/repositories/add")
def api_add_repository(url: str = Query(...), name: str = Query(None)):
    if not name:
        name = url.split("/")[-1].replace(".git", "")
        
    name = "".join([c for c in name if c.isalnum() or c in ["-", "_"]])
    
    repo_dest = os.path.join(BASE_DIR, "repositories", name)
    if os.path.exists(repo_dest):
        raise HTTPException(status_code=400, detail=f"Repository folder '{name}' already exists.")
        
    os.makedirs(os.path.join(BASE_DIR, "repositories"), exist_ok=True)
    
    import subprocess
    try:
        subprocess.run(["git", "clone", url, repo_dest], check=True, capture_output=True)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Git clone failed: {str(e)}")
        
    repos = []
    if os.path.exists(REPOS_CONFIG_PATH):
        try:
            with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                repos = json.load(f)
        except Exception:
            pass
            
    for r in repos:
        if r.get("url") == url or r.get("name") == name:
            raise HTTPException(status_code=400, detail="Repository already registered.")
            
    repos.append({
        "name": name,
        "url": url,
        "path": repo_dest
    })
    
    with open(REPOS_CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(repos, f, indent=2, ensure_ascii=False)
        
    # Trigger refresh cache for this repo
    return {"status": "success", "message": f"Repository '{name}' added successfully."}

@app.post("/api/repositories/remove")
def api_remove_repository(name: str = Query(...)):
    repos = []
    if os.path.exists(REPOS_CONFIG_PATH):
        try:
            with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                repos = json.load(f)
        except Exception:
            pass
            
    new_repos = [r for r in repos if r.get("name") != name]
    if len(new_repos) == len(repos):
        raise HTTPException(status_code=404, detail="Repository not found.")
        
    for r in repos:
        if r.get("name") == name:
            if not r.get("is_default"):
                safe_remove(r.get("path"))
            break
            
    with open(REPOS_CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(new_repos, f, indent=2, ensure_ascii=False)
        
    return {"status": "success", "message": f"Repository '{name}' removed."}

@app.post("/api/repositories/update")
def api_update_repository(name: str = Query(...)):
    repos = []
    if os.path.exists(REPOS_CONFIG_PATH):
        try:
            with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                repos = json.load(f)
        except Exception:
            pass
            
    if not repos:
        repos = [{
            "name": "agentic-awesome-skills",
            "url": "https://github.com/sickn33/agentic-awesome-skills.git",
            "path": REPO_PATH,
            "is_default": True
        }]
        
    repo = None
    for r in repos:
        if r.get("name") == name:
            repo = r
            break
            
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")
        
    repo_path = repo.get("path")
    if not os.path.exists(repo_path):
        raise HTTPException(status_code=404, detail="Repository directory not found")
        
    try:
        # Check if it's a git repo by looking for .git folder
        if os.path.exists(os.path.join(repo_path, ".git")):
            import subprocess
            res = subprocess.run(["git", "pull"], cwd=repo_path, capture_output=True, text=True, check=True)
            output_msg = res.stdout.strip()
        else:
            output_msg = "Repository is not a git repo, no git pull executed."
        
        # Clear versions cache for this repo in versions_cache.json
        cache_path = os.path.join(BASE_DIR, "versions_cache.json")
        if os.path.exists(cache_path):
            try:
                with open(cache_path, "r", encoding="utf-8") as f:
                    cache = json.load(f)
                prefix = f"{name}:"
                keys_to_remove = [k for k in cache.keys() if k.startswith(prefix)]
                for k in keys_to_remove:
                    del cache[k]
                with open(cache_path, "w", encoding="utf-8") as f:
                    json.dump(cache, f, indent=2, ensure_ascii=False)
            except Exception:
                pass
                
        return {"status": "success", "message": "Repository updated successfully", "output": output_msg}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Git pull failed: {str(e)}")

@app.get("/api/installed-meta")
def api_get_installed_meta():
    meta_path = os.path.join(CLI_PATH, "installed_metadata.json")
    if os.path.exists(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}

# API Compatibility & Helper routes
@app.get("/status")
@app.get("/api/status")
def get_status():
    return {"status": "ok"}

@app.get("/installed-skills")
def get_installed_skills_legacy():
    installed = api_get_installed()["installed"]
    return {"status": "success", "installed": installed}

@app.get("/install")
@app.post("/install")
@app.get("/api/install")
@app.post("/api/install")
def api_install_skill_compat(name: str = Query(...), path: str = Query(...), repo_name: str = Query("agentic-awesome-skills")):
    return api_install_skill(name, path, repo_name)

@app.get("/uninstall")
@app.post("/uninstall")
@app.get("/api/uninstall")
@app.post("/api/uninstall")
def api_uninstall_skill_compat(name: str = Query(...)):
    return api_uninstall_skill(name)

@app.get("/api/open-folder")
def api_open_folder(path: str = Query(...)):
    repos = []
    if os.path.exists(REPOS_CONFIG_PATH):
        try:
            with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                repos = json.load(f)
        except Exception:
            pass
            
    repo_path = REPO_PATH
    relative_path = path
    parts = path.strip("/").split("/") if path.strip("/") else []
    if parts:
        first_part = parts[0]
        for r in repos:
            if r.get("name") == first_part:
                repo_path = r.get("path")
                relative_path = "/".join(parts[1:])
                break
                
    abs_repo = os.path.abspath(repo_path)
    full_path = os.path.abspath(os.path.join(repo_path, relative_path))
    
    if not full_path.startswith(abs_repo):
        raise HTTPException(status_code=403, detail="Dostęp zabroniony")
        
    if not os.path.exists(full_path):
        raise HTTPException(status_code=404, detail="Ścieżka nie istnieje")
        
    try:
        if os.path.isdir(full_path):
            os.startfile(full_path)
        else:
            os.startfile(os.path.dirname(full_path))
        return {"status": "success"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

def format_size(size_bytes):
    if size_bytes == 0:
        return "-"
    for unit in ['B', 'KB', 'MB', 'GB']:
        if size_bytes < 1024.0:
            return f"{size_bytes:.1f} {unit}"
        size_bytes /= 1024.0
    return f"{size_bytes:.1f} GB"

def render_directory_html(path, items, is_empty):
    breadcrumbs_html = '<a href="/explore/">Root</a>'
    accumulated = ""
    parts = path.strip("/").split("/") if path.strip("/") else []
    for part in parts:
        accumulated += f"/{part}"
        breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <a href="/explore{accumulated}">{part}</a>'

    items_rows = ""
    if is_empty:
        items_rows = '<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 40px;">Ten folder jest pusty.</td></tr>'
    else:
        for item in items:
            size_str = format_size(item["size"]) if not item["is_dir"] else "Folder"
            icon = (
                '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#a78bfa" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 10px; display: inline-block; vertical-align: middle;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>'
                if item["is_dir"]
                else '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 10px; display: inline-block; vertical-align: middle;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>'
            )
            items_rows += f"""
            <tr onclick="window.location.href=\'{item["url"]}\'" style="cursor: pointer;">
                <td>{icon}<span style="vertical-align: middle;">{item["name"]}</span></td>
                <td style="color: var(--text-secondary);">{size_str}</td>
                <td style="color: var(--text-muted);">{item["mod_time"]}</td>
            </tr>
            """

    html = f"""<!DOCTYPE html>
<html lang="pl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Eksplorator Umiejętności - {path or "Główny katalog"}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <style>
        :root {{
            --bg-base: #06050b;
            --bg-surface: rgba(255, 255, 255, 0.02);
            --bg-surface-hover: rgba(255, 255, 255, 0.04);
            --border-color: rgba(255, 255, 255, 0.06);
            --border-color-glow: rgba(139, 92, 246, 0.4);
            --text-primary: #f8fafc;
            --text-secondary: #94a3b8;
            --text-muted: #64748b;
            --primary: #8b5cf6;
            --primary-gradient: linear-gradient(135deg, #8b5cf6, #3b82f6);
            --font-display: 'Outfit', sans-serif;
            --font-body: 'Plus Jakarta Sans', sans-serif;
        }}

        * {{
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
        }}

        body {{
            background-color: var(--bg-base);
            color: var(--text-primary);
            font-family: var(--font-body);
            min-height: 100vh;
            background-image: 
                radial-gradient(circle at 5% 15%, rgba(139, 92, 246, 0.04) 0%, transparent 40%),
                radial-gradient(circle at 95% 85%, rgba(59, 130, 246, 0.04) 0%, transparent 40%);
            padding: 40px;
        }}

        .container {{
            max-width: 1200px;
            margin: 0 auto;
        }}

        .back-link {{
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: var(--text-secondary);
            text-decoration: none;
            font-size: 0.9rem;
            font-weight: 500;
            margin-bottom: 20px;
        }}

        .back-link:hover {{
            color: #fff;
        }}

        .header {{
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 30px;
            gap: 20px;
            flex-wrap: wrap;
        }}

        .title-section {{
            display: flex;
            flex-direction: column;
            gap: 8px;
        }}

        .breadcrumbs {{
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 0.9rem;
            color: var(--text-secondary);
            flex-wrap: wrap;
        }}

        .breadcrumbs a {{
            color: var(--primary);
            text-decoration: none;
            font-weight: 600;
        }}

        .breadcrumbs a:hover {{
            text-decoration: underline;
        }}

        h1 {{
            font-family: var(--font-display);
            font-size: 2rem;
            font-weight: 800;
            background: linear-gradient(to right, #fff, #94a3b8);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }}

        .btn {{
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            color: #fff;
            padding: 10px 20px;
            border-radius: 12px;
            font-size: 0.9rem;
            font-weight: 600;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            text-decoration: none;
        }}

        .btn:hover {{
            background: var(--bg-surface-hover);
            border-color: rgba(255, 255, 255, 0.15);
        }}

        .btn:disabled {{
            opacity: 0.5;
            cursor: not-allowed;
        }}

        .explorer-card {{
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            border-radius: 20px;
            overflow: hidden;
            backdrop-filter: blur(10px);
        }}

        .file-list {{
            width: 100%;
            border-collapse: collapse;
            text-align: left;
        }}

        .file-list th, .file-list td {{
            padding: 16px 24px;
            border-bottom: 1px solid var(--border-color);
        }}

        .file-list th {{
            color: var(--text-muted);
            font-size: 0.75rem;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            font-weight: 700;
            background: rgba(255, 255, 255, 0.01);
        }}

        .file-list tr:last-child td {{
            border-bottom: none;
        }}

        .file-list tbody tr:hover td {{
            background: var(--bg-surface-hover);
            color: #fff;
        }}

        @media (max-width: 768px) {{
            body {{
                padding: 20px;
            }}
            .header {{
                flex-direction: column;
                align-items: flex-start;
            }}
        }}
    </style>
</head>
<body>
    <div class="container">
        <a href="/" onclick="window.close(); setTimeout(() => {{ window.location.href = '/'; }}, 100); return false;" class="back-link">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
            Powrót do Katalogu
        </a>
        <div class="header">
            <div class="title-section">
                <div class="breadcrumbs">
                    {breadcrumbs_html}
                </div>
                <h1>{os.path.basename(path) if path else "Główny katalog"}</h1>
            </div>
            <div>
                <button id="open-explorer-btn" class="btn" onclick="openInExplorer()">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="22" height="8" rx="2" ry="2"></rect><rect x="2" y="14" width="22" height="8" rx="2" ry="2"></rect><line x1="6" y1="6" x2="6.01" y2="6"></line><line x1="6" y1="18" x2="6.01" y2="18"></line></svg>
                    Otwórz w Eksploratorze Windows
                </button>
            </div>
        </div>

        <div class="explorer-card">
            <table class="file-list">
                <thead>
                    <tr>
                        <th>Nazwa</th>
                        <th>Rozmiar</th>
                        <th>Ostatnia modyfikacja</th>
                    </tr>
                </thead>
                <tbody>
                    {items_rows}
                </tbody>
            </table>
        </div>
    </div>

    <script>
        const currentPath = {json.dumps(path)};
        async function openInExplorer() {{
            const btn = document.getElementById('open-explorer-btn');
            const originalText = btn.innerHTML;
            btn.innerHTML = 'Otwieranie...';
            btn.disabled = true;
            try {{
                const res = await fetch(`/api/open-folder?path=${{encodeURIComponent(currentPath)}}`);
                const data = await res.json();
                if (data.status === 'success') {{
                    btn.innerHTML = '🟢 Otwarto!';
                    setTimeout(() => {{
                        btn.innerHTML = originalText;
                        btn.disabled = false;
                    }}, 1500);
                }} else {{
                    throw new Error(data.detail || "Błąd");
                }}
            }} catch (err) {{
                btn.innerHTML = '🔴 Błąd!';
                alert("Nie udało się otworzyć folderu: " + err.message);
                setTimeout(() => {{
                    btn.innerHTML = originalText;
                    btn.disabled = false;
                }}, 2000);
            }}
        }}
    </script>
</body>
</html>
"""
    return html

def render_file_html(path, size_str, mod_time, content_escaped):
    breadcrumbs_html = '<a href="/explore/">Root</a>'
    accumulated = ""
    parts = path.strip("/").split("/") if path.strip("/") else []
    for part in parts:
        accumulated += f"/{part}"
        if part == parts[-1]:
            breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <span style="color: var(--text-primary); font-weight: 500;">{part}</span>'
        else:
            breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <a href="/explore{accumulated}">{part}</a>'

    parent_path = "/".join(parts[:-1])

    html = f"""<!DOCTYPE html>
<html lang="pl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Podgląd pliku - {parts[-1]}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&family=Plus+Jakarta+Sans:wght@300;400;500;600;700&family=Fira+Code:wght@400;500&display=swap" rel="stylesheet">
    <style>
        :root {{
            --bg-base: #06050b;
            --bg-surface: rgba(255, 255, 255, 0.02);
            --bg-surface-hover: rgba(255, 255, 255, 0.04);
            --border-color: rgba(255, 255, 255, 0.06);
            --border-color-glow: rgba(139, 92, 246, 0.4);
            --text-primary: #f8fafc;
            --text-secondary: #94a3b8;
            --text-muted: #64748b;
            --primary: #8b5cf6;
            --primary-gradient: linear-gradient(135deg, #8b5cf6, #3b82f6);
            --font-display: 'Outfit', sans-serif;
            --font-body: 'Plus Jakarta Sans', sans-serif;
            --font-mono: 'Fira Code', monospace;
        }}

        * {{
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }}

        body {{
            background-color: var(--bg-base);
            color: var(--text-primary);
            font-family: var(--font-body);
            min-height: 100vh;
            background-image: 
                radial-gradient(circle at 5% 15%, rgba(139, 92, 246, 0.04) 0%, transparent 40%),
                radial-gradient(circle at 95% 85%, rgba(59, 130, 246, 0.04) 0%, transparent 40%);
            padding: 40px;
        }}

        .container {{
            max-width: 1200px;
            margin: 0 auto;
        }}

        .back-link {{
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: var(--text-secondary);
            text-decoration: none;
            font-size: 0.9rem;
            font-weight: 500;
            margin-bottom: 20px;
            transition: all 0.25s;
        }}

        .back-link:hover {{
            color: #fff;
            transform: translateX(-2px);
        }}

        .header {{
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 24px;
            gap: 20px;
            flex-wrap: wrap;
        }}

        .title-section {{
            display: flex;
            flex-direction: column;
            gap: 8px;
        }}

        .breadcrumbs {{
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 0.9rem;
            color: var(--text-secondary);
            flex-wrap: wrap;
        }}

        .breadcrumbs a {{
            color: var(--primary);
            text-decoration: none;
            font-weight: 600;
        }}

        .breadcrumbs a:hover {{
            text-decoration: underline;
        }}

        h1 {{
            font-family: var(--font-display);
            font-size: 2rem;
            font-weight: 800;
            background: linear-gradient(to right, #fff, #94a3b8);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }}

        .actions {{
            display: flex;
            gap: 12px;
        }}

        .btn {{
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            color: #fff;
            padding: 10px 20px;
            border-radius: 12px;
            font-size: 0.9rem;
            font-weight: 600;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            text-decoration: none;
            transition: all 0.25s;
        }}

        .btn:hover {{
            background: var(--bg-surface-hover);
            border-color: rgba(255, 255, 255, 0.15);
        }}

        .btn:disabled {{
            opacity: 0.5;
            cursor: not-allowed;
        }}

        .metadata-bar {{
            display: flex;
            gap: 20px;
            font-size: 0.85rem;
            color: var(--text-muted);
            margin-bottom: 20px;
            padding: 12px 20px;
            background: rgba(255, 255, 255, 0.01);
            border: 1px solid var(--border-color);
            border-radius: 10px;
        }}

        .metadata-item span {{
            color: var(--text-secondary);
            font-weight: 500;
        }}

        .file-viewer-card {{
            background: rgba(0, 0, 0, 0.25);
            border: 1px solid var(--border-color);
            border-radius: 20px;
            overflow: hidden;
            backdrop-filter: blur(10px);
        }}

        .file-viewer-header {{
            background: rgba(255, 255, 255, 0.02);
            padding: 12px 24px;
            border-bottom: 1px solid var(--border-color);
            display: flex;
            justify-content: space-between;
            align-items: center;
        }}

        .file-viewer-title {{
            font-size: 0.85rem;
            color: var(--text-secondary);
            font-family: var(--font-mono);
        }}

        .file-viewer-body {{
            padding: 24px;
            overflow-x: auto;
            max-height: 70vh;
            background: #020105;
        }}

        .file-code {{
            font-family: var(--font-mono);
            font-size: 0.9rem;
            line-height: 1.6;
            color: #cbd5e1;
            white-space: pre;
        }}

        @media (max-width: 768px) {{
            body {{
                padding: 20px;
            }}
            .header {{
                flex-direction: column;
                align-items: flex-start;
            }}
        }}
    </style>
</head>
<body>
    <div class="container">
        <a href="/explore/{parent_path}" class="back-link">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
            Powrót do folderu
        </a>
        <div class="header">
            <div class="title-section">
                <div class="breadcrumbs">
                    {breadcrumbs_html}
                </div>
                <h1>{parts[-1]}</h1>
            </div>
            <div class="actions">
                <button id="copy-btn" class="btn" onclick="copyContent()">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    Kopiuj zawartość
                </button>
                <button id="open-folder-btn" class="btn" onclick="openContainingFolder()">
                    Otwórz folder pliku
                </button>
            </div>
        </div>

        <div class="metadata-bar">
            <div class="metadata-item">Rozmiar: <span>{size_str}</span></div>
            <div class="metadata-item">Modyfikacja: <span>{mod_time}</span></div>
        </div>

        <div class="file-viewer-card">
            <div class="file-viewer-header">
                <div class="file-viewer-title">{parts[-1]}</div>
            </div>
            <div class="file-viewer-body">
                <pre class="file-code" id="code-content">{content_escaped}</pre>
            </div>
        </div>
    </div>

    <script>
        const parentPath = {json.dumps(parent_path)};
        async function openContainingFolder() {{
            const btn = document.getElementById('open-folder-btn');
            const originalText = btn.innerHTML;
            btn.innerHTML = 'Otwieranie...';
            btn.disabled = true;
            try {{
                const res = await fetch(`/api/open-folder?path=${{encodeURIComponent(parentPath)}}`);
                const data = await res.json();
                if (data.status === 'success') {{
                    btn.innerHTML = '🟢 Otwarto!';
                    setTimeout(() => {{
                        btn.innerHTML = originalText;
                        btn.disabled = false;
                    }}, 1500);
                }} else {{
                    throw new Error(data.detail || "Błąd");
                }}
            }} catch (err) {{
                btn.innerHTML = '🔴 Błąd!';
                alert("Nie udało się otworzyć folderu: " + err.message);
                setTimeout(() => {{
                    btn.innerHTML = originalText;
                    btn.disabled = false;
                }}, 2000);
            }}
        }}

        function copyContent() {{
            const code = document.getElementById('code-content').textContent;
            navigator.clipboard.writeText(code).then(() => {{
                const btn = document.getElementById('copy-btn');
                const originalHTML = btn.innerHTML;
                btn.innerHTML = '🟢 Skopiowano!';
                setTimeout(() => {{
                    btn.innerHTML = originalHTML;
                }}, 1500);
            }}).catch(err => {{
                alert("Kopiowanie nie powiodło się: " + err);
            }});
        }}
    </script>
</body>
</html>
"""
    return html

@app.get("/explore", response_class=HTMLResponse)
@app.get("/explore/", response_class=HTMLResponse)
@app.get("/explore/{path:path}", response_class=HTMLResponse)
def explore_path(path: str = ""):
    repos = []
    if os.path.exists(REPOS_CONFIG_PATH):
        try:
            with open(REPOS_CONFIG_PATH, "r", encoding="utf-8") as f:
                repos = json.load(f)
        except Exception:
            pass
            
    repo_name = "agentic-awesome-skills"
    repo_path = REPO_PATH
    relative_path = path
    
    parts = path.strip("/").split("/") if path.strip("/") else []
    if parts:
        first_part = parts[0]
        for r in repos:
            if r.get("name") == first_part:
                repo_name = r.get("name")
                repo_path = r.get("path")
                relative_path = "/".join(parts[1:])
                break
                
    abs_repo = os.path.abspath(repo_path)
    full_path = os.path.abspath(os.path.join(repo_path, relative_path))
    
    if not full_path.startswith(abs_repo):
        raise HTTPException(status_code=403, detail="Dostęp zabroniony")
        
    if not os.path.exists(full_path):
        raise HTTPException(status_code=404, detail="Ścieżka nie istnieje")
        
    is_dir = os.path.isdir(full_path)
    
    if is_dir:
        items = []
        try:
            for entry in os.scandir(full_path):
                if entry.name.startswith('.'):
                    continue
                stat_info = entry.stat()
                mod_time = datetime.datetime.fromtimestamp(stat_info.st_mtime).strftime('%Y-%m-%d %H:%M:%S')
                is_sub_dir = entry.is_dir()
                size = stat_info.st_size if not is_sub_dir else 0
                
                url_path = f"{path.strip('/')}/{entry.name}" if path else entry.name
                items.append({
                    "name": entry.name,
                    "is_dir": is_sub_dir,
                    "size": size,
                    "mod_time": mod_time,
                    "url": f"/explore/{url_path}"
                })
            items.sort(key=lambda x: (not x["is_dir"], x["name"].lower()))
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Błąd odczytu katalogu: {str(e)}")
            
        return render_directory_html(path, items, len(items) == 0)
    else:
        try:
            with open(full_path, "r", encoding="utf-8", errors="replace") as f:
                content = f.read()
            size_str = format_size(os.path.getsize(full_path))
            mod_time = datetime.datetime.fromtimestamp(os.path.getmtime(full_path)).strftime('%Y-%m-%d %H:%M:%S')
            
            # Simple escape for HTML safety in file viewer
            escaped_content = content.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            return render_file_html(path, size_str, mod_time, escaped_content)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Błąd odczytu pliku: {str(e)}")

# Frontend HTML UI Page
@app.get("/", response_class=HTMLResponse)
def get_index():
    html_content = """<!DOCTYPE html>
<html lang="pl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Katalog Wszystkich Umiejętności - Antigravity Manager</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg-base: #06050b;
            --bg-surface: rgba(255, 255, 255, 0.02);
            --bg-surface-hover: rgba(255, 255, 255, 0.04);
            --border-color: rgba(255, 255, 255, 0.06);
            --border-color-glow: rgba(139, 92, 246, 0.4);
            --text-primary: #f8fafc;
            --text-secondary: #94a3b8;
            --text-muted: #64748b;
            --primary: #8b5cf6;
            --primary-gradient: linear-gradient(135deg, #8b5cf6, #3b82f6);
            --font-display: 'Outfit', sans-serif;
            --font-body: 'Plus Jakarta Sans', sans-serif;
            --glow-color: rgba(139, 92, 246, 0.12);
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }

        body {
            background-color: var(--bg-base);
            color: var(--text-primary);
            font-family: var(--font-body);
            min-height: 100vh;
            overflow-x: hidden;
            background-image: 
                radial-gradient(circle at 5% 15%, rgba(139, 92, 246, 0.04) 0%, transparent 35%),
                radial-gradient(circle at 95% 85%, rgba(59, 130, 246, 0.04) 0%, transparent 35%);
            padding-bottom: 80px;
        }

        header {
            max-width: 1400px;
            margin: 0 auto;
            padding: 50px 40px 20px 40px;
        }

        .logo-area {
            display: flex;
            align-items: center;
            gap: 12px;
            margin-bottom: 16px;
        }

        .logo-badge {
            background: var(--primary-gradient);
            color: white;
            font-weight: 800;
            padding: 5px 12px;
            border-radius: 10px;
            font-size: 0.85rem;
            letter-spacing: 0.05em;
            font-family: var(--font-display);
            box-shadow: 0 4px 15px rgba(139, 92, 246, 0.25);
        }

        h1 {
            font-family: var(--font-display);
            font-size: 2.6rem;
            font-weight: 800;
            letter-spacing: -0.02em;
            background: linear-gradient(to right, #fff, #94a3b8);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            margin-bottom: 10px;
        }

        .subtitle {
            color: var(--text-secondary);
            font-size: 1.05rem;
            max-width: 800px;
            line-height: 1.6;
        }

        .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
            gap: 16px;
            margin: 30px 0;
        }

        .stat-card {
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            border-radius: 16px;
            padding: 18px;
            backdrop-filter: blur(10px);
            position: relative;
            overflow: hidden;
        }

        .stat-card::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 3px;
            background: var(--primary-gradient);
        }

        .stat-val {
            font-family: var(--font-display);
            font-size: 1.8rem;
            font-weight: 800;
            margin-bottom: 2px;
            color: #fff;
        }

        .stat-lbl {
            color: var(--text-muted);
            font-size: 0.75rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }

        .controls-wrapper {
            display: flex;
            flex-direction: column;
            gap: 20px;
            margin-bottom: 40px;
        }

        .search-container {
            position: relative;
            width: 100%;
        }

        .search-input {
            width: 100%;
            background: rgba(255, 255, 255, 0.01);
            border: 1px solid var(--border-color);
            border-radius: 14px;
            padding: 16px 20px 16px 50px;
            color: #fff;
            font-family: var(--font-body);
            font-size: 1rem;
            outline: none;
            backdrop-filter: blur(10px);
        }

        .search-input:focus {
            border-color: rgba(139, 92, 246, 0.5);
            box-shadow: 0 0 20px rgba(139, 92, 246, 0.08);
        }

        .search-icon {
            position: absolute;
            left: 18px;
            top: 50%;
            transform: translateY(-50%);
            color: var(--text-muted);
        }

        .search-clear-btn {
            position: absolute;
            right: 18px;
            top: 50%;
            transform: translateY(-50%);
            background: none;
            border: none;
            color: var(--text-muted);
            cursor: pointer;
            display: none;
            align-items: center;
            justify-content: center;
            padding: 4px;
            border-radius: 50%;
            transition: all 0.2s;
        }

        .search-clear-btn:hover {
            color: #fff;
            background: rgba(255, 255, 255, 0.08);
        }

        .search-clear-btn svg {
            display: block;
        }

        .search-results-info {
            font-size: 0.9rem;
            color: var(--text-secondary);
            font-weight: 500;
            padding-left: 4px;
            margin-top: -8px;
            display: flex;
            align-items: center;
            gap: 6px;
        }

        .search-results-badge {
            background: rgba(139, 92, 246, 0.15);
            color: var(--primary);
            padding: 2px 8px;
            border-radius: 20px;
            font-size: 0.75rem;
            font-weight: 700;
        }

        .filter-tabs {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
        }

        .filter-btn {
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            color: var(--text-secondary);
            padding: 8px 16px;
            border-radius: 20px;
            font-weight: 500;
            font-size: 0.85rem;
            cursor: pointer;
            backdrop-filter: blur(5px);
        }

        .filter-btn:hover {
            background: var(--bg-surface-hover);
            color: #fff;
        }

        .filter-btn.active {
            background: var(--primary-gradient);
            border-color: transparent;
            color: white;
            box-shadow: 0 4px 12px rgba(139, 92, 246, 0.2);
        }

        .status-tabs {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            margin-top: 12px;
            align-items: center;
        }

        .status-btn {
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            color: var(--text-secondary);
            padding: 6px 14px;
            border-radius: 20px;
            font-weight: 500;
            font-size: 0.8rem;
            cursor: pointer;
            backdrop-filter: blur(5px);
            display: flex;
            align-items: center;
            transition: all 0.2s;
        }

        .status-btn:hover {
            background: var(--bg-surface-hover);
            color: #fff;
        }

        .status-btn.active {
            background: rgba(139, 92, 246, 0.15);
            border-color: rgba(139, 92, 246, 0.4);
            color: #c084fc;
            box-shadow: 0 4px 12px rgba(139, 92, 246, 0.05);
        }

        .system-header-btn {
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid var(--border-color);
            color: var(--text-secondary);
            padding: 4px 12px;
            border-radius: 8px;
            font-weight: 700;
            letter-spacing: 0.05em;
            font-size: 0.75rem;
            cursor: pointer;
            text-transform: uppercase;
            transition: all 0.2s;
        }

        .system-header-btn:hover {
            background: var(--bg-surface-hover);
            color: #fff;
        }

        .system-header-btn.active {
            background: rgba(139, 92, 246, 0.15);
            border-color: rgba(139, 92, 246, 0.4);
            color: #c084fc;
            box-shadow: 0 4px 12px rgba(139, 92, 246, 0.05);
        }

        .skills-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
            gap: 20px;
        }

        .skill-card.has-update {
            border-color: rgba(245, 158, 11, 0.4);
            box-shadow: 0 4px 20px rgba(245, 158, 11, 0.05);
        }

        .skill-card {
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            border-radius: 20px;
            padding: 24px;
            backdrop-filter: blur(10px);
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            position: relative;
            overflow: hidden;
            height: 100%;
        }

        .skill-card::after {
            content: '';
            position: absolute;
            width: 120px;
            height: 120px;
            background: radial-gradient(circle, var(--glow-color) 0%, transparent 70%);
            top: -60px;
            right: -60px;
            pointer-events: none;
        }

        .skill-card:hover {
            transform: translateY(-4px);
            border-color: var(--border-color-glow);
            box-shadow: 0 8px 25px rgba(139, 92, 246, 0.06);
            background: rgba(255, 255, 255, 0.03);
        }

        .skill-header {
            margin-bottom: 12px;
        }

        .skill-cat {
            font-size: 0.7rem;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: var(--primary);
            font-weight: 700;
            margin-bottom: 6px;
        }

        .skill-name {
            font-family: var(--font-display);
            font-size: 1.25rem;
            font-weight: 700;
            color: #fff;
            margin-bottom: 10px;
            word-break: break-all;
        }

        .skill-desc {
            color: var(--text-secondary);
            font-size: 0.9rem;
            line-height: 1.5;
            margin-bottom: 18px;
            overflow-y: auto;
            height: 90px;
            padding-right: 6px;
        }

        .skill-desc::-webkit-scrollbar {
            width: 4px;
        }

        .skill-desc::-webkit-scrollbar-track {
            background: rgba(255, 255, 255, 0.01);
            border-radius: 4px;
        }

        .skill-desc::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 4px;
        }

        .skill-desc::-webkit-scrollbar-thumb:hover {
            background: var(--primary);
        }

        .card-footer {
            display: flex;
            flex-direction: column;
            gap: 12px;
            align-items: stretch;
            margin-top: auto;
            padding-top: 16px;
            border-top: 1px solid rgba(255, 255, 255, 0.03);
        }

        .skill-source {
            align-self: flex-start;
            font-size: 0.75rem;
            color: var(--text-muted);
            font-weight: 500;
            background: rgba(255, 255, 255, 0.03);
            padding: 3px 8px;
            border-radius: 6px;
            width: fit-content;
        }

        .button-group {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
            width: 100%;
        }

        .explore-btn, .action-btn {
            width: 100%;
            justify-content: center;
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid rgba(255, 255, 255, 0.06);
            color: #fff;
            padding: 6px 12px;
            border-radius: 10px;
            font-size: 0.8rem;
            font-weight: 600;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            cursor: pointer;
        }

        .explore-btn:hover {
            background: rgba(255, 255, 255, 0.08);
            border-color: rgba(255, 255, 255, 0.15);
        }

        .action-btn.install-btn {
            background: rgba(139, 92, 246, 0.1);
            border-color: rgba(139, 92, 246, 0.25);
            color: #c084fc;
        }

        .action-btn.install-btn:hover {
            background: var(--primary-gradient);
            border-color: transparent;
            color: white;
            box-shadow: 0 4px 10px rgba(139, 92, 246, 0.15);
        }

        .action-btn.uninstall-btn {
            background: rgba(239, 68, 68, 0.08);
            border-color: rgba(239, 68, 68, 0.2);
            color: #f87171;
        }

        .action-btn.uninstall-btn:hover {
            background: #ef4444;
            border-color: transparent;
            color: white;
            box-shadow: 0 4px 10px rgba(239, 68, 68, 0.2);
        }

        .action-btn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }

        .action-btn.success {
            background: #10b981 !important;
            border-color: transparent !important;
            color: white !important;
        }

        .action-btn.error {
            background: #ef4444 !important;
            border-color: transparent !important;
            color: white !important;
        }

        .explore-btn svg {
            transition: transform 0.2s;
        }

        .explore-btn:hover svg {
            transform: translateX(2px);
        }

        .no-results {
            grid-column: 1 / -1;
            text-align: center;
            padding: 60px 20px;
            color: var(--text-muted);
            font-size: 1rem;
            background: var(--bg-surface);
            border: 1px dashed var(--border-color);
            border-radius: 20px;
            display: none;
        }

        .loading-screen {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 80px 20px;
            color: var(--text-secondary);
            font-size: 1.2rem;
            font-weight: 500;
        }

        .spinner {
            width: 40px;
            height: 40px;
            border: 4px solid rgba(139, 92, 246, 0.1);
            border-top: 4px solid var(--primary);
            border-radius: 50%;
            animation: spin 1s linear infinite;
            margin-bottom: 20px;
        }

        @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }

        main {
            max-width: 1400px;
            margin: 0 auto;
            padding: 0 40px;
        }

        @media (max-width: 768px) {
            header {
                padding: 30px 20px 20px 20px;
            }
            main {
                padding: 0 20px;
            }
            h1 {
                font-size: 2rem;
            }
            .skills-grid {
                grid-template-columns: 1fr;
            }
        }
        .action-btn.update-btn {
            background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
            color: #fff;
            border-color: transparent;
            box-shadow: 0 4px 15px rgba(217, 119, 6, 0.2);
        }
        .action-btn.update-btn:hover {
            box-shadow: 0 6px 20px rgba(217, 119, 6, 0.4);
            transform: translateY(-1px);
        }

        /* Modal Styles */
        .modal-overlay {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.7);
            backdrop-filter: blur(10px);
            z-index: 1000;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.3s ease;
        }
        
        .modal-overlay.active {
            opacity: 1;
            pointer-events: auto;
        }

        .modal-content {
            background: #0b0914;
            border: 1px solid var(--border-color);
            border-radius: 16px;
            width: 90%;
            max-width: 600px;
            box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
            overflow: hidden;
            transform: scale(0.95);
            transition: transform 0.3s ease;
        }

        .modal-overlay.active .modal-content {
            transform: scale(1);
        }

        .modal-header {
            padding: 20px;
            border-bottom: 1px solid var(--border-color);
            display: flex;
            justify-content: space-between;
            align-items: center;
        }

        .modal-header h2 {
            margin: 0;
            font-size: 1.25rem;
            color: #fff;
            font-family: var(--font-display);
        }

        .modal-close {
            background: none;
            border: none;
            color: var(--text-secondary);
            font-size: 1.5rem;
            cursor: pointer;
            transition: color 0.2s;
        }

        .modal-close:hover {
            color: #fff;
        }

        .modal-body {
            padding: 24px;
            display: flex;
            flex-direction: column;
            gap: 24px;
        }

        .repo-list-container {
            max-height: 200px;
            overflow-y: auto;
        }

        .repo-item {
            background: rgba(255, 255, 255, 0.02);
            border: 1px solid var(--border-color);
            border-radius: 8px;
            padding: 12px;
            margin-bottom: 8px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }

        .repo-info h4 {
            margin: 0 0 4px 0;
            color: #fff;
            font-size: 0.9rem;
        }

        .repo-info p {
            margin: 0;
            font-size: 0.75rem;
            color: var(--text-muted);
        }

        .form-group {
            display: flex;
            flex-direction: column;
            gap: 6px;
            margin-bottom: 16px;
        }

        .form-group label {
            font-size: 0.8rem;
            font-weight: 600;
            color: var(--text-secondary);
        }

        .form-group input {
            background: rgba(0, 0, 0, 0.2);
            border: 1px solid var(--border-color);
            border-radius: 8px;
            padding: 10px;
            color: #fff;
            font-size: 0.9rem;
        }

        #add-repo-btn {
            background: var(--primary-gradient);
            border: none;
            color: #fff;
            padding: 10px 20px;
            border-radius: 8px;
            font-weight: 600;
            cursor: pointer;
            width: 100%;
            transition: transform 0.2s;
        }

        #add-repo-btn:hover {
            transform: scale(1.02);
        }
    </style>
</head>
<body>

    <header>
        <div class="logo-area" style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
            <div style="display: flex; align-items: center; gap: 8px;">
                <button class="system-header-btn active" id="sys-btn-gemini" onclick="selectSystem('gemini')">ANTIGRAVITY</button>
                <span style="color: var(--text-muted); font-weight: 600;">/</span>
                <button class="system-header-btn" id="sys-btn-claude" onclick="selectSystem('claude')">CLAUDE AI</button>
                <span style="color: var(--text-muted); font-weight: 600;">/</span>
                <span style="color: var(--primary); font-weight: 700; letter-spacing: 0.05em; font-size: 0.8rem;">WSZYSTKIE UMIEJĘTNOŚCI</span>
            </div>
            <button onclick="toggleRepoModal()" style="background: rgba(139, 92, 246, 0.15); border: 1px solid rgba(139, 92, 246, 0.3); color: #c084fc; padding: 6px 16px; border-radius: 12px; font-size: 0.8rem; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 6px; transition: all 0.2s;">
                📁 Repozytoria
            </button>
        </div>
        <h1>Repozytorium Umiejętności Agenta</h1>
        <p class="subtitle">Wyszukuj i filtruj spośród wszystkich dostępnych umiejętności. Użyj przycisku "Eksploruj" aby otworzyć katalog, lub "Instaluj/Odinstaluj" aby zarządzać instalacjami.</p>
    </header>

    <main>
        <div class="stats-grid" id="stats-container">
            <!-- Stats rendered dynamically -->
        </div>

        <div class="controls-wrapper">
            <div class="search-container">
                <svg class="search-icon" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                <input type="text" id="search-bar" class="search-input" placeholder="Wyszukaj po nazwie, opisie, kategorii (np. python, docker, security, node)..." disabled>
                <button type="button" id="search-clear-btn" class="search-clear-btn" title="Wyczyść wyszukiwanie">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>

            <div class="search-results-info">
                <span>Dopasowane wyniki:</span>
                <span class="search-results-badge" id="results-counter">0 / 0</span>
            </div>

            <div class="filter-tabs" id="filter-tabs-container">
                <!-- Filter buttons rendered dynamically -->
            </div>

            <div class="status-tabs" id="status-tabs-container">
                <span style="color: var(--text-muted); font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin-right: 8px;">Filtruj Status:</span>
                <button class="status-btn active" data-status="all">Wszystkie</button>
                <button class="status-btn" data-status="installed">
                    <span style="display: inline-block; width: 8px; height: 8px; background: #10b981; border-radius: 50%; margin-right: 6px;"></span>
                    Zainstalowane
                </button>
                <button class="status-btn" data-status="not-installed">
                    <span style="display: inline-block; width: 8px; height: 8px; background: #64748b; border-radius: 50%; margin-right: 6px;"></span>
                    Niezainstalowane
                </button>
                <button class="status-btn" data-status="to-update">
                    <span style="display: inline-block; width: 8px; height: 8px; background: #f59e0b; border-radius: 50%; margin-right: 6px;"></span>
                    Do aktualizacji
                </button>
            </div>
        </div>

        <div class="skills-grid" id="skills-container">
            <div class="loading-screen" id="loading-spinner">
                <div class="spinner"></div>
                Ładowanie bazy danych umiejętności...
            </div>
            
            <div class="no-results" id="no-results-element">
                Brak wyników dopasowanych do kryteriów.
            </div>
        </div>
    </main>

    <div id="repo-modal" class="modal-overlay">
        <div class="modal-content">
            <div class="modal-header">
                <h2>Zarządzanie Repozytoriami Skilli</h2>
                <button class="modal-close" onclick="toggleRepoModal()">&times;</button>
            </div>
            <div class="modal-body">
                <div class="repo-list-container">
                    <h3 style="font-size: 0.95rem; color: #fff; margin-bottom: 10px;">Zarejestrowane Repozytoria</h3>
                    <div id="repo-list">
                        <!-- Rendered dynamically -->
                    </div>
                </div>
                
                <div class="repo-form-container">
                    <h3 style="font-size: 0.95rem; color: #fff; margin-bottom: 10px;">Dodaj Nowe Repozytorium</h3>
                    <form id="add-repo-form">
                        <div class="form-group">
                            <label for="repo-url">Adres Git URL:</label>
                            <input type="text" id="repo-url" placeholder="https://github.com/user/repo.git" required>
                        </div>
                        <div class="form-group">
                            <label for="repo-name">Nazwa (opcjonalnie):</label>
                            <input type="text" id="repo-name" placeholder="moja-kolekcja">
                        </div>
                        <button type="submit" id="add-repo-btn">Klonuj i Dodaj</button>
                    </form>
                </div>
            </div>
        </div>
    </div>

    <script>
        const searchInput = document.getElementById('search-bar');
        const skillsContainer = document.getElementById('skills-container');
        const statsContainer = document.getElementById('stats-container');
        const filterContainer = document.getElementById('filter-tabs-container');
        const counterBadge = document.getElementById('results-counter');
        const noResults = document.getElementById('no-results-element');
        const loadingSpinner = document.getElementById('loading-spinner');

        let skills = [];
        let installedGemini = new Set();
        let installedClaude = new Set();
        let installedMeta = {};
        let activeSystem = 'gemini';
        let currentStatusFilter = 'all';
        let currentFilter = 'all';
        let searchQuery = '';

        // Fetch data from FastAPI backend
        async function init() {
            try {
                // Parallel fetch
                const [skillsRes, installedRes, metaRes] = await Promise.all([
                    fetch('/api/skills'),
                    fetch('/api/installed'),
                    fetch('/api/installed-meta')
                ]);
                
                skills = await skillsRes.json();
                const installedData = await installedRes.json();
                installedGemini = new Set(installedData.gemini || []);
                installedClaude = new Set(installedData.claude || []);
                
                try {
                    installedMeta = await metaRes.json();
                } catch (e) {
                    console.error("Failed parsing installed-meta", e);
                }
                
                loadingSpinner.style.display = 'none';
                searchInput.disabled = false;

                // Restore search context
                const savedQuery = localStorage.getItem('catalog_searchQuery');
                const savedFilter = localStorage.getItem('catalog_currentFilter');
                const savedStatusFilter = localStorage.getItem('catalog_currentStatusFilter');
                const savedSystem = localStorage.getItem('catalog_activeSystem');
                if (savedQuery) {
                    searchQuery = savedQuery;
                    searchInput.value = savedQuery;
                }
                if (savedFilter) {
                    currentFilter = savedFilter;
                }
                if (savedStatusFilter) {
                    currentStatusFilter = savedStatusFilter;
                }
                if (savedSystem) {
                    activeSystem = savedSystem;
                }
                
                renderStats();
                renderFilters();
                
                // Set the active class on header buttons and render
                selectSystem(activeSystem);

                updateClearBtnVisibility();

                if (savedFilter) {
                    document.querySelectorAll('.filter-btn').forEach(btn => {
                        if (btn.getAttribute('data-filter') === savedFilter) {
                            btn.classList.add('active');
                        } else {
                            btn.classList.remove('active');
                        }
                    });
                }

                if (savedStatusFilter) {
                    document.querySelectorAll('.status-btn').forEach(btn => {
                        if (btn.getAttribute('data-status') === savedStatusFilter) {
                            btn.classList.add('active');
                        } else {
                            btn.classList.remove('active');
                        }
                    });
                }
            } catch (err) {
                console.error("Inicjalizacja nie powiodła się:", err);
                loadingSpinner.innerHTML = '<span style="color: #ef4444;">❌ Błąd ładowania danych z serwera FastAPI. Upewnij się, że aplikacja app.py działa poprawnie.</span>';
            }
        }

        // Render counters at top
        function renderStats() {
            const groups = {
                "Wszystkie": skills.length,
                "Programowanie & Web": skills.filter(s => s.group === "Programowanie & Web").length,
                "Chmura & DevOps": skills.filter(s => s.group === "Chmura & DevOps").length,
                "AI & Agentic Systems": skills.filter(s => s.group === "AI & Agentic Systems").length,
                "Bezpieczeństwo & Audyt": skills.filter(s => s.group === "Bezpieczeństwo & Audyt").length,
                "Biznes & Marketing": skills.filter(s => s.group === "Biznes & Marketing").length
            };

            statsContainer.innerHTML = '';
            Object.entries(groups).forEach(([name, val]) => {
                statsContainer.innerHTML += `
                    <div class="stat-card">
                        <div class="stat-val">${val}</div>
                        <div class="stat-lbl">${name}</div>
                    </div>
                `;
            });
        }

        // Render filter tabs dynamically
        function renderFilters() {
            const counts = {
                "Programowanie & Web": skills.filter(s => s.group === "Programowanie & Web").length,
                "Chmura & DevOps": skills.filter(s => s.group === "Chmura & DevOps").length,
                "AI & Agentic Systems": skills.filter(s => s.group === "AI & Agentic Systems").length,
                "Bezpieczeństwo & Audyt": skills.filter(s => s.group === "Bezpieczeństwo & Audyt").length,
                "Biznes & Marketing": skills.filter(s => s.group === "Biznes & Marketing").length,
                "Automatyzacja & Workflows": skills.filter(s => s.group === "Automatyzacja & Workflows").length,
                "Inne / Nieskategoryzowane": skills.filter(s => s.group === "Inne / Nieskategoryzowane").length
            };

            filterContainer.innerHTML = '<button class="filter-btn active" data-filter="all">Wszystkie</button>';
            Object.entries(counts).forEach(([name, count]) => {
                filterContainer.innerHTML += `
                    <button class="filter-btn" data-filter="${name}">${name} (${count})</button>
                `;
            });

            // Bind click events
            document.querySelectorAll('.filter-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    currentFilter = btn.getAttribute('data-filter');
                    localStorage.setItem('catalog_currentFilter', currentFilter);
                    filterSkills();
                });
            });
        }

        // Render skill cards into DOM
        function renderSkills() {
            skillsContainer.innerHTML = '';
            skills.forEach(s => {
                const card = document.createElement('div');
                card.id = `skill-card-${s.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                card.setAttribute('data-category', s.group);
                card.setAttribute('data-name', s.name.toLowerCase());
                card.setAttribute('data-desc', s.description.toLowerCase());
                card.setAttribute('data-name-original', s.name);
                card.setAttribute('data-version', s.version);
                
                const isInstalledGemini = installedGemini.has(s.name);
                const isInstalledClaude = installedClaude.has(s.name);
                
                const isInstalled = activeSystem === 'gemini' ? isInstalledGemini : isInstalledClaude;
                const meta = installedMeta[s.name] || {};
                const hasUpdate = meta.version && meta.version !== s.version;
                
                // Highlight cards that require update
                if (isInstalled && hasUpdate) {
                    card.className = 'skill-card has-update';
                } else {
                    card.className = 'skill-card';
                }

                let updateBadgeHtml = '';
                if (isInstalled && hasUpdate) {
                    updateBadgeHtml = `<span class="update-badge" style="font-size: 0.7rem; color: #f59e0b; font-weight: 700; background: rgba(245, 158, 11, 0.1); padding: 2px 6px; border-radius: 4px; margin-left: 6px;" title="Zainstalowana wersja: v${meta.version}, dostępna: v${s.version}">Dostępna aktualizacja</span>`;
                }

                let buttonGroupHtml = '';
                if (isInstalled) {
                    if (hasUpdate) {
                        buttonGroupHtml = `
                            <div class="button-group" style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; width: 100%;">
                                <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                                    Eksploruj
                                </a>
                                <button class="action-btn uninstall-btn" onclick="handleSkillAction('${s.name.replace(/'/g, "\\'")}', '${s.path.replace(/'/g, "\\'")}', '${s.repo_name || 'agentic-awesome-skills'}', this, 'uninstall')" title="Odinstaluj skill">
                                    Odinstaluj
                                </button>
                                <button class="action-btn update-btn" onclick="handleSkillAction('${s.name.replace(/'/g, "\\'")}', '${s.path.replace(/'/g, "\\'")}', '${s.repo_name || 'agentic-awesome-skills'}', this, 'install')" title="Zaktualizuj skill do nowszej wersji">
                                    Aktualizuj
                                </button>
                            </div>
                        `;
                    } else {
                        buttonGroupHtml = `
                            <div class="button-group" style="display: grid; grid-template-columns: 1fr 1.2fr; gap: 8px; width: 100%;">
                                <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                                    Eksploruj
                                </a>
                                <button class="action-btn uninstall-btn" onclick="handleSkillAction('${s.name.replace(/'/g, "\\'")}', '${s.path.replace(/'/g, "\\'")}', '${s.repo_name || 'agentic-awesome-skills'}', this, 'uninstall')" title="Odinstaluj skill">
                                    Odinstaluj
                                </button>
                            </div>
                        `;
                    }
                } else {
                    buttonGroupHtml = `
                        <div class="button-group" style="display: grid; grid-template-columns: 1fr 1.2fr; gap: 8px; width: 100%;">
                            <a href="${s.abs_path}" class="explore-btn" target="_blank" title="Eksploruj katalog ze skillem">
                                Eksploruj
                            </a>
                            <button class="action-btn install-btn" onclick="handleSkillAction('${s.name.replace(/'/g, "\\'")}', '${s.path.replace(/'/g, "\\'")}', '${s.repo_name || 'agentic-awesome-skills'}', this, 'install')" title="Zainstaluj skill">
                                Instaluj
                            </button>
                        </div>
                    `;
                }

                card.innerHTML = `
                    <div class="skill-header">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                            <div class="skill-cat">${s.category || 'uncategorized'}</div>
                            <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 600;">v${s.version}</div>
                        </div>
                        <div class="skill-name">${s.name} ${updateBadgeHtml}</div>
                        <div class="skill-desc" title="${s.description.replace(/"/g, '&quot;')}">${s.description}</div>
                    </div>
                    <div class="card-footer" style="display: flex; flex-direction: column; gap: 10px; width: 100%;">
                        <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
                            <span class="skill-source" style="font-size: 0.75rem;">${s.repo_name || 'community'}</span>
                            <div style="display: flex; gap: 10px;">
                                <span style="font-size: 0.75rem; color: var(--text-secondary);">AGY ${isInstalledGemini ? '🟢' : '⚪'}</span>
                                <span style="font-size: 0.75rem; color: var(--text-secondary);">Claude ${isInstalledClaude ? '🟢' : '⚪'}</span>
                            </div>
                        </div>
                        ${buttonGroupHtml}
                    </div>
                `;
                skillsContainer.appendChild(card);
            });
            filterSkills();
        }

        // Search & Filter execution
        function filterSkills() {
            let visibleCount = 0;
            const cards = document.querySelectorAll('.skill-card');
            
            const categoryStats = {
                "all": { found: 0, total: 0 }
            };
            
            skills.forEach(s => {
                if (!categoryStats[s.group]) {
                    categoryStats[s.group] = { found: 0, total: 0 };
                }
                categoryStats[s.group].total++;
                categoryStats["all"].total++;
                
                const isInstalled = activeSystem === 'gemini' ? installedGemini.has(s.name) : installedClaude.has(s.name);
                const meta = installedMeta[s.name] || {};
                const hasUpdate = meta.version && meta.version !== s.version;
                const needsUpdate = isInstalled && hasUpdate;
                
                let matchesStatus = true;
                if (currentStatusFilter === 'installed') {
                    matchesStatus = isInstalled;
                } else if (currentStatusFilter === 'not-installed') {
                    matchesStatus = !isInstalled;
                } else if (currentStatusFilter === 'to-update') {
                    matchesStatus = needsUpdate;
                }

                const matchesSearch = searchQuery === '' || 
                    s.name.toLowerCase().includes(searchQuery) || 
                    s.description.toLowerCase().includes(searchQuery);
                    
                if (matchesSearch && matchesStatus) {
                    categoryStats[s.group].found++;
                    categoryStats["all"].found++;
                }
            });

            cards.forEach(card => {
                const cat = card.getAttribute('data-category');
                const name = card.getAttribute('data-name');
                const desc = card.getAttribute('data-desc');
                const originalName = card.getAttribute('data-name-original');

                const matchesFilter = (currentFilter === 'all' || cat === currentFilter);
                const matchesSearch = (
                    name.includes(searchQuery) || 
                    desc.includes(searchQuery)
                );

                const isInstalled = activeSystem === 'gemini' ? installedGemini.has(originalName) : installedClaude.has(originalName);
                const meta = installedMeta[originalName] || {};
                const skillVersion = card.getAttribute('data-version');
                const hasUpdate = meta.version && meta.version !== skillVersion;
                const needsUpdate = isInstalled && hasUpdate;
                
                let matchesStatus = true;
                if (currentStatusFilter === 'installed') {
                    matchesStatus = isInstalled;
                } else if (currentStatusFilter === 'not-installed') {
                    matchesStatus = !isInstalled;
                } else if (currentStatusFilter === 'to-update') {
                    matchesStatus = needsUpdate;
                }

                if (matchesFilter && matchesSearch && matchesStatus) {
                    card.style.display = 'flex';
                    visibleCount++;
                } else {
                    card.style.display = 'none';
                }
            });

            counterBadge.textContent = `${visibleCount} / ${skills.length}`;

            document.querySelectorAll('.filter-btn').forEach(btn => {
                const filter = btn.getAttribute('data-filter');
                if (filter === 'all') {
                    btn.textContent = `Wszystkie (${categoryStats["all"].found} / ${categoryStats["all"].total})`;
                } else {
                    const stats = categoryStats[filter] || { found: 0, total: 0 };
                    btn.textContent = `${filter} (${stats.found} / ${stats.total})`;
                }
            });

            if (visibleCount === 0 && skills.length > 0) {
                noResults.style.display = 'block';
            } else {
                noResults.style.display = 'none';
            }
        }

        async function handleSkillAction(name, path, repo_name, btn, action) {
            const isUninstall = action === 'uninstall';
            btn.disabled = true;
            
            if (isUninstall) {
                btn.textContent = 'Odinstalowywanie...';
                try {
                    const res = await fetch(`/api/uninstall?name=${encodeURIComponent(name)}&targets=${activeSystem}`, { method: 'POST' });
                    const data = await res.json();
                    
                    if (data.status === 'success') {
                        if (activeSystem === 'gemini') installedGemini.delete(name);
                        else installedClaude.delete(name);
                        
                        btn.className = 'action-btn success';
                        btn.textContent = 'Usunięto!';
                        
                        setTimeout(() => {
                            renderSkills();
                        }, 1200);
                    } else {
                        throw new Error(data.detail || "Nieznany błąd");
                    }
                } catch (err) {
                    btn.className = 'action-btn error';
                    btn.textContent = 'Błąd!';
                    alert('Błąd odinstalowywania: ' + err.message);
                    setTimeout(() => {
                        renderSkills();
                    }, 3000);
                }
            } else {
                btn.textContent = btn.classList.contains('update-btn') ? 'Aktualizowanie...' : 'Instalowanie...';
                try {
                    const res = await fetch(`/api/install?name=${encodeURIComponent(name)}&path=${encodeURIComponent(path)}&repo_name=${encodeURIComponent(repo_name)}&targets=${activeSystem}`, { method: 'POST' });
                    const data = await res.json();
                    
                    if (data.status === 'success') {
                        if (activeSystem === 'gemini') installedGemini.add(name);
                        else installedClaude.add(name);
                        
                        try {
                            const metaRes = await fetch("/api/installed-meta");
                            installedMeta = await metaRes.json();
                        } catch(e) {}
                        
                        btn.className = 'action-btn success';
                        btn.textContent = btn.classList.contains('update-btn') ? 'Zaktualizowano!' : 'Zainstalowano!';
                        
                        setTimeout(() => {
                            renderSkills();
                        }, 1200);
                    } else {
                        throw new Error(data.detail || "Nieznany błąd");
                    }
                } catch (err) {
                    btn.className = 'action-btn error';
                    btn.textContent = 'Błąd!';
                    alert('Błąd instalacji: ' + err.message);
                    setTimeout(() => {
                        renderSkills();
                    }, 3000);
                }
            }
        }
        const clearBtn = document.getElementById('search-clear-btn');

        function updateClearBtnVisibility() {
            if (searchInput.value) {
                clearBtn.style.display = 'flex';
            } else {
                clearBtn.style.display = 'none';
            }
        }

        searchInput.addEventListener('input', (e) => {
            searchQuery = e.target.value.toLowerCase().trim();
            localStorage.setItem('catalog_searchQuery', searchQuery);
            updateClearBtnVisibility();
            filterSkills();
        });

        clearBtn.addEventListener('click', () => {
            searchInput.value = '';
            searchQuery = '';
            localStorage.setItem('catalog_searchQuery', searchQuery);
            updateClearBtnVisibility();
            filterSkills();
            searchInput.focus();
        });

        const statusBtns = document.querySelectorAll('.status-btn');
        statusBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                statusBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentStatusFilter = btn.getAttribute('data-status');
                localStorage.setItem('catalog_currentStatusFilter', currentStatusFilter);
                filterSkills();
            });
        });

        function selectSystem(sys) {
            activeSystem = sys;
            localStorage.setItem('catalog_activeSystem', sys);
            
            document.querySelectorAll('.system-header-btn').forEach(btn => {
                const target = btn.id === 'sys-btn-gemini' ? 'gemini' : 'claude';
                if (target === sys) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            });
            
            renderSkills();
        }

        // Repository modal management functions
        function toggleRepoModal() {
            const modal = document.getElementById('repo-modal');
            modal.classList.toggle('active');
            if (modal.classList.contains('active')) {
                loadRepositories();
            }
        }

        async function loadRepositories() {
            const list = document.getElementById('repo-list');
            list.innerHTML = '<div style="color: var(--text-muted); font-size: 0.9rem; padding: 10px;">Ładowanie listy repozytoriów...</div>';
            try {
                const res = await fetch('/api/repositories');
                const repos = await res.json();
                list.innerHTML = '';
                repos.forEach(r => {
                    const isDefault = r.is_default ? ' (domyślne)' : '';
                    const removeBtn = r.is_default ? '' : `<button onclick="removeRepository('${r.name}')" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #ef4444; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; cursor: pointer;">Usuń</button>`;
                    const updateBtn = `<button onclick="updateRepository('${r.name}', this)" style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); color: #10b981; padding: 4px 10px; border-radius: 8px; font-size: 0.75rem; cursor: pointer; margin-right: 6px;">Aktualizuj</button>`;
                    list.innerHTML += `
                        <div class="repo-item" style="display: flex; justify-content: space-between; align-items: center; padding: 12px; border-bottom: 1px solid var(--border-color);">
                            <div class="repo-info">
                                <h4 style="margin: 0 0 4px 0;">${r.name}${isDefault}</h4>
                                <p style="font-family: var(--font-mono); font-size: 0.7rem; margin: 0 0 2px 0;">URL: ${r.url}</p>
                                <p style="font-size: 0.7rem; color: var(--text-muted); margin: 0;">Ścieżka: ${r.path}</p>
                            </div>
                            <div style="display: flex; align-items: center;">
                                ${updateBtn}
                                ${removeBtn}
                            </div>
                        </div>
                    `;
                });
            } catch (err) {
                list.innerHTML = `<div style="color: #ef4444; font-size: 0.9rem; padding: 10px;">Błąd ładowania: ${err.message}</div>`;
            }
        }

        async function updateRepository(name, btn) {
            const originalText = btn.innerHTML;
            btn.innerHTML = 'Aktualizowanie...';
            btn.disabled = true;
            try {
                const res = await fetch(`/api/repositories/update?name=${encodeURIComponent(name)}`, { method: 'POST' });
                const data = await res.json();
                if (res.ok) {
                    btn.innerHTML = 'Zaktualizowano!';
                    btn.style.background = 'rgba(16, 185, 129, 0.3)';
                    setTimeout(() => {
                        btn.innerHTML = originalText;
                        btn.disabled = false;
                        btn.style.background = '';
                    }, 2000);
                    init();
                } else {
                    alert("Błąd aktualizacji repozytorium: " + data.detail);
                    btn.innerHTML = 'Błąd!';
                    setTimeout(() => {
                        btn.innerHTML = originalText;
                        btn.disabled = false;
                    }, 2000);
                }
            } catch (err) {
                alert("Błąd: " + err.message);
                btn.innerHTML = 'Błąd!';
                setTimeout(() => {
                    btn.innerHTML = originalText;
                    btn.disabled = false;
                }, 2000);
            }
        }

        async function removeRepository(name) {
            if (!confirm(`Czy na pewno chcesz usunąć repozytorium '${name}'?`)) return;
            try {
                const res = await fetch(`/api/repositories/remove?name=${encodeURIComponent(name)}`, { method: 'POST' });
                const data = await res.json();
                if (data.status === 'success') {
                    loadRepositories();
                    init();
                } else {
                    alert("Błąd: " + data.detail);
                }
            } catch (err) {
                alert("Błąd podczas usuwania: " + err.message);
            }
        }

        document.getElementById('add-repo-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const urlInput = document.getElementById('repo-url');
            const nameInput = document.getElementById('repo-name');
            const btn = document.getElementById('add-repo-btn');
            
            const originalText = btn.innerHTML;
            btn.innerHTML = 'Klonowanie repozytorium... (może to zająć chwilę)';
            btn.disabled = true;
            
            try {
                const res = await fetch(`/api/repositories/add?url=${encodeURIComponent(urlInput.value)}&name=${encodeURIComponent(nameInput.value)}`, { method: 'POST' });
                const data = await res.json();
                if (res.ok) {
                    urlInput.value = '';
                    nameInput.value = '';
                    loadRepositories();
                    init();
                } else {
                    alert("Błąd dodawania repozytorium: " + data.detail);
                }
            } catch (err) {
                alert("Błąd: " + err.message);
            } finally {
                btn.innerHTML = originalText;
                btn.disabled = false;
            }
        });

        // Start
        init();
    </script>
</body>
</html>
"""
    return html_content

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
