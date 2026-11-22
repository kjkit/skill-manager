import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.skills import three_way_merge_text, create_custom_skill, uninstall_skill
from backend.rules_guard import toggle_guardrail
from backend.repositories import get_repositories


class TestDomainFixes(unittest.TestCase):
    def test_three_way_merge_preserves_frontmatter_and_deletions(self):
        base = "---\nname: my-skill\ndescription: v1\n---\n\nLine 1\nLine 2\nLine 3\n"
        mine = "---\nname: my-skill\ndescription: v1\n---\n\nLine 1\nLine 3\nCustom Note\n"
        theirs = "---\nname: my-skill\ndescription: v2\n---\n\nLine 1\nLine 2\nLine 3\nUpstream Extra\n"

        merged = three_way_merge_text(base, mine, theirs)
        # Frontmatter upstream v2 preserved at top (only one frontmatter block)
        self.assertTrue(merged.startswith("---\nname: my-skill\ndescription: v2\n---"))
        self.assertEqual(merged.count("name: my-skill"), 1)
        # User deletion of Line 2 applied
        self.assertNotIn("Line 2\n", merged)
        # User addition & upstream addition both preserved
        self.assertIn("Custom Note", merged)
        self.assertIn("Upstream Extra", merged)

    def test_custom_skill_project_creates_claude_and_can_uninstall(self):
        with tempfile.TemporaryDirectory() as proj_dir:
            with patch("backend.skills.invalidate_skills_cache"), \
                 patch("backend.skills.load_skills", return_value=[]):
                res = create_custom_skill(
                    name="My Custom Helper",
                    description="Test custom",
                    instructions="Do helpful things",
                    targets="gemini,claude",
                    project_path=proj_dir,
                )
                self.assertEqual(res["status"], "success")
                safe_name = res["name"]

                agy_path = Path(proj_dir) / ".agents" / "skills" / safe_name
                claude_path = Path(proj_dir) / ".claude" / "skills" / safe_name
                self.assertTrue((agy_path / "SKILL.md").exists())
                self.assertTrue((claude_path / "SKILL.md").exists())

                # Uninstall must remove custom skill even though load_skills() is empty
                uninstall_skill(safe_name, "gemini,claude", project_path=proj_dir)
                self.assertFalse(agy_path.exists())
                self.assertFalse(claude_path.exists())

    def test_guardrail_disable_preserves_user_notes_in_claude_md(self):
        with tempfile.TemporaryDirectory() as proj_dir:
            claude_md = Path(proj_dir) / "CLAUDE.md"
            claude_md.write_text("# My Project Rules\n\nKeep code clean.\n", encoding="utf-8")

            toggle_guardrail("git-guard", True, project_path=proj_dir)
            # User adds custom note AFTER the guardrail block
            current = claude_md.read_text(encoding="utf-8")
            claude_md.write_text(current + "\n## User Footer Note\nDo not delete me!\n", encoding="utf-8")

            toggle_guardrail("git-guard", False, project_path=proj_dir)
            final_text = claude_md.read_text(encoding="utf-8")
            self.assertIn("# My Project Rules", final_text)
            self.assertIn("Keep code clean.", final_text)
            self.assertIn("## User Footer Note", final_text)
            self.assertIn("Do not delete me!", final_text)
            self.assertNotIn("GUARDRAIL:git-guard", final_text)

    def test_orphan_recovery_does_not_duplicate_mismatched_dir_names(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            repos_dir = os.path.join(tmpdir, "cloned_repos")
            os.makedirs(os.path.join(repos_dir, "JuliusBrussee-caveman"))
            # Add a file so directory is non-empty
            Path(os.path.join(repos_dir, "JuliusBrussee-caveman", "README.md")).write_text("hi", encoding="utf-8")

            config_path = os.path.join(tmpdir, "repositories.json")
            initial = [
                {
                    "name": "caveman-skills",
                    "url": "https://github.com/JuliusBrussee/skills.git",
                    "path": "cloned_repos/JuliusBrussee-caveman",
                }
            ]
            with open(config_path, "w", encoding="utf-8") as f:
                json.dump(initial, f)

            with patch("backend.repositories.REPOS_DIR", repos_dir), \
                 patch("backend.repositories.REPOS_CONFIG_PATH", config_path), \
                 patch("backend.repositories.DEFAULT_REPOSITORIES", initial), \
                 patch("backend.repositories.get_cached_stars_for_repo", return_value=0), \
                 patch("backend.repositories.get_repo_last_commit", return_value=None):
                repos = get_repositories()
                names = [r["name"] for r in repos]
                self.assertEqual(names, ["caveman-skills"])


if __name__ == "__main__":
    unittest.main()
