"""
backend.fs_explorer
~~~~~~~~~~~~~~~~~~~

FileSystem and Repository explorer module.
Handles:
1. In-app filesystem directory picker and quick links navigation (`browse_directory`).
2. Repository file preview, directory tree browsing and breadcrumbs generation (`render_explore_path`, `format_size`).
"""
from __future__ import annotations

import datetime
import html as html_lib
import json
import logging
import os
import string
import sys
from pathlib import Path
from typing import Dict, Any, List, Optional
from urllib.parse import quote

from fastapi import HTTPException
from fastapi.responses import HTMLResponse

from backend.config import FRONTEND_DIR, REPO_PATH
from backend.repositories import get_repositories

logger = logging.getLogger(__name__)


# ==============================================================================
# SECTION 1: NATIVE FILE SYSTEM BROWSER (Project folder picker)
# ==============================================================================

def get_available_drives() -> List[Dict[str, Any]]:
    """Return list of available storage drives on the host machine."""
    drives = []
    if sys.platform == 'win32':
        for letter in string.ascii_uppercase:
            drive_path = f'{letter}:\\'
            if os.path.exists(drive_path):
                drives.append({
                    'name': f'Dysk ({letter}:)',
                    'path': drive_path,
                    'is_drive': True
                })
    else:
        drives.append({
            'name': 'Root (/)',
            'path': '/',
            'is_drive': True
        })
    return drives


def get_quick_links() -> List[Dict[str, str]]:
    """Return common quick navigation targets (Drives, Projects, Desktop, Documents, Home)."""
    links = []
    drives = get_available_drives()
    for d in drives:
        links.append({
            'name': d['name'],
            'path': d['path'],
            'icon': 'drive'
        })
    for p_cand in [r'C:\Projekty', r'D:\Projekty', str(Path.home() / 'Projekty')]:
        if os.path.exists(p_cand) and os.path.isdir(p_cand):
            links.append({
                'name': 'Projekty',
                'path': p_cand,
                'icon': 'projects'
            })
            break
    desktop = str(Path.home() / 'Desktop')
    if os.path.exists(desktop):
        links.append({
            'name': 'Pulpit',
            'path': desktop,
            'icon': 'desktop'
        })
    docs = str(Path.home() / 'Documents')
    if os.path.exists(docs):
        links.append({
            'name': 'Dokumenty',
            'path': docs,
            'icon': 'documents'
        })
    home = str(Path.home())
    if os.path.exists(home):
        links.append({
            'name': 'Home (~)',
            'path': home,
            'icon': 'home'
        })
    return links


def build_breadcrumbs(target_path: str) -> List[Dict[str, str]]:
    """Build breadcrumb chain from given directory path."""
    p = Path(target_path).resolve()
    curr = p
    trail = []
    while True:
        name = curr.name
        if not name:
            name = str(curr)
        trail.append({'name': name, 'path': str(curr)})
        parent = curr.parent
        if parent == curr:
            break
        curr = parent
    trail.reverse()
    return trail


def browse_directory(target_path: Optional[str] = None) -> Dict[str, Any]:
    """Browse host directory tree for the project selection modal."""
    quick_links = get_quick_links()
    if not target_path or target_path.strip() in ['', 'drives', 'computer', 'mycomputer']:
        drives = get_available_drives()
        return {
            'current_path': '',
            'is_root': True,
            'parent_path': None,
            'breadcrumbs': [{'name': 'Ten Komputer', 'path': ''}],
            'quick_links': quick_links,
            'directories': drives,
            'error': None
        }
    clean_path = os.path.expanduser(target_path.strip().strip('"').strip("'"))
    if len(clean_path) == 2 and clean_path[1] == ':' and clean_path[0].isalpha():
        clean_path = clean_path + '\\'
    if not os.path.exists(clean_path):
        return {
            'current_path': clean_path,
            'is_root': False,
            'parent_path': None,
            'breadcrumbs': build_breadcrumbs(clean_path) if os.path.isabs(clean_path) else [],
            'quick_links': quick_links,
            'directories': [],
            'error': f'Podana ścieżka nie istnieje: {clean_path}'
        }
    if not os.path.isdir(clean_path):
        clean_path = os.path.dirname(clean_path)
    abs_path = os.path.abspath(clean_path)
    parent = str(Path(abs_path).parent)
    if parent == abs_path:
        parent = ''
    breadcrumbs = build_breadcrumbs(abs_path)
    directories = []
    error_msg = None
    ignored = ['$', 'System Volume Information', 'Recovery', 'pagefile.sys']
    try:
        with os.scandir(abs_path) as it:
            for entry in it:
                try:
                    if entry.is_dir(follow_symlinks=False):
                        if any(entry.name.startswith(ign) for ign in ignored):
                            continue
                        directories.append({
                            'name': entry.name,
                            'path': entry.path,
                            'is_drive': False
                        })
                except (PermissionError, OSError):
                    continue
        directories.sort(key=lambda d: d['name'].lower())
    except PermissionError:
        error_msg = 'Brak uprawnień dostępu do tego katalogu.'
    except Exception as e:
        error_msg = str(e)
    return {
        'current_path': abs_path,
        'is_root': False,
        'parent_path': parent,
        'breadcrumbs': breadcrumbs,
        'quick_links': quick_links,
        'directories': directories,
        'error': error_msg
    }


# ==============================================================================
# SECTION 2: REPOSITORY FILE & DIRECTORY EXPLORER
# ==============================================================================

def format_size(size_bytes: float | int) -> str:
    """Format file size in human readable string (B, KB, MB, GB)."""
    if size_bytes == 0:
        return "-"
    for unit in ['B', 'KB', 'MB', 'GB']:
        if size_bytes < 1024.0:
            return f"{size_bytes:.1f} {unit}"
        size_bytes /= 1024.0
    return f"{size_bytes:.1f} GB"


def render_explore_path(path: str = "") -> HTMLResponse:
    """
    Render directory tree or file preview as an HTMLResponse.
    Validates boundary containment to prevent directory traversal outside repository paths.
    """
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
        if len(items) == 0:
            items_rows = '<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 40px;">Ten folder jest pusty.</td></tr>'
        else:
            rows_list = []
            for item in items:
                size_str = format_size(item["size"]) if not item["is_dir"] else "Folder"
                icon = (
                    '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#a78bfa" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 10px; display: inline-block; vertical-align: middle;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>'
                    if item["is_dir"]
                    else '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 10px; display: inline-block; vertical-align: middle;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>'
                )
                safe_url = html_lib.escape(item["url"], quote=True)
                safe_name = html_lib.escape(item["name"], quote=True)
                safe_mod_time = html_lib.escape(str(item["mod_time"]), quote=True)
                rows_list.append(f"""
                <tr data-url="{safe_url}" onclick="window.location.href=this.dataset.url" style="cursor: pointer;">
                    <td>{icon}<span style="vertical-align: middle;">{safe_name}</span></td>
                    <td style="color: var(--text-secondary);">{size_str}</td>
                    <td style="color: var(--text-muted);">{safe_mod_time}</td>
                </tr>
                """)
            items_rows = "".join(rows_list)

        # Build breadcrumbs
        breadcrumbs_html = '<a href="/explore/">Root</a>'
        accumulated = ""
        for part in parts:
            accumulated += f"/{quote(part)}"
            safe_part = html_lib.escape(part, quote=True)
            breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <a href="/explore{accumulated}">{safe_part}</a>'

        with open(os.path.join(FRONTEND_DIR, "explore_dir.html"), "r", encoding="utf-8") as f:
            template = f.read()

        html = template
        html = html.replace("{path_title}", html_lib.escape(path or "Główny katalog", quote=True))
        html = html.replace("{breadcrumbs_html}", breadcrumbs_html)
        html = html.replace("{folder_name}", html_lib.escape(os.path.basename(path) if path else "Główny katalog", quote=True))
        html = html.replace("{items_rows}", items_rows)
        html = html.replace("{js_current_path}", json.dumps(path))
        return HTMLResponse(html)
    else:
        try:
            with open(full_path, "r", encoding="utf-8", errors="replace") as f:
                content = f.read()
            size_str = format_size(os.path.getsize(full_path))
            mod_time = datetime.datetime.fromtimestamp(os.path.getmtime(full_path)).strftime('%Y-%m-%d %H:%M:%S')
            escaped_content = html_lib.escape(content, quote=False)

            # Build breadcrumbs
            breadcrumbs_html = '<a href="/explore/">Root</a>'
            accumulated = ""
            for part in parts:
                accumulated += f"/{quote(part)}"
                safe_part = html_lib.escape(part, quote=True)
                if part == parts[-1]:
                    breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <span style="color: var(--text-primary); font-weight: 500;">{safe_part}</span>'
                else:
                    breadcrumbs_html += f' <span style="color: var(--text-muted);">/</span> <a href="/explore{accumulated}">{safe_part}</a>'

            parent_path = "/".join(parts[:-1])

            with open(os.path.join(FRONTEND_DIR, "explore_file.html"), "r", encoding="utf-8") as f:
                template = f.read()

            html = template
            html = html.replace("{file_name}", html_lib.escape(parts[-1], quote=True))
            html = html.replace("{parent_path}", html_lib.escape(parent_path, quote=True))
            html = html.replace("{breadcrumbs_html}", breadcrumbs_html)
            html = html.replace("{size_str}", html_lib.escape(size_str, quote=True))
            html = html.replace("{mod_time}", html_lib.escape(mod_time, quote=True))
            html = html.replace("{content_escaped}", escaped_content)
            html = html.replace("{js_parent_path}", json.dumps(parent_path))
            html = html.replace("{js_file_name}", json.dumps(parts[-1]))
            return HTMLResponse(html)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Błąd odczytu pliku: {str(e)}")
