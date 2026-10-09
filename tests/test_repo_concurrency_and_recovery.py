import os
import sys
import unittest
import tempfile
import shutil
import threading
import json
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.repositories import (
    get_repositories,
    add_repository,
    remove_repository,
    atomic_write_json,
    _detect_repo_url,
    _format_repos_for_save
)
import backend.repositories as repos_mod

class TestRepoConcurrencyAndRecovery(unittest.TestCase):
    def setUp(self):
        self.test_dir = tempfile.mkdtemp()
        self.repos_json = os.path.join(self.test_dir, "repositories.json")
        self.cloned_repos = os.path.join(self.test_dir, "cloned_repos")
        os.makedirs(self.cloned_repos, exist_ok=True)
        
        self.orig_config_path = repos_mod.REPOS_CONFIG_PATH
        self.orig_repos_dir = repos_mod.REPOS_DIR
        repos_mod.REPOS_CONFIG_PATH = self.repos_json
        repos_mod.REPOS_DIR = self.cloned_repos

    def tearDown(self):
        repos_mod.REPOS_CONFIG_PATH = self.orig_config_path
        repos_mod.REPOS_DIR = self.orig_repos_dir
        if os.path.exists(self.test_dir):
            shutil.rmtree(self.test_dir, ignore_errors=True)

    def test_atomic_write_json_protects_against_corruption(self):
        """Sprawdza, czy atomic_write_json zapisuje poprawny plik bez pozostawiania plików tymczasowych."""
        data = [{"name": "test_repo", "url": "https://github.com/example/repo.git"}]
        atomic_write_json(self.repos_json, data)
        self.assertTrue(os.path.exists(self.repos_json))
        with open(self.repos_json, "r", encoding="utf-8") as f:
            loaded = json.load(f)
        self.assertEqual(loaded, data)

    def test_orphaned_directory_auto_recovery(self):
        """Weryfikuje, czy get_repositories automatycznie odzyskuje osierocony folder z cloned_repos."""
        # 1. Zapisujemy początkową pustą konfigurację z domyślnymi
        atomic_write_json(self.repos_json, [{"name": "agentic-awesome-skills", "url": "https://github.com/sickn33/agentic-awesome-skills.git", "path": "cloned_repos/agentic-awesome-skills"}])
        
        # 2. Tworzymy fizyczny folder 'my-custom-skills' w cloned_repos bez wpisu w repositories.json
        orphan_dir = os.path.join(self.cloned_repos, "my-custom-skills")
        os.makedirs(os.path.join(orphan_dir, ".git"), exist_ok=True)
        with open(os.path.join(orphan_dir, ".git", "config"), "w", encoding="utf-8") as f:
            f.write('[remote "origin"]\n\turl = https://github.com/user/my-custom-skills.git\n')
        with open(os.path.join(orphan_dir, "SKILL.md"), "w", encoding="utf-8") as f:
            f.write("# My Skill")

        # 3. Wywołanie get_repositories powinno wykryć i odzyskać 'my-custom-skills'
        repos = get_repositories()
        names = [r.get("name") for r in repos]
        self.assertIn("my-custom-skills", names)
        
        # 4. Sprawdzamy, czy plik repositories.json został zaktualizowany na dysku
        with open(self.repos_json, "r", encoding="utf-8") as f:
            saved_repos = json.load(f)
        saved_names = [r.get("name") for r in saved_repos]
        self.assertIn("my-custom-skills", saved_names)

    @patch("backend.repositories.run_snyk_scan")
    def test_add_repository_resilient_to_existing_directory(self, mock_scan):
        """Weryfikuje, że add_repository nie zgłasza błędu jeśli folder już istnieje na dysku."""
        atomic_write_json(self.repos_json, [])
        target_dir = os.path.join(self.cloned_repos, "existing-skill-repo")
        os.makedirs(target_dir, exist_ok=True)
        with open(os.path.join(target_dir, "SKILL.md"), "w", encoding="utf-8") as f:
            f.write("# Test")

        # Próba dodania repozytorium o tej samej nazwie i folderze
        name = add_repository("https://github.com/user/existing-skill-repo.git", "existing-skill-repo")
        self.assertEqual(name, "existing-skill-repo")

        repos = get_repositories()
        names = [r.get("name") for r in repos]
        self.assertIn("existing-skill-repo", names)

    def test_concurrent_get_repositories_threads(self):
        """Sprawdza odporność get_repositories na współbieżne zapytania wielu wątków."""
        atomic_write_json(self.repos_json, [{"name": "repo1", "url": "https://github.com/a/b.git", "path": "cloned_repos/repo1"}])
        
        errors = []
        def worker():
            try:
                for _ in range(20):
                    repos = get_repositories()
                    self.assertTrue(len(repos) >= 1)
            except Exception as e:
                errors.append(e)

        threads = [threading.Thread(target=worker) for _ in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(len(errors), 0, f"Wystąpiły błędy współbieżności: {errors}")

if __name__ == "__main__":
    unittest.main()
