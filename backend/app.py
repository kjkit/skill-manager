from __future__ import annotations
import os
import datetime
import json
import subprocess
import logging
import threading
import uvicorn
from fastapi import FastAPI, Query, HTTPException
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

logger = logging.getLogger(__name__)

from pydantic import BaseModel
from typing import Optional, List, Dict, Any, Union

from backend.config import BASE_DIR, REPO_PATH, CLI_PATH, FRONTEND_DIR, CREATE_NO_WINDOW
from backend.repositories import (
    get_repositories, add_repository, remove_repository, update_repository,
    fetch_all_repositories_stars, auto_sync_repositories_in_background,
    resolve_repo_path
)
from backend.skills import (
    load_skills, get_installed_skills, install_skill, uninstall_skill,
    get_installed_metadata, read_installed_skill_content, save_installed_skill_content,
    get_skill_bundle_data, get_skill_zip_bytes,
    invalidate_skills_cache
)
from backend.select_folder import pick_folder

# ==============================================================================
# BRAMA API I KONTROLER APLIKACJI BACKENDOWEJ (API GATEWAY & CONTROLLER)
#
# Analiza Architektoniczna (REQ-API-GW-01):
# 1. Wzorzec API Gateway:
#    FastAPI pełni rolę centralnego punktu wejścia dla zapytań SPA (Single Page Application)
#    oraz aplikacji okienkowej pywebview. Hermetyzuje moduły domenowe (skills, repositories,
#    adapters, security, profiles, rules_guard) za jednolitym interfejsem REST.
# 2. Polityka Przeciwdziałania Nieaktualnemu Cache (Cache Invalidation):
#    Middleware 'add_no_cache_headers' wymusza nagłówki 'Cache-Control: no-store, no-cache'.
#    W aplikacjach WebView wbudowane mechanizmy cachowania potrafiły serwować stare wersje
#    metadanych po instalacji skilla, powodując desynchronizację stanu UI i dysku.
# 3. Asynchroniczny Rozruch Tła (_background_startup):
#    Klonowanie repozytoriów i pobieranie gwiazdek GitHub realizowane jest w osobnym wątku
#    typu daemon, gwarantując natychmiastowy czas odpowiedzi serwera przy uruchomieniu (<50ms).
# ==============================================================================

# Inicjalizacja synchronizacji domyślnego repozytorium oraz gwiazdek w tle
def _background_startup():
    auto_sync_repositories_in_background()
    fetch_all_repositories_stars()

threading.Thread(target=_background_startup, daemon=True).start()

app = FastAPI(title="AgentsSkillsManager")
@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return Response(status_code=204)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class NoCacheMiddleware:
    """Czysty middleware ASGI eliminujacy blad BaseHTTPMiddleware + TaskGroup (ExceptionGroup) w Starlette."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                headers.append((b"cache-control", b"no-store, no-cache, must-revalidate, max-age=0"))
                headers.append((b"pragma", b"no-cache"))
                headers.append((b"expires", b"0"))
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_wrapper)

app.add_middleware(NoCacheMiddleware)

import sys
STARTUP_TIMESTAMP = datetime.datetime.now()

# Mount static files folder
app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")

@app.get("/api/health")
def api_health():
    return {"status": "ok"}

@app.get("/api/sync-status")
def api_sync_status():
    from backend.repositories import get_sync_status
    return get_sync_status()

@app.get("/")
def get_index():
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))

@app.get("/api/diagnostics")
def api_get_diagnostics():
    from backend.adapters import get_cli_engine
    from backend.repositories import load_stars_cache
    
    skills = load_skills()
    repos = get_repositories()
    installed = get_installed_skills()
    stars_cache = load_stars_cache()
    uptime = (datetime.datetime.now() - STARTUP_TIMESTAMP).total_seconds()
    
    return {
        "status": "healthy",
        "total_skills": len(skills),
        "repositories_count": len(repos),
        "installed_gemini_count": len(installed.get("gemini", [])),
        "installed_claude_count": len(installed.get("claude", [])),
        "stars_cached_repos": len(stars_cache),
        "uptime_seconds": round(uptime, 1),
        "cli_engine": get_cli_engine(),
        "platform": sys.platform,
        "python_version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "timestamp": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    }

@app.get("/api/skills")
def api_get_skills(force: bool = False):
    return load_skills(force_reload=force)

@app.get("/api/installed")
def api_get_installed(project_path: str = Query(None)):
    return get_installed_skills(project_path)

# ==============================================================================
# ENDPOINTY INSTALACJI I ZARZĄDZANIA CYKLEM ŻYCIA SKILLI (REQ-API-INST-01)
#
# Przepływ Danych (Data Flow & Contract):
# 1. Walidacja Wejścia: Parametry 'name', 'path', 'repo_name', 'targets' oraz opcjonalny 'project_path'.
# 2. Wywołanie Warstwy Domenowej: 'backend.skills.install_skill()' kopiuje pliki,
#    aktualizuje metadane i uruchamia adaptację AI w tle.
# 3. Zwracany Obiekt Odpowiedzi:
#    - 'status': "success" | "error"
#    - 'adapter': Informacja telemetryczna o silniku CLI (agy / claude) i statusie adaptacji.
# 4. Kody Błędów:
#    - HTTP 404: Brak pliku źródłowego SKILL.md w repozytorium.
#    - HTTP 500: Błąd uprawnień I/O systemu plików lub uszkodzone archiwum.
# ==============================================================================

@app.post("/api/install")
def api_post_install_skill(
    name: str = Query(...), 
    path: str = Query(...), 
    repo_name: str = Query("agentic-awesome-skills"), 
    targets: str = Query("gemini,claude"),
    project_path: str = Query(None)
):
    try:
        adapter_info = install_skill(name, path, repo_name, targets, project_path)
        return {
            "status": "success",
            "message": f"Skill '{name}' installed successfully.",
            "adapter": adapter_info
        }
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/uninstall")
def api_post_uninstall_skill(
    name: str = Query(...), 
    targets: str = Query("gemini,claude"),
    project_path: str = Query(None),
    path: str = Query(None),
    repo_name: str = Query(None)
):
    try:
        uninstall_skill(name, targets, project_path, path, repo_name)
        return {"status": "success", "message": f"Skill '{name}' uninstalled successfully from selected targets."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/validate_project_path")
def api_validate_project_path(path: str = Query(...)):
    if not path:
        return {"valid": False, "reason": "Ścieżka nie może być pusta."}
    if os.path.exists(path) and os.path.isdir(path):
        return {"valid": True, "path": os.path.abspath(path)}
    else:
        return {"valid": False, "reason": "Folder nie istnieje lub nie jest katalogiem."}

def select_folder_native():
    try:
        ps_code = (
            "[System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms') | Out-Null; "
            "$f = New-Object System.Windows.Forms.FolderBrowserDialog; "
            "$f.Description = 'Wybierz folder projektu'; "
            "$f.ShowNewFolderButton = $true; "
            "if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { "
            "  [Console]::WriteLine($f.SelectedPath) "
            "}"
        )
        cmd = ["powershell", "-NoProfile", "-Sta", "-ExecutionPolicy", "Bypass", "-Command", ps_code]
        res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", creationflags=CREATE_NO_WINDOW)
        out = res.stdout.strip()
        if out and os.path.exists(out) and os.path.isdir(out):
            return os.path.abspath(out)
        return None
    except Exception as e:
        logger.warning("Folder picker error: %s", e)
        return None

from backend.fs_explorer import browse_directory

@app.get("/api/fs/browse")
def api_fs_browse(path: Optional[str] = None):
    try:
        return browse_directory(path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/select_project_folder")
def api_select_project_folder():
    try:
        selected_path = select_folder_native()
        if selected_path:
            return {"status": "success", "path": selected_path}
        return {"status": "cancelled", "path": None}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/repositories")
def api_get_repos():
    repos = get_repositories()
    results = []
    for r in repos:
        repo_data = dict(r)
        repo_path = resolve_repo_path(r.get("name"), r.get("path"))
        is_downloaded = bool(repo_path and os.path.exists(repo_path) and os.path.isdir(repo_path) and os.listdir(repo_path))
        repo_data["is_downloaded"] = is_downloaded
        repo_data["path"] = repo_path
        if repo_path and is_downloaded:
            scan_json = os.path.join(repo_path, "snyk_scan.json")
            if os.path.exists(scan_json):
                try:
                    with open(scan_json, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    status = data.get("status", "clean")
                    if status == "scanning":
                        from backend.repositories import is_repo_scanning, run_snyk_scan
                        if not is_repo_scanning(repo_path):
                            run_snyk_scan(repo_path)
                            try:
                                with open(scan_json, "r", encoding="utf-8") as f:
                                    data = json.load(f)
                                status = data.get("status", "clean")
                            except Exception:
                                status = "clean"

                    repo_data["snyk_status"] = status
                    repo_data["snyk_scan_time"] = data.get("scan_time", "")
                    
                    total_findings = 0
                    vulnerable_skills_count = 0
                    skills_dict = data.get("skills", {})
                    for sk, sk_data in skills_dict.items():
                        findings_count = len(sk_data.get("findings", []))
                        if findings_count > 0 or sk_data.get("status") == "vulnerable":
                            vulnerable_skills_count += 1
                            total_findings += findings_count
                    
                    repo_data["snyk_vulnerabilities"] = total_findings
                    repo_data["snyk_vulnerable_skills"] = vulnerable_skills_count
                except Exception:
                    repo_data["snyk_status"] = "error"
                    repo_data["snyk_vulnerabilities"] = 0
                    repo_data["snyk_vulnerable_skills"] = 0
            else:
                repo_data["snyk_status"] = "not_scanned"
                repo_data["snyk_vulnerabilities"] = 0
                repo_data["snyk_vulnerable_skills"] = 0
        else:
            repo_data["snyk_status"] = "not_scanned"
            repo_data["snyk_vulnerabilities"] = 0
            repo_data["snyk_vulnerable_skills"] = 0
        results.append(repo_data)
    return results

@app.post("/api/repositories/scan")
def api_post_scan_repository(name: Optional[str] = Query(None)):
    try:
        from backend.repositories import run_snyk_scan
        repos = get_repositories()
        if name:
            repo = next((r for r in repos if r.get("name") == name), None)
            if not repo or not repo.get("path") or not os.path.exists(repo.get("path")):
                raise HTTPException(status_code=404, detail=f"Repository '{name}' not found or path does not exist.")
            run_snyk_scan(repo.get("path"))
            return {"status": "success", "message": f"Scan completed for repository '{name}'."}
        else:
            for r in repos:
                p = r.get("path")
                if p and os.path.exists(p):
                    run_snyk_scan(p)
            return {"status": "success", "message": "Scan completed for all repositories."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/repositories/add")
def api_post_add_repository(url: str = Query(...), name: str = Query(None)):
    try:
        new_name = add_repository(url, name)
        invalidate_skills_cache()
        return {"status": "success", "message": f"Repository '{new_name}' added successfully."}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/repositories/remove")
def api_post_remove_repository(name: str = Query(...)):
    try:
        remove_repository(name)
        invalidate_skills_cache()
        return {"status": "success", "message": f"Repository '{name}' removed."}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/repositories/rename")
def api_post_rename_repository(old_name: str = Query(...), new_name: str = Query(...)):
    try:
        from backend.repositories import rename_repository
        rename_repository(old_name, new_name)
        invalidate_skills_cache()
        return {"status": "success", "message": f"Repository '{old_name}' renamed to '{new_name}'."}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/repositories/update")
def api_post_update_repository(name: str = Query(...)):
    try:
        output_msg = update_repository(name)
        invalidate_skills_cache()
        return {"status": "success", "message": "Repository updated successfully", "output": output_msg}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/repositories/refresh_stars")
def api_refresh_stars():
    try:
        fetch_all_repositories_stars()
        invalidate_skills_cache()
        return {"status": "success", "message": "GitHub stars refreshed successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/installed-meta")
def api_get_meta(project_path: Optional[str] = Query(None)):
    return get_installed_metadata(project_path)

class SkillSaveRequest(BaseModel):
    name: str
    content: str
    path: Optional[str] = None
    repo_name: Optional[str] = None
    project_path: Optional[str] = None

@app.get("/api/skills/content")
def api_get_skill_content(
    name: str = Query(...),
    path: Optional[str] = Query(None),
    repo_name: Optional[str] = Query(None),
    project_path: Optional[str] = Query(None)
):
    try:
        data = read_installed_skill_content(name, path, repo_name, project_path)
        return data
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/skills/content")
def api_save_skill_content(req: SkillSaveRequest):
    try:
        res = save_installed_skill_content(req.name, req.content, req.path, req.repo_name, req.project_path)
        return res
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/skills/bundle")
def api_get_skill_bundle(
    name: str = Query(...),
    path: Optional[str] = Query(None),
    repo_name: Optional[str] = Query(None),
    project_path: Optional[str] = Query(None)
):
    """Zwraca spakowaną listę plików skilla z ich zawartością dla instalacji po stronie klienta (Web File System Access API)."""
    try:
        data = get_skill_bundle_data(name, path, repo_name, project_path)
        return data
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/skills/download-zip")
def api_download_skill_zip(
    name: str = Query(...),
    path: Optional[str] = Query(None),
    repo_name: Optional[str] = Query(None),
    project_path: Optional[str] = Query(None)
):
    """Pobiera archiwum ZIP skilla bezpośrednio w przeglądarce."""
    try:
        zip_bytes = get_skill_zip_bytes(name, path, repo_name, project_path)
        return Response(
            content=zip_bytes,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{name}.zip"'}
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/status")
@app.get("/api/status")
def get_status():
    return {"status": "ok"}

@app.get("/api/open-folder")
def api_open_folder(path: str = Query(...)):
    repos = get_repositories()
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
                
    abs_repo = os.path.realpath(repo_path)
    full_path = os.path.realpath(os.path.join(repo_path, relative_path))
    
    if not (full_path == abs_repo or full_path.startswith(abs_repo + os.sep)):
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

# Explorer templates rendering helper
def format_size(size_bytes):
    if size_bytes == 0:
        return "-"
    for unit in ['B', 'KB', 'MB', 'GB']:
        if size_bytes < 1024.0:
            return f"{size_bytes:.1f} {unit}"
        size_bytes /= 1024.0
    return f"{size_bytes:.1f} GB"

@app.get("/explore", response_class=HTMLResponse)
@app.get("/explore/", response_class=HTMLResponse)
@app.get("/explore/{path:path}", response_class=HTMLResponse)
def explore_path(path: str = ""):
    repos = get_repositories()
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
                
    abs_repo = os.path.realpath(repo_path)
    full_path = os.path.realpath(os.path.join(repo_path, relative_path))
    
    if not (full_path == abs_repo or full_path.startswith(abs_repo + os.sep)):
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
            
        # Format directory list rows
        items_rows = ""
        if len(items) == 0:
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
                <tr onclick="window.location.href='{item["url"]}'" style="cursor: pointer;">
                    <td>{icon}<span style="vertical-align: middle;">{item["name"]}</span></td>
                    <td style="color: var(--text-secondary);">{size_str}</td>
                    <td style="color: var(--text-muted);">{item["mod_time"]}</td>
                </tr>
                """
        
        # Build breadcrumbs
        breadcrumbs_html = '<a href="/explore/">Root</a>'
        accumulated = ""
        for part in parts:
            accumulated += f"/{part}"
            breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <a href="/explore{accumulated}">{part}</a>'
            
        with open(os.path.join(FRONTEND_DIR, "explore_dir.html"), "r", encoding="utf-8") as f:
            template = f.read()
            
        html = template
        html = html.replace("{path_title}", path or "Główny katalog")
        html = html.replace("{breadcrumbs_html}", breadcrumbs_html)
        html = html.replace("{folder_name}", os.path.basename(path) if path else "Główny katalog")
        html = html.replace("{items_rows}", items_rows)
        html = html.replace("{js_current_path}", json.dumps(path))
        return HTMLResponse(html)
    else:
        try:
            with open(full_path, "r", encoding="utf-8", errors="replace") as f:
                content = f.read()
            size_str = format_size(os.path.getsize(full_path))
            mod_time = datetime.datetime.fromtimestamp(os.path.getmtime(full_path)).strftime('%Y-%m-%d %H:%M:%S')
            escaped_content = content.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            
            # Build breadcrumbs
            breadcrumbs_html = '<a href="/explore/">Root</a>'
            accumulated = ""
            for part in parts:
                accumulated += f"/{part}"
                if part == parts[-1]:
                    breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <span style="color: var(--text-primary); font-weight: 500;">{part}</span>'
                else:
                    breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <a href="/explore{accumulated}">{part}</a>'
                    
            parent_path = "/".join(parts[:-1])
            
            with open(os.path.join(FRONTEND_DIR, "explore_file.html"), "r", encoding="utf-8") as f:
                template = f.read()
                
            html = template
            html = html.replace("{file_name}", parts[-1])
            html = html.replace("{parent_path}", parent_path)
            html = html.replace("{breadcrumbs_html}", breadcrumbs_html)
            html = html.replace("{size_str}", size_str)
            html = html.replace("{mod_time}", mod_time)
            html = html.replace("{content_escaped}", escaped_content)
            html = html.replace("{js_parent_path}", json.dumps(parent_path))
            html = html.replace("{js_file_name}", json.dumps(parts[-1]))
            return HTMLResponse(html)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Błąd odczytu pliku: {str(e)}")

# -------------------------------------------------------------
# PROFILES API (Kierunek A: Super-Menedżer Skilli)
# -------------------------------------------------------------
from backend.profiles import load_profiles, create_profile, delete_profile, install_profile_skills

class CreateProfileRequest(BaseModel):
    name: str
    description: str
    skills: List[str]

class InstallProfileRequest(BaseModel):
    profile_id: str
    targets: str = "gemini,claude"
    project_path: Optional[str] = None

@app.get("/api/profiles")
def api_get_profiles():
    try:
        return load_profiles()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/profiles")
def api_create_profile(req: CreateProfileRequest):
    try:
        return create_profile(req.name, req.description, req.skills)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/profiles/{profile_id}")
def api_delete_profile(profile_id: str):
    try:
        success = delete_profile(profile_id)
        if not success:
            raise HTTPException(status_code=400, detail="Nie można usunąć wbudowanego profilu.")
        return {"status": "success", "message": "Profil usunięty."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/profiles/install")
def api_install_profile(req: InstallProfileRequest):
    try:
        return install_profile_skills(req.profile_id, req.targets, req.project_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# -------------------------------------------------------------
# RULES GUARD API (Kierunek C: SecOps & Bezpieczeństwo)
# -------------------------------------------------------------
from backend.rules_guard import get_guardrails_status, toggle_guardrail

class ToggleGuardrailRequest(BaseModel):
    rule_id: str
    enable: bool
    project_path: Optional[str] = None

@app.get("/api/guardrails")
def api_get_guardrails(project_path: Optional[str] = None):
    try:
        return get_guardrails_status(project_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/guardrails/toggle")
def api_toggle_guardrail(req: ToggleGuardrailRequest):
    try:
        return toggle_guardrail(req.rule_id, req.enable, req.project_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# -------------------------------------------------------------
# SKILL CRAFTER API (Kierunek A: Kreator Skilla)
# -------------------------------------------------------------
from backend.skills import create_custom_skill

class CreateCustomSkillRequest(BaseModel):
    name: str
    description: str
    category: str = "Programowanie"
    triggers: str = ""
    instructions: str = ""
    targets: str = "gemini,claude"
    project_path: Optional[str] = None

@app.post("/api/skills/create")
def api_create_custom_skill(req: CreateCustomSkillRequest):
    try:
        return create_custom_skill(
            name=req.name,
            description=req.description,
            category=req.category,
            triggers=req.triggers,
            instructions=req.instructions,
            targets=req.targets,
            project_path=req.project_path
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

def ensure_ssl_certs(cert_path: Optional[str] = None, key_path: Optional[str] = None) -> Tuple[Optional[str], Optional[str]]:
    """
    Sprawdza obecność lub automatycznie generuje lokalny certyfikat SSL (Self-Signed)
    do obsługi szyfrowania HTTPS (wymaganego przez przeglądarki dla Web File System Access API).
    """
    if cert_path is None:
        cert_path = os.path.join(BASE_DIR, "cert.pem")
    if key_path is None:
        key_path = os.path.join(BASE_DIR, "key.pem")
        
    if os.path.exists(cert_path) and os.path.exists(key_path):
        return cert_path, key_path
        
    import shutil
    if shutil.which("openssl"):
        try:
            cmd = [
                "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                "-keyout", key_path, "-out", cert_path, "-days", "3650",
                "-subj", "/CN=AgentsSkillsManager"
            ]
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if os.path.exists(cert_path) and os.path.exists(key_path):
                print(f"[SECURE CONTEXT] Pomyślnie wygenerowano certyfikat SSL przez OpenSSL: {cert_path}")
                return cert_path, key_path
        except Exception as e:
            print(f"[WARN] Generowanie certyfikatu OpenSSL nie powiodło się: {e}")

    try:
        from cryptography import x509
        from cryptography.hazmat.backends import default_backend
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        import datetime
        
        private_key = rsa.generate_private_key(
            public_exponent=65537,
            key_size=2048,
            backend=default_backend()
        )
        subject = issuer = x509.Name([
            x509.NameAttribute(x509.oid.NameOID.COMMON_NAME, u'AgentsSkillsManager')
        ])
        now = datetime.datetime.now(datetime.timezone.utc)
        cert = x509.CertificateBuilder().subject_name(
            subject
        ).issuer_name(
            issuer
        ).public_key(
            private_key.public_key()
        ).serial_number(
            x509.random_serial_number()
        ).not_valid_before(
            now
        ).not_valid_after(
            now + datetime.timedelta(days=3650)
        ).sign(private_key, hashes.SHA256(), default_backend())
        
        with open(cert_path, "wb") as f:
            f.write(cert.public_bytes(serialization.Encoding.PEM))
        with open(key_path, "wb") as f:
            f.write(private_key.private_bytes(
                encoding=serialization.Encoding.PEM,
                format=serialization.PrivateFormat.TraditionalOpenSSL,
                encryption_algorithm=serialization.NoEncryption()
            ))
        print(f"[SECURE CONTEXT] Pomyślnie wygenerowano certyfikat SSL przez cryptography: {cert_path}")
        return cert_path, key_path
    except Exception as e:
        print(f"[WARN] Nie udało się wygenerować certyfikatu SSL: {e}")
        return None, None

# ==============================================================================
# PUNKT WEJŚCIA SERWERA APLIKACYJNEGO (APPLICATION RUNTIME ENTRYPOINT)
#
# Decyzja architektoniczna (Infrastruktura i wdrożenie):
# 1. Domyślny bind na '0.0.0.0': Zapewnia interoperacyjność w środowiskach kontenerowych
#    (Docker), serwerowych (Linux / systemd) oraz w sieciach lokalnych, eliminując konieczność
#    modyfikacji kodu przy wdrażaniu na różnych instancjach.
# 2. Tryb Secure Context (HTTPS): Przeglądarki wymagają szyfrowania HTTPS dla Direct File
#    System Access API (instalacja skilli na dysku klienta). Serwer automatycznie uruchamia się
#    z lokalnym certyfikatem SSL, chyba że ustawiono SSL=0.
# ==============================================================================
if __name__ == "__main__":
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    use_ssl = os.environ.get("SSL", "1").lower() not in ("0", "false", "no")
    
    cert_path, key_path = None, None
    if use_ssl:
        cert_path, key_path = ensure_ssl_certs()
        
    if cert_path and key_path:
        print(f"\n====================================================")
        print(f" [SECURE CONTEXT] Uruchamianie serwera HTTPS")
        print(f" -> Adres lokalny: https://127.0.0.1:{port}")
        print(f" -> Adres sieciowy: https://{host}:{port}")
        print(f"====================================================\n")
        uvicorn.run(app, host=host, port=port, ssl_certfile=cert_path, ssl_keyfile=key_path)
    else:
        print(f"\n====================================================")
        print(f" [INSECURE CONTEXT] Uruchamianie serwera HTTP")
        print(f" -> Adres lokalny: http://127.0.0.1:{port}")
        print(f" -> Adres sieciowy: http://{host}:{port}")
        print(f"====================================================\n")
        uvicorn.run(app, host=host, port=port)
