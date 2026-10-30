import datetime
import os
import unittest
from unittest.mock import patch

from backend.installation_targets import (
    BaseInstallationTarget,
    AntigravityTarget,
    ClaudeTarget,
    get_target_adapter,
    register_target_adapter,
)
from backend.skill_identity import SkillIdentity


class ConcreteTarget(BaseInstallationTarget):
    @property
    def target_id(self) -> str:
        return "mock_target"

    @property
    def display_name(self) -> str:
        return "Mock Target"

    def get_destination_dir(self, project_path=None) -> str:
        if project_path:
            return os.path.join(project_path, ".mock", "skills")
        return "/global/mock/skills"


class TestBaseInstallationTarget(unittest.TestCase):
    def test_get_skill_path(self):
        target = ConcreteTarget()
        project_path = "/path/to/project"
        skill_name = "test_skill"
        expected_path = os.path.join(project_path, ".mock", "skills", skill_name)
        self.assertEqual(target.get_skill_path(skill_name, project_path), expected_path)

    @patch("os.path.exists", return_value=True)
    @patch("os.path.isdir", return_value=True)
    def test_list_installed_names(self, mock_isdir, mock_exists):
        target = ConcreteTarget()
        with patch("os.listdir", return_value=["skill1", "skill2", ".git"]):
            installed = target.list_installed_names()
            self.assertEqual(installed, ["skill1", "skill2"])


class TestAntigravityTarget(unittest.TestCase):
    @patch("backend.installation_targets.CLI_PATH", "/path/to/cli")
    @patch("os.path.exists", return_value=True)
    @patch("os.path.isdir", return_value=True)
    def test_get_destination_dir_project(self, mock_isdir, mock_exists):
        target = AntigravityTarget()
        project_path = "/path/to/project"
        expected_path = os.path.join(project_path, ".agents", "skills")
        self.assertEqual(target.get_destination_dir(project_path), expected_path)

    @patch("backend.installation_targets.CLI_PATH", "/path/to/cli")
    def test_get_destination_dir_global(self):
        target = AntigravityTarget()
        expected_path = os.path.join("/path/to/cli", "skills")
        self.assertEqual(target.get_destination_dir(None), expected_path)


class TestClaudeTarget(unittest.TestCase):
    @patch("backend.installation_targets.CLAUDE_PATH", "/path/to/claude")
    @patch("os.path.exists", return_value=True)
    @patch("os.path.isdir", return_value=True)
    def test_get_destination_dir_project(self, mock_isdir, mock_exists):
        target = ClaudeTarget()
        project_path = "/path/to/project"
        expected_path = os.path.join(project_path, ".claude", "skills")
        self.assertEqual(target.get_destination_dir(project_path), expected_path)

    @patch("backend.installation_targets.CLAUDE_PATH", "/path/to/claude")
    def test_get_destination_dir_global(self):
        target = ClaudeTarget()
        self.assertEqual(target.get_destination_dir(None), "/path/to/claude")


class TestGetTargetAdapter(unittest.TestCase):
    def test_get_target_adapter(self):
        adapter = get_target_adapter("gemini")
        self.assertIsInstance(adapter, AntigravityTarget)
        adapter_claude = get_target_adapter("claude")
        self.assertIsInstance(adapter_claude, ClaudeTarget)


class TestSkillIdentity(unittest.TestCase):
    def test_create(self):
        identity = SkillIdentity.create("test_skill", "repo1", "/path/to/skill")
        self.assertEqual(identity.name, "test_skill")
        self.assertEqual(identity.repo_name, "repo1")
        self.assertEqual(identity.path, "/path/to/skill")
        self.assertEqual(identity.unique_key, "repo1:/path/to/skill")

    def test_to_dict(self):
        identity = SkillIdentity.create("test_skill", "repo1", "/path/to/skill", version="2.0.0")
        d = identity.to_dict()
        self.assertEqual(d["name"], "test_skill")
        self.assertEqual(d["repo_name"], "repo1")
        self.assertEqual(d["unique_key"], "repo1:/path/to/skill")
        self.assertEqual(d["version"], "2.0.0")

    def test_from_dict(self):
        data = {
            "name": "test_skill",
            "repo_name": "repo1",
            "path": "/path/to/skill",
            "unique_key": "repo1:/path/to/skill",
            "version": "1.0.0",
            "installed_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }
        identity = SkillIdentity.from_dict(data)
        self.assertEqual(identity.name, "test_skill")
        self.assertEqual(identity.repo_name, "repo1")
        self.assertEqual(identity.unique_key, "repo1:/path/to/skill")


if __name__ == "__main__":
    unittest.main()
