# ==============================================================================
# DEKLARATYWNE PROFILE NARZĘDZIOWE AGENTÓW (REQ-PROF-01 - STACK AS CODE)
#
# Analiza Architektoniczna (Tooling Orchestration & Team Standardization):
# 1. Koncepcja "Stack as Code":
#    Profil stanowi deklaratywną specyfikację zestawu skilli wymaganych dla danej
#    roli inżynierskiej (Fullstack, AI Architect, Cloud DevOps). Zapewnia to
#    powtarzalność środowiska wytwórczego i eliminuje problem "u mnie działa".
# 2. Architektura Utrwalania (Persistence Strategy):
#    - Ścieżka dynamiczna: '%APPDATA%/AgentsSkillsManager/profiles.json'.
#    - Fallback: Zasób spakowany wewnątrz pliku wykonywalnego PyInstaller (get_resource_path).
#    - Ochrona integralności: Profile bazowe posiadają flagę 'is_builtin=True',
#      co uniemożliwia ich usunięcie przez API użytkownika.
# 3. Odporna Orkiestracja Instalacji (install_profile_skills):
#    - Indeksacja katalogu skilli do mapy asocjacyjnej O(1) zapobiega degradacji wydajności.
#    - Odporność na brakujące zależności: Jeśli skill został usunięty z repozytoriów,
#      instalator odnotowuje wpis w 'failed' i kontynuuje instalację pozostałych elementów.
# ==============================================================================

import os
import json
import logging
import uuid
from pathlib import Path
from typing import List, Dict, Any, Optional

from backend.config import DATA_DIR, get_resource_path
from backend.skills import install_skill, load_skills

logger = logging.getLogger(__name__)

PROFILES_PATH = Path(DATA_DIR) / "profiles.json"

DEFAULT_PROFILES = [
    {
        "id": "fullstack-web",
        "name": "Fullstack Web & UI Stack",
        "description": "Najwyższej klasy projektowanie UI/UX, animacje oraz nowoczesny frontend i styling.",
        "skills": ["frontend-design", "impeccable", "ui-ux-pro-max-skills"],
        "is_builtin": True
    },
    {
        "id": "python-ai-architect",
        "name": "Python 3.12+ & AI Agent Stack",
        "description": "Architektura nowoczesnego Pythona (FastAPI/uv/ruff), orkiestracja agentów oraz audyt bezpieczeństwa.",
        "skills": ["python-pro", "007", "taste-skills"],
        "is_builtin": True
    },
    {
        "id": "devops-cloud-automation",
        "name": "DevOps & Cloud Superpowers",
        "description": "Automatyzacja workflow, konteneryzacja, inspekcja bezpieczeństwa oraz narzędzia terminalowe.",
        "skills": ["obra-superpowers-skills", "security-auditor"],
        "is_builtin": True
    }
]

def load_profiles() -> List[Dict[str, Any]]:
    if not PROFILES_PATH.exists():
        fallback = get_resource_path("profiles.json")
        if os.path.exists(fallback):
            try:
                with open(fallback, "r", encoding="utf-8") as f:
                    profs = json.load(f)
                    if isinstance(profs, list):
                        save_profiles(profs)
                        return profs
            except Exception:
                pass
        save_profiles(DEFAULT_PROFILES)
        return DEFAULT_PROFILES
    try:
        with open(PROFILES_PATH, "r", encoding="utf-8") as f:
            profiles = json.load(f)
            if not isinstance(profiles, list):
                return DEFAULT_PROFILES
            return profiles
    except Exception as e:
        logger.error("Błąd odczytu profiles.json: %s", e)
        return DEFAULT_PROFILES

def save_profiles(profiles: List[Dict[str, Any]]) -> None:
    try:
        with open(PROFILES_PATH, "w", encoding="utf-8") as f:
            json.dump(profiles, f, indent=2, ensure_ascii=False)
    except Exception as e:
        logger.error("Błąd zapisu profiles.json: %s", e)

def create_profile(name: str, description: str, skills_list: List[str]) -> Dict[str, Any]:
    profiles = load_profiles()
    profile_id = str(uuid.uuid4())[:8]
    new_profile = {
        "id": profile_id,
        "name": name.strip(),
        "description": description.strip(),
        "skills": sorted(list(set(skills_list))),
        "is_builtin": False
    }
    profiles.append(new_profile)
    save_profiles(profiles)
    return new_profile

def delete_profile(profile_id: str) -> bool:
    profiles = load_profiles()
    initial_len = len(profiles)
    filtered = [p for p in profiles if p.get("id") != profile_id or p.get("is_builtin", False)]
    if len(filtered) < initial_len:
        save_profiles(filtered)
        return True
    return False

def install_profile_skills(profile_id: str, targets: str = "gemini,claude", project_path: Optional[str] = None) -> Dict[str, Any]:
    profiles = load_profiles()
    profile = next((p for p in profiles if p.get("id") == profile_id), None)
    if not profile:
        raise ValueError(f"Profil o ID '{profile_id}' nie istnieje.")

    all_skills = load_skills()
    skills_map = {s["name"]: s for s in all_skills}

    installed = []
    failed = []

    for skill_name in profile.get("skills", []):
        skill_data = skills_map.get(skill_name)
        if not skill_data:
            failed.append({"name": skill_name, "reason": "Nie znaleziono skilla w repozytoriach"})
            continue
        try:
            install_skill(
                name=skill_name,
                path=skill_data["path"],
                repo_name=skill_data.get("repo_name", "agentic-awesome-skills"),
                targets=targets,
                project_path=project_path
            )
            installed.append(skill_name)
        except Exception as e:
            logger.error("Błąd instalacji skilla %s z profilu: %s", skill_name, e)
            failed.append({"name": skill_name, "reason": str(e)})

    from backend.adapters import get_cli_engine
    engine = get_cli_engine()
    return {
        "status": "success",
        "profile_id": profile_id,
        "installed": installed,
        "failed": failed,
        "adapter": {
            "engine": engine,
            "available": bool(engine),
            "message": (
                f"Dostępny agent CLI: '{engine}'. Rozpoczęto adaptację skilli profilu w tle."
                if engine else
                "Brak lokalnego agenta CLI (agy/claude). Skille z profilu zainstalowano bez adaptacji AI."
            )
        }
    }
