import unittest
import os
import shutil
import tempfile
import json
import hashlib
from backend.skills import get_installed_skills

class TestSkillIdentityAndDeduplication(unittest.TestCase):
    def setUp(self):
        self.test_dir = tempfile.mkdtemp()
        self.proj_dir = os.path.join(self.test_dir, "project")
        self.skills_dir = os.path.join(self.proj_dir, ".agents", "skills")
        os.makedirs(self.skills_dir, exist_ok=True)

    def tearDown(self):
        shutil.rmtree(self.test_dir, ignore_errors=True)

    def test_identity_file_read_and_backfill(self):
        skill_name = "test-custom-skill"
        custom_skill_path = os.path.join(self.skills_dir, skill_name)
        os.makedirs(custom_skill_path, exist_ok=True)
        
        skill_md = os.path.join(custom_skill_path, "SKILL.md")
        with open(skill_md, "w", encoding="utf-8") as f:
            f.write("# Test Skill\nDescription of test skill")

        # First scan without .skill-identity.json
        res = get_installed_skills(self.proj_dir)
        self.assertIn(f"gemini_project:{skill_name}", res["installed_details"])
        
        detail = res["installed_details"][f"gemini_project:{skill_name}"]
        self.assertEqual(detail["name"], skill_name)

        # Verify that .skill-identity.json was backfilled to disk
        id_file = os.path.join(custom_skill_path, ".skill-identity.json")
        self.assertTrue(os.path.exists(id_file), ".skill-identity.json should be automatically persisted")
        
        with open(id_file, "r", encoding="utf-8") as f:
            data = json.load(f)
            self.assertEqual(data["name"], skill_name)

    def test_identity_preserves_existing_marker(self):
        skill_name = "pinned-skill"
        custom_skill_path = os.path.join(self.skills_dir, skill_name)
        os.makedirs(custom_skill_path, exist_ok=True)
        
        id_file = os.path.join(custom_skill_path, ".skill-identity.json")
        marker = {
            "name": skill_name,
            "repo_name": "origin-official-repo",
            "path": f"skills/{skill_name}",
            "unique_key": f"origin-official-repo:skills/{skill_name}",
            "version": "1.0.0"
        }
        with open(id_file, "w", encoding="utf-8") as f:
            json.dump(marker, f)

        res = get_installed_skills(self.proj_dir)
        detail = res["installed_details"].get(f"gemini_project:{skill_name}")
        self.assertIsNotNone(detail)
        self.assertEqual(detail["repo_name"], "origin-official-repo")
        self.assertEqual(detail["unique_key"], f"origin-official-repo:skills/{skill_name}")

if __name__ == "__main__":
    unittest.main()
