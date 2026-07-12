import os
import json
import subprocess
from backend.config import BASE_DIR, REPO_PATH, REPOS_CONFIG_PATH, safe_remove

def get_repositories():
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
        try:
            with open(REPOS_CONFIG_PATH, "w", encoding="utf-8") as f:
                json.dump(repos, f, indent=2, ensure_ascii=False)
        except Exception:
            pass
    return repos

def add_repository(url, name=None):
    if not name:
        name = url.split("/")[-1].replace(".git", "")
        
    name = "".join([c for c in name if c.isalnum() or c in ["-", "_"]])
    
    repo_dest = os.path.join(BASE_DIR, "repositories", name)
    if os.path.exists(repo_dest):
        raise ValueError(f"Folder repozytorium '{name}' już istnieje.")
        
    os.makedirs(os.path.join(BASE_DIR, "repositories"), exist_ok=True)
    
    try:
        subprocess.run(["git", "clone", url, repo_dest], check=True, capture_output=True)
    except Exception as e:
        raise RuntimeError(f"Git clone nie powiódł się: {str(e)}")
        
    repos = get_repositories()
    for r in repos:
        if r.get("url") == url or r.get("name") == name:
            raise ValueError("Repozytorium jest już zarejestrowane.")
            
    repos.append({
        "name": name,
        "url": url,
        "path": repo_dest
    })
    
    with open(REPOS_CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(repos, f, indent=2, ensure_ascii=False)
        
    return name

def remove_repository(name):
    repos = get_repositories()
    new_repos = [r for r in repos if r.get("name") != name]
    if len(new_repos) == len(repos):
        raise ValueError("Repozytorium nie zostało znalezione.")
        
    for r in repos:
        if r.get("name") == name:
            if not r.get("is_default"):
                safe_remove(r.get("path"))
            break
            
    with open(REPOS_CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(new_repos, f, indent=2, ensure_ascii=False)

def update_repository(name):
    repos = get_repositories()
    repo = None
    for r in repos:
        if r.get("name") == name:
            repo = r
            break
            
    if not repo:
        raise ValueError("Repozytorium nie zostało znalezione.")
        
    repo_path = repo.get("path")
    if not os.path.exists(repo_path):
        raise ValueError("Katalog repozytorium nie istnieje.")
        
    # Check if it's a git repo by looking for .git folder
    if os.path.exists(os.path.join(repo_path, ".git")):
        res = subprocess.run(["git", "pull"], cwd=repo_path, capture_output=True, text=True, check=True)
        output_msg = res.stdout.strip()
    else:
        output_msg = "Repozytorium nie jest repozytorium git, nie wykonano git pull."
    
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
            
    return output_msg
