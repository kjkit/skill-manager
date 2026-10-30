import os
import sys
import unittest
import tempfile
import json
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.repositories import (
    resolve_repo_path,
    get_repositories,
    auto_sync_repositories_in_background,
    get_repo_last_commit,
    SYNC_STATUS,
    DEFAULT_REPOSITORIES
)
from backend.config import BASE_DIR, REPOS_DIR

class TestRepoBootstrap(unittest.TestCase):

    def test_default_repositories_paths_are_relative(self):
        """Upewnia się, że domyślne repozytoria posiadają przenośne, względne ścieżki (nie hardcoded absolute)."""
        for r in DEFAULT_REPOSITORIES:
            path = r.get("path")
            self.assertFalse(os.path.isabs(path), f"Path in DEFAULT_REPOSITORIES should be relative: {path}")
            self.assertTrue(path.startswith("cloned_repos/"), f"Path should start with cloned_repos/: {path}")

    def test_resolve_repo_path_resolves_to_absolute(self):
        """Sprawdza czy resolve_repo_path zawsze zwraca ścieżkę absolutną w BASE_DIR/REPOS_DIR."""
        res = resolve_repo_path("agentic-awesome-skills", "cloned_repos/agentic-awesome-skills")
        self.assertTrue(os.path.isabs(res))
        self.assertTrue(res.endswith("agentic-awesome-skills"))

    def test_repositories_json_does_not_contain_hardcoded_drive_letters(self):
        """Weryfikuje, że w pliku repositories.json nie ma bezwzględnych ścieżek z literami dysków (np. C:\\)."""
        repos_json_path = os.path.join(BASE_DIR, "repositories.json")
        if os.path.exists(repos_json_path):
            with open(repos_json_path, "r", encoding="utf-8") as f:
                repos = json.load(f)
            for r in repos:
                path = r.get("path", "")
                self.assertFalse(path.startswith("C:\\") or path.startswith("c:\\"),
                                 f"Repository {r.get('name')} contains hardcoded C:\\ path: {path}")

    @patch("backend.repositories.ensure_repository_cloned")
    @patch("backend.repositories.get_repositories")
    def test_auto_sync_only_targets_default_repo(self, mock_get_repos, mock_ensure_cloned):
        """Weryfikuje, że auto_sync_repositories_in_background pobiera automatycznie tylko repozytoria z 'is_default': True."""
        mock_get_repos.return_value = [
            {
                "name": "agentic-awesome-skills",
                "url": "https://github.com/sickn33/agentic-awesome-skills.git",
                "path": "cloned_repos/agentic-awesome-skills",
                "is_default": True
            },
            {
                "name": "caveman-skills",
                "url": "https://github.com/JuliusBrussee/skills.git",
                "path": "cloned_repos/JuliusBrussee-caveman"
            }
        ]

        with patch("backend.repositories.os.path.exists", return_value=False):
            auto_sync_repositories_in_background()

        # Oczekujemy, że ensure_repository_cloned zostało wywołane tylko RAZ dla domyślnego repozytorium!
        self.assertEqual(mock_ensure_cloned.call_count, 1)
        args, _ = mock_ensure_cloned.call_args
        self.assertEqual(args[0], "https://github.com/sickn33/agentic-awesome-skills.git")

    def test_get_repo_last_commit_none_for_missing(self):
        """Upewnia się, że funkcja zwraca None dla nieistniejących ścieżek."""
        res = get_repo_last_commit("non_existent_directory_xyz")
        self.assertIsNone(res)

    def test_get_repo_last_commit_for_existing_git(self):
        """Sprawdza czy pobieranie informacji o ostatnim commicie zwraca wymagane pola (date, hash, message)."""
        repos = get_repositories()
        cloned_repo = next((r for r in repos if os.path.exists(os.path.join(r.get("path", ""), ".git"))), None)
        if cloned_repo:
            info = get_repo_last_commit(cloned_repo["path"])
            self.assertIsNotNone(info)
            self.assertIn("date", info)
            self.assertIn("hash", info)
            self.assertIn("message", info)
            self.assertTrue(len(info["hash"]) > 0)

if __name__ == "__main__":
    unittest.main()
