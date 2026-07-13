import os
import json
import shutil
import datetime
import subprocess
from backend.config import BASE_DIR, REPO_PATH, CLI_PATH, CLAUDE_PATH, safe_remove, get_high_level_group
from backend.repositories import get_repositories

def parse_frontmatter_description(content):
    if not content.startswith("---"):
        return None
    parts = content.split("---", 2)
    if len(parts) < 3:
        return None
    yaml_text = parts[1]
    
    lines = yaml_text.split("\n")
    description_lines = []
    in_description = False
    indentation = 0
    
    for line in lines:
        if not line.strip():
            if in_description:
                description_lines.append("")
            continue
            
        if in_description:
            line_indent = len(line) - len(line.lstrip())
            if line_indent > indentation:
                description_lines.append(line.strip())
            else:
                in_description = False
                
        if not in_description:
            stripped = line.strip()
            if stripped.startswith("description:") or stripped.startswith("summary:"):
                key_part, *val_parts = stripped.split(":", 1)
                val = val_parts[0].strip() if val_parts else ""
                
                if val in [">", "|", ">-", "|-"]:
                    in_description = True
                    indentation = len(line) - len(line.lstrip())
                else:
                    desc = val.strip().strip('"').strip("'")
                    if desc:
                        return desc
                        
    if description_lines:
        return " ".join([l for l in description_lines if l]).strip()
    return None

def scan_repo_skills(repo_path, repo_name):
    skills = []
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
                    description = parse_frontmatter_description(content)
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

def load_skills():
    all_skills = []
    repos = get_repositories()
    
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

def get_installed_skills():
    gemini_sub = os.path.join(CLI_PATH, "skills")
    gemini_installed = []
    
    if os.path.exists(gemini_sub) and os.path.isdir(gemini_sub):
        for name in os.listdir(gemini_sub):
            full_path = os.path.join(gemini_sub, name)
            if os.path.isdir(full_path):
                gemini_installed.append(name)
                
    claude_installed = []
    if os.path.exists(CLAUDE_PATH) and os.path.isdir(CLAUDE_PATH):
        for name in os.listdir(CLAUDE_PATH):
            full_path = os.path.join(CLAUDE_PATH, name)
            if os.path.isdir(full_path):
                claude_installed.append(name)
                
    return {
        "gemini": gemini_installed,
        "claude": claude_installed
    }

def install_skill(name, path, repo_name, targets):
    repos = get_repositories()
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
        raise FileNotFoundError(f"Source skill folder not found: {src}")
        
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    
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
                
    existing_meta = meta.get(name, {})
    existing_targets = existing_meta.get("targets", [])
    combined_targets = list(set(existing_targets + target_list))
    
    meta[name] = {
        "version": version,
        "repo_name": repo_name,
        "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "targets": combined_targets
    }
    
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)

def uninstall_skill(name, targets):
    dest_skills = os.path.join(CLI_PATH, "skills", name)
    dest_claude = os.path.join(CLAUDE_PATH, name)
    dest_legacy = os.path.join(CLI_PATH, name)
    
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    
    # Always clean up legacy folders in root CLI_PATH if they exist
    if os.path.exists(dest_legacy):
        safe_remove(dest_legacy)
        
    if "gemini" in target_list:
        if os.path.exists(dest_skills):
            safe_remove(dest_skills)
    if "claude" in target_list:
        if os.path.exists(dest_claude):
            safe_remove(dest_claude)
        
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

def get_installed_metadata():
    meta_path = os.path.join(CLI_PATH, "installed_metadata.json")
    if os.path.exists(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}
