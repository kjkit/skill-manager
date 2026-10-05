import unittest
import os
import tempfile
import json
import zipfile
import io
from unittest.mock import patch, MagicMock

from backend.repositories import (
    get_repo_exclusions,
    download_and_extract_github_zip,
    apply_repo_exclusions_if_needed
)
from backend.skills import scan_repo_skills, install_skill


class TestRepoExclusions(unittest.TestCase):
    def test_get_repo_exclusions(self):
        url1 = "https://github.com/sickn33/agentic-awesome-skills.git"
        url2 = "https://github.com/sickn33/agentic-awesome-skills"
        name = "agentic-awesome-skills"
        other = "https://github.com/anthropics/skills.git"

        expected_aas = ["pentest-tools", "attack-chain", "evasion-cheatsheet"]
        self.assertEqual(get_repo_exclusions(url1), expected_aas)
        self.assertEqual(get_repo_exclusions(url2), expected_aas)
        self.assertEqual(get_repo_exclusions(name), expected_aas)
        self.assertEqual(get_repo_exclusions("https://github.com/davila7/claude-code-templates.git"), ["jev-vercel-sandbox"])
        self.assertEqual(get_repo_exclusions("davila7-skills"), ["jev-vercel-sandbox"])
        self.assertEqual(get_repo_exclusions(other), [])

    def test_scan_repo_skills_filters_exclusions(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            repo_name = "agentic-awesome-skills"
            skills_dir = os.path.join(tmpdir, "skills")
            os.makedirs(skills_dir, exist_ok=True)

            # Create skills_index.json containing safe skill, pentest-tools, and attack-chain
            index_path = os.path.join(tmpdir, "skills_index.json")
            with open(index_path, "w", encoding="utf-8") as f:
                json.dump([
                    {"name": "safe-skill", "path": "skills/safe-skill"},
                    {"name": "pentest-tools", "path": "skills/pentest-tools"},
                    {"name": "sub-tool", "path": "skills/pentest-tools/sub"},
                    {"name": "attack-chain", "path": "skills/attack-chain"}
                ], f)

            scanned = scan_repo_skills(tmpdir, repo_name)
            names = [s["name"] for s in scanned]
            self.assertIn("safe-skill", names)
            self.assertNotIn("pentest-tools", names)
            self.assertNotIn("sub-tool", names)
            self.assertNotIn("attack-chain", names)

    def test_install_skill_blocks_pentest_tools(self):
        with self.assertRaises(ValueError) as ctx:
            install_skill("pentest-tools", "skills/pentest-tools", "agentic-awesome-skills", "gemini")
        self.assertIn("wykluczony ze względów bezpieczeństwa", str(ctx.exception))

    def test_install_skill_blocks_jev_vercel_sandbox(self):
        with self.assertRaises(ValueError) as ctx:
            install_skill("jev-vercel-sandbox", "mods/security/jev-vercel-sandbox", "davila7-skills", "claude")
        self.assertIn("wykluczony ze względów bezpieczeństwa", str(ctx.exception))

    def test_zip_extraction_skips_excluded_folders(self):
        # Create in-memory zip archive with safe file and pentest-tools file
        zip_buffer = io.BytesIO()
        with zipfile.ZipFile(zip_buffer, "w") as zf:
            zf.writestr("agentic-awesome-skills-main/README.md", "# Test Repo")
            zf.writestr("agentic-awesome-skills-main/skills/safe/SKILL.md", "Safe skill")
            zf.writestr("agentic-awesome-skills-main/skills/pentest-tools/exploit.py", "malicious payload")
        zip_bytes = zip_buffer.getvalue()

        with tempfile.TemporaryDirectory() as tmpdir:
            with patch("urllib.request.urlopen") as mock_urlopen:
                mock_resp = MagicMock()
                mock_resp.read.return_value = zip_bytes
                mock_resp.__enter__.return_value = mock_resp
                mock_urlopen.return_value = mock_resp

                download_and_extract_github_zip("sickn33", "agentic-awesome-skills", tmpdir)

                # safe file should exist
                self.assertTrue(os.path.exists(os.path.join(tmpdir, "README.md")))
                self.assertTrue(os.path.exists(os.path.join(tmpdir, "skills", "safe", "SKILL.md")))
                # pentest-tools must not exist anywhere
                self.assertFalse(os.path.exists(os.path.join(tmpdir, "skills", "pentest-tools")))


if __name__ == "__main__":
    unittest.main()
