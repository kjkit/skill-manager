"""
backend.installation_targets
~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Polymorphic target adapters for agent runtime skill installations.
Encapsulates environment-specific folder layouts, hooks, and lifecycle logic
for Google Antigravity (Gemini) and Anthropic Claude Code.
"""
from __future__ import annotations

import abc
import logging
import os
import shutil
import threading
from pathlib import Path
from typing import Dict, Any, List, Optional, Type

from backend.config import CLI_PATH, CLAUDE_PATH, safe_remove, sanitize_skill_name
from backend.adapters import adapt_skill_via_cli, register_hooks, unregister_hooks, get_cli_engine
from backend.skill_identity import SkillIdentity

logger = logging.getLogger(__name__)

COPY_IGNORE = shutil.ignore_patterns(
    '.git', '.github', 'node_modules', '__pycache__', 'venv', 'snyk_scan.*', '*.log'
)


class BaseInstallationTarget(abc.ABC):
    """Abstract interface and common lifecycle for skill installation targets."""

    @property
    @abc.abstractmethod
    def target_id(self) -> str:
        """Unique identifier (e.g. 'gemini', 'claude')."""
        pass

    @property
    @abc.abstractmethod
    def display_name(self) -> str:
        """Human-readable target name."""
        pass

    @abc.abstractmethod
    def get_destination_dir(self, project_path: Optional[str] = None) -> str:
        """Return root skills directory for this target (global or per-project)."""
        pass

    def get_skill_path(self, skill_name: str, project_path: Optional[str] = None) -> str:
        """Return the target destination directory for a specific skill."""
        safe_name = sanitize_skill_name(skill_name)
        return os.path.join(self.get_destination_dir(project_path), safe_name)

    def clean_legacy_paths(self, skill_name: str, project_path: Optional[str] = None) -> None:
        """Clean up any obsolete legacy paths if necessary."""
        pass

    def install(
        self,
        src_path: str,
        skill_name: str,
        identity: SkillIdentity,
        is_customized: bool = False,
        merged_md_content: Optional[str] = None,
        project_path: Optional[str] = None,
        enable_ai_adaptation: bool = True
    ) -> str:
        """
        Deploy skill folder to target destination, attach identity,
        apply customized content if applicable, and trigger async CLI adaptation.
        """
        self.clean_legacy_paths(skill_name, project_path)
        dest_path = self.get_skill_path(skill_name, project_path)

        os.makedirs(os.path.dirname(dest_path), exist_ok=True)
        if os.path.exists(dest_path):
            safe_remove(dest_path)

        shutil.copytree(src_path, dest_path, ignore=COPY_IGNORE)

        # Write embedded .skill-identity.json
        identity.save_to_folder(dest_path)

        # Apply 3-way merged user modifications if customized
        if is_customized and merged_md_content:
            target_md = os.path.join(dest_path, "SKILL.md")
            Path(target_md).write_text(merged_md_content, encoding="utf-8")

        # Async AI CLI adaptation hook
        if enable_ai_adaptation:
            self._trigger_async_adaptation(dest_path, skill_name)

        return dest_path

    def uninstall(self, skill_name: str, project_path: Optional[str] = None) -> None:
        """Remove installed skill folder and unregister associated agent hooks."""
        self.clean_legacy_paths(skill_name, project_path)
        dest_path = self.get_skill_path(skill_name, project_path)
        if os.path.exists(dest_path):
            safe_remove(dest_path)
        try:
            unregister_hooks(skill_name, self.target_id)
        except Exception as e:
            logger.warning("Failed to unregister hooks for %s on %s: %s", skill_name, self.target_id, e)

    def list_installed_names(self, project_path: Optional[str] = None) -> List[str]:
        """List directory names currently present in target skills folder."""
        target_dir = self.get_destination_dir(project_path)
        if not os.path.exists(target_dir) or not os.path.isdir(target_dir):
            return []
        try:
            return [
                name for name in os.listdir(target_dir)
                if os.path.isdir(os.path.join(target_dir, name)) and not name.startswith('.')
            ]
        except Exception as e:
            logger.warning("Error reading skills from %s: %s", target_dir, e)
            return []

    def _trigger_async_adaptation(self, dest_path: str, skill_name: str) -> None:
        """Spawn daemon thread to adapt skill commands and register hooks."""
        def _adapt():
            engine = get_cli_engine()
            try:
                if engine:
                    logger.info(
                        "[InstallationTarget:%s] Adapting skill '%s' via CLI engine '%s'...",
                        self.target_id, skill_name, engine
                    )
                else:
                    logger.info(
                        "[InstallationTarget:%s] No CLI engine found in PATH. Adaptation skipped for '%s'.",
                        self.target_id, skill_name
                    )
                hooks_config = adapt_skill_via_cli(dest_path, skill_name, target=self.target_id)
                if hooks_config:
                    register_hooks(skill_name, self.target_id, hooks_config)
            except Exception as e:
                logger.warning(
                    "Background AI adaptation error for %s on %s: %s",
                    skill_name, self.target_id, e
                )

        threading.Thread(target=_adapt, daemon=True).start()


class AntigravityTarget(BaseInstallationTarget):
    """Target adapter for Google Antigravity / Gemini CLI."""

    @property
    def target_id(self) -> str:
        return "gemini"

    @property
    def display_name(self) -> str:
        return "Google Antigravity (Gemini)"

    def get_destination_dir(self, project_path: Optional[str] = None) -> str:
        if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
            return os.path.join(project_path, ".agents", "skills")
        return os.path.join(CLI_PATH, "skills")

    def clean_legacy_paths(self, skill_name: str, project_path: Optional[str] = None) -> None:
        if not project_path:
            legacy_path = os.path.join(CLI_PATH, skill_name)
            if os.path.exists(legacy_path):
                safe_remove(legacy_path)


class ClaudeTarget(BaseInstallationTarget):
    """Target adapter for Anthropic Claude Code CLI."""

    @property
    def target_id(self) -> str:
        return "claude"

    @property
    def display_name(self) -> str:
        return "Claude Code"

    def get_destination_dir(self, project_path: Optional[str] = None) -> str:
        if project_path and os.path.exists(project_path) and os.path.isdir(project_path):
            return os.path.join(project_path, ".claude", "skills")
        return CLAUDE_PATH


_TARGET_REGISTRY: Dict[str, BaseInstallationTarget] = {
    "gemini": AntigravityTarget(),
    "claude": ClaudeTarget(),
}


def get_target_adapter(target_name: str) -> Optional[BaseInstallationTarget]:
    """Retrieve target adapter by identifier ('gemini', 'claude')."""
    return _TARGET_REGISTRY.get(target_name.strip().lower())


def get_all_target_adapters() -> Dict[str, BaseInstallationTarget]:
    """Return dictionary of all registered target adapters."""
    return dict(_TARGET_REGISTRY)


def register_target_adapter(adapter: BaseInstallationTarget) -> None:
    """Register custom installation target adapter."""
    _TARGET_REGISTRY[adapter.target_id.lower()] = adapter
