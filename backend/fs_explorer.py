# ==============================================================================
# BEZPIECZNY EKSPLORATOR STRUKTURY SYSTEMU PLIKÓW (REQ-FS-EXP-01)
#
# Analiza Architektoniczna i Bezpieczeństwa (CWE-22 & Headless Navigation):
# 1. Kontekst Zastosowania:
#    Umożliwia wybór katalogu projektu w UI bez konieczności instalowania bibliotek GUI
#    (np. tkinter) i bez polegania na natywnym oknie dialogowym OS. Kluczowe przy wdrożeniach
#    serwerowych (Linux/Docker) i obsłudze aplikacji przez sieć lokalną (LAN).
# 2. Wieloplatformowa Abstrakcja Korzenia (Root & Drive Abstraction):
#    - Windows: Automatyczne skanowanie liter dysków logicznych (A:\ do Z:\).
#    - Linux / macOS: Jednolity punkt montowania '/' (Root).
# 3. Zabezpieczenia i Odporność (Defensive Programming):
#    - Wyłączenie podążania za dowiązaniami symbolicznymi ('follow_symlinks=False')
#      zapobiega pętlom rekurencyjnym i nieautoryzowanym ucieczkom z katalogu roboczego.
#    - Filtrowanie zasobów systemowych: Ukrywanie folderów takich jak 'System Volume Information',
#      '$Recycle.Bin' czy 'pagefile.sys', których odczyt wywołuje PermissionError.
#    - Generowanie ścieżki okruszkowej (Breadcrumbs) metodą wstecznej iteracji po hierarchii rodziców.
# ==============================================================================

import os
import sys
import string
from pathlib import Path
from typing import Dict, Any, List, Optional


def get_available_drives() -> List[Dict[str, Any]]:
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
