import os
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient

from backend.app import app

class TestDefaultGlobalPathsAPI(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_check_default_global_path_gemini_exists(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            skills_dir = os.path.join(tmpdir, "skills")
            os.makedirs(os.path.join(skills_dir, "my-skill-1"))
            os.makedirs(os.path.join(skills_dir, "my-skill-2"))

            with patch("backend.app.CLI_PATH", tmpdir):
                response = self.client.get("/api/system/check_default_global_path?system=gemini")
                self.assertEqual(response.status_code, 200)
                data = response.json()
                self.assertEqual(data["system"], "gemini")
                self.assertEqual(data["system_name"], "Google Antigravity")
                self.assertTrue(data["exists"])
                self.assertEqual(data["skills_count"], 2)
                self.assertEqual(data["skills"], ["my-skill-1", "my-skill-2"])

    def test_check_default_global_path_claude_not_exists(self):
        non_existent_dir = os.path.join(tempfile.gettempdir(), "non_existent_claude_dir_12345")
        if os.path.exists(non_existent_dir):
            os.rmdir(non_existent_dir)

        with patch("backend.app.CLAUDE_PATH", non_existent_dir):
            response = self.client.get("/api/system/check_default_global_path?system=claude")
            self.assertEqual(response.status_code, 200)
            data = response.json()
            self.assertEqual(data["system"], "claude")
            self.assertEqual(data["system_name"], "Claude Code")
            self.assertFalse(data["exists"])
            self.assertEqual(data["skills_count"], 0)
            self.assertEqual(data["skills"], [])

    def test_create_default_global_path(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            new_target = os.path.join(tmpdir, "new_claude_skills")
            with patch("backend.app.CLAUDE_PATH", new_target):
                self.assertFalse(os.path.exists(new_target))
                response = self.client.post("/api/system/create_default_global_path?system=claude")
                self.assertEqual(response.status_code, 200)
                data = response.json()
                self.assertEqual(data["status"], "success")
                self.assertTrue(data["exists"])
                self.assertTrue(os.path.exists(new_target))

if __name__ == "__main__":
    unittest.main()
