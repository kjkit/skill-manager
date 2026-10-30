"""
backend.skill_identity
~~~~~~~~~~~~~~~~~~~~~~

Formalized Value Object and identity resolution for skills.
Encapsulates unique composite keys, metadata serialization,
and on-disk .skill-identity.json lifecycle.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import logging
import os
from dataclasses import dataclass, asdict
from typing import Optional, Dict, Any

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SkillIdentity:
    name: str
    repo_name: str
    path: str
    unique_key: str
    version: str = "1.0.0"
    installed_at: str = ""

    def __post_init__(self):
        if not self.installed_at:
            object.__setattr__(
                self, 
                "installed_at", 
                datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            )
        if not self.unique_key:
            object.__setattr__(self, "unique_key", f"{self.repo_name}:{self.path}")

    @classmethod
    def create(
        cls, 
        name: str, 
        repo_name: str, 
        path: str, 
        version: str = "1.0.0", 
        unique_key: Optional[str] = None
    ) -> SkillIdentity:
        key = unique_key or f"{repo_name}:{path}"
        return cls(
            name=name,
            repo_name=repo_name,
            path=path,
            unique_key=key,
            version=version,
            installed_at=datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> SkillIdentity:
        return cls(
            name=data.get("name", ""),
            repo_name=data.get("repo_name", "unknown"),
            path=data.get("path", ""),
            unique_key=data.get("unique_key") or f"{data.get('repo_name', 'unknown')}:{data.get('path', '')}",
            version=data.get("version", "1.0.0"),
            installed_at=data.get("installed_at", "")
        )

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_folder(cls, folder_path: str) -> Optional[SkillIdentity]:
        """Read .skill-identity.json or .identity.json from a skill directory."""
        for fname in [".skill-identity.json", ".identity.json"]:
            id_file = os.path.join(folder_path, fname)
            if os.path.isfile(id_file):
                try:
                    with open(id_file, "r", encoding="utf-8") as f:
                        data = json.load(f)
                        if isinstance(data, dict) and data.get("repo_name"):
                            return cls.from_dict(data)
                except Exception as e:
                    logger.debug("Failed to parse identity from %s: %s", id_file, e)
        return None

    def save_to_folder(self, folder_path: str) -> bool:
        """Persist .skill-identity.json into destination skill folder."""
        try:
            os.makedirs(folder_path, exist_ok=True)
            id_file = os.path.join(folder_path, ".skill-identity.json")
            with open(id_file, "w", encoding="utf-8") as f:
                json.dump(self.to_dict(), f, indent=2, ensure_ascii=False)
            return True
        except Exception as e:
            logger.warning("Failed to save skill identity to %s: %s", folder_path, e)
            return False


def compute_file_md5(file_path: str) -> Optional[str]:
    """Compute MD5 hash of a file or return None if inaccessible."""
    if not os.path.isfile(file_path):
        return None
    try:
        with open(file_path, "rb") as f:
            return hashlib.md5(f.read()).hexdigest()
    except Exception:
        return None
