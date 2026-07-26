import os
import json
import shutil
import datetime
import subprocess
from backend.config import BASE_DIR, REPO_PATH, CLI_PATH, CLAUDE_PATH, VERSIONS_CACHE_PATH, safe_remove, get_high_level_group, get_skill_categories
from backend.repositories import get_repositories
from backend.adapters import adapt_skill_via_cli, register_hooks, unregister_hooks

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
    skills_dir_exists = os.path.exists(os.path.join(repo_path, "skills")) and os.path.isdir(os.path.join(repo_path, "skills"))
    index_file = os.path.join(repo_path, "skills_index.json")
    
    if skills_dir_exists and os.path.exists(index_file):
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
        
        skill_md_name = None
        for f in files:
            if f.lower() == "skill.md":
                skill_md_name = f
                break
                
        if skill_md_name:
            skill_dir = root
            relative_path = os.path.relpath(skill_dir, repo_path).replace("\\", "/")
            skill_name = os.path.basename(skill_dir)
            
            description = ""
            skill_md_path = os.path.join(skill_dir, skill_md_name)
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
    
    cache_path = VERSIONS_CACHE_PATH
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
            
        scan_json = os.path.join(repo_path, "snyk_scan.json")
        vulnerabilities_map = {}
        if os.path.exists(scan_json):
            try:
                with open(scan_json, "r", encoding="utf-8") as f:
                    scan_data = json.load(f)
                vulnerabilities_map = scan_data.get("skills", {})
            except Exception:
                pass

        repo_skills = scan_repo_skills(repo_path, repo_name)
        for s in repo_skills:
            groups = get_skill_categories(
                s.get("category", ""),
                s.get("name", ""),
                s.get("description", "")
            )
            s["groups"] = groups
            s["group"] = groups[0] if groups else "Inne / Nieskategoryzowane"  # backward compat
            
            skill_findings = (
                vulnerabilities_map.get(s.get("name")) or
                vulnerabilities_map.get(os.path.basename(s.get("path", ""))) or
                vulnerabilities_map.get(s.get("path")) or {}
            )
            s["security_status"] = skill_findings.get("status", "clean")
            s["vulnerabilities"] = skill_findings.get("findings", [])
            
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

def get_installed_skills(project_path=None):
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
                
    gemini_project = []
    claude_project = []
    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        gemini_proj_dir = os.path.join(project_path, ".agents", "skills")
        if os.path.exists(gemini_proj_dir) and os.path.isdir(gemini_proj_dir):
            for name in os.listdir(gemini_proj_dir):
                if os.path.isdir(os.path.join(gemini_proj_dir, name)):
                    gemini_project.append(name)
                    
        claude_proj_dir = os.path.join(project_path, ".claude", "skills")
        if os.path.exists(claude_proj_dir) and os.path.isdir(claude_proj_dir):
            for name in os.listdir(claude_proj_dir):
                if os.path.isdir(os.path.join(claude_proj_dir, name)):
                    claude_project.append(name)
                    
    return {
        "gemini": gemini_installed,
        "claude": claude_installed,
        "gemini_project": gemini_project,
        "claude_project": claude_project
    }

def install_skill(name, path, repo_name, targets, project_path=None):
    repos = get_repositories()
    repo_path = REPO_PATH
    for r in repos:
        if r.get("name") == repo_name:
            repo_path = r.get("path")
            break
            
    src = os.path.join(repo_path, path)
    
    is_project = False
    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        dest_skills = os.path.join(project_path, ".agents", "skills", name)
        dest_claude = os.path.join(project_path, ".claude", "skills", name)
        dest_legacy = None
        is_project = True
    else:
        dest_skills = os.path.join(CLI_PATH, "skills", name)
        dest_claude = os.path.join(CLAUDE_PATH, name)
        dest_legacy = os.path.join(CLI_PATH, name)
    
    if not os.path.exists(src):
        raise FileNotFoundError(f"Source skill folder not found: {src}")
        
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    
    # Clean up legacy folders in root CLI_PATH if they exist
    if dest_legacy and os.path.exists(dest_legacy):
        safe_remove(dest_legacy)
        
    if "gemini" in target_list:
        os.makedirs(os.path.dirname(dest_skills), exist_ok=True)
        if os.path.exists(dest_skills):
            safe_remove(dest_skills)
        shutil.copytree(src, dest_skills)
        
        # Run AI adaptation and register hooks
        hooks_config = adapt_skill_via_cli(dest_skills, name, target="gemini")
        if hooks_config:
            register_hooks(name, "gemini", hooks_config)
        
    if "claude" in target_list:
        os.makedirs(os.path.dirname(dest_claude), exist_ok=True)
        if os.path.exists(dest_claude):
            safe_remove(dest_claude)
        shutil.copytree(src, dest_claude)
        
        # Run AI adaptation and register hooks
        hooks_config = adapt_skill_via_cli(dest_claude, name, target="claude")
        if hooks_config:
            register_hooks(name, "claude", hooks_config)
        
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
    cache_path = VERSIONS_CACHE_PATH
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
    
    meta_entry = {
        "version": version,
        "repo_name": repo_name,
        "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "targets": combined_targets
    }
    if is_project:
        meta_entry["project_path"] = os.path.abspath(project_path)
        
    meta[name] = meta_entry
    
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)

def uninstall_skill(name, targets, project_path=None):
    all_skills = load_skills()
    known_names = {s["name"] for s in all_skills}
    if name not in known_names:
        print(f"Skipping uninstall for '{name}' as it is not managed by the application.")
        return

    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        dest_skills = os.path.join(project_path, ".agents", "skills", name)
        dest_claude = os.path.join(project_path, ".claude", "skills", name)
        dest_legacy = None
    else:
        dest_skills = os.path.join(CLI_PATH, "skills", name)
        dest_claude = os.path.join(CLAUDE_PATH, name)
        dest_legacy = os.path.join(CLI_PATH, name)
        
    target_list = [t.strip().lower() for t in targets.split(",") if t.strip()]
    
    # Always clean up legacy folders in root CLI_PATH if they exist
    if dest_legacy and os.path.exists(dest_legacy):
        safe_remove(dest_legacy)
        
    if "gemini" in target_list:
        if os.path.exists(dest_skills):
            safe_remove(dest_skills)
        unregister_hooks(name, "gemini")
    if "claude" in target_list:
        if os.path.exists(dest_claude):
            safe_remove(dest_claude)
        unregister_hooks(name, "claude")
        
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

def get_installed_skill_file_paths(name, path=None, repo_name=None, project_path=None):
    candidate_folders = []
    
    # 1. Project paths
    if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
        candidate_folders.append(os.path.join(project_path, ".agents", "skills", name))
        candidate_folders.append(os.path.join(project_path, ".claude", "skills", name))
        
    # 2. Global installed paths
    candidate_folders.append(os.path.join(CLI_PATH, "skills", name))
    candidate_folders.append(os.path.join(CLI_PATH, "builtin", "skills", name))
    if CLAUDE_PATH:
        candidate_folders.append(os.path.join(CLAUDE_PATH, name))
        
    found_files = []
    for folder in candidate_folders:
        if os.path.exists(folder) and os.path.isdir(folder):
            target = None
            for fname in ["SKILL.md", "skill.md", "SKILL.MD"]:
                t = os.path.join(folder, fname)
                if os.path.exists(t):
                    target = t
                    break
            if not target:
                for f in os.listdir(folder):
                    if f.lower().endswith(".md"):
                        target = os.path.join(folder, f)
                        break
            if target and target not in found_files:
                found_files.append(target)
                
    if found_files:
        return found_files

    # 3. Direct Repository Path Lookup
    if repo_name and path:
        repos = get_repositories()
        for r in repos:
            if r.get("name") == repo_name:
                rpath = r.get("path")
                if rpath and os.path.exists(rpath):
                    skill_folder = os.path.join(rpath, path)
                    if os.path.exists(skill_folder):
                        for fname in ["SKILL.md", "skill.md", "SKILL.MD"]:
                            t = os.path.join(skill_folder, fname)
                            if os.path.exists(t):
                                found_files.append(t)
                                break
                        if not found_files and os.path.isdir(skill_folder):
                            for f in os.listdir(skill_folder):
                                if f.lower().endswith(".md"):
                                    found_files.append(os.path.join(skill_folder, f))
                                    break
                break

    if found_files:
        return found_files

    # 4. Fallback search across all repository folders
    repos = get_repositories()
    clean_name = name.lower().replace("-", "_")
    for r in repos:
        rpath = r.get("path")
        if not rpath or not os.path.exists(rpath):
            continue
        for root, dirs, files in os.walk(rpath):
            dirs[:] = [d for d in dirs if d not in ['.git', '.claude', '.gemini', 'node_modules', 'venv', '__pycache__']]
            folder_name = os.path.basename(root).lower().replace("-", "_")
            if folder_name == clean_name:
                for fname in ["SKILL.md", "skill.md", "SKILL.MD"]:
                    t = os.path.join(root, fname)
                    if os.path.exists(t):
                        found_files.append(t)
                        break
                if not found_files:
                    for f in files:
                        if f.lower().endswith(".md"):
                            found_files.append(os.path.join(root, f))
                            break
                if found_files:
                    break
        if found_files:
            break
            
    return found_files

def read_installed_skill_content(name, path=None, repo_name=None, project_path=None):
    paths = get_installed_skill_file_paths(name, path, repo_name, project_path)
    if not paths:
        raise FileNotFoundError(f"Nie znaleziono pliku SKILL.md dla skilla '{name}'.")
        
    target_path = paths[0]
    with open(target_path, "r", encoding="utf-8") as f:
        content = f.read()
        
    return {
        "name": name,
        "path": target_path,
        "all_paths": paths,
        "content": content
    }

def save_installed_skill_content(name, content, path=None, repo_name=None, project_path=None):
    paths = get_installed_skill_file_paths(name, path, repo_name, project_path)
    if not paths:
        raise FileNotFoundError(f"Nie znaleziono pliku SKILL.md dla skilla '{name}'.")
        
    for p in paths:
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            f.write(content)
            
    return {
        "status": "success",
        "updated_files": paths
    }
