import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.skills import parse_frontmatter_description, three_way_merge_text
from backend.repositories import parse_github_repo_info

class TestSkillsManager(unittest.TestCase):

    def test_parse_frontmatter_single_line(self):
        content = """---
name: sample-skill
description: Prosty jednolinijkowy opis umiejętności.
---
# Instrukcja
"""
        desc = parse_frontmatter_description(content)
        self.assertEqual(desc, "Prosty jednolinijkowy opis umiejętności.")

    def test_parse_frontmatter_folded_multiline(self):
        content = """---
name: sample-skill
description: >
  To jest wieloliniowy opis,
  który powinien zostać poprawnie
  złączony w jeden ciąg znaków.
---
# Instrukcja
"""
        desc = parse_frontmatter_description(content)
        self.assertEqual(desc, "To jest wieloliniowy opis, który powinien zostać poprawnie złączony w jeden ciąg znaków.")

    def test_parse_frontmatter_literal_multiline(self):
        content = """---
name: sample-skill
description: |
  Linia 1 opisu
  Linia 2 opisu
---
# Instrukcja
"""
        desc = parse_frontmatter_description(content)
        self.assertIn("Linia 1 opisu", desc)
        self.assertIn("Linia 2 opisu", desc)

    def test_parse_github_repo_info(self):
        owner, repo = parse_github_repo_info("https://github.com/google/antigravity-skills.git")
        self.assertEqual(owner, "google")
        self.assertEqual(repo, "antigravity-skills")

        owner2, repo2 = parse_github_repo_info("https://github.com/anthropics/anthropic-quickstarts")
        self.assertEqual(owner2, "anthropics")
        self.assertEqual(repo2, "anthropic-quickstarts")

    def test_merge_custom_modifications(self):
        ancestor = "Line 1\nLine 2\nLine 3\n"
        mine = "Line 1\nLine 2\nLine 3\nMoja wlasna konfiguracja API_KEY=123\n"
        theirs = "Line 1\nLine 2 (Updated)\nLine 3\n"
        
        merged = three_way_merge_text(ancestor, mine, theirs)
        self.assertIn("Line 2 (Updated)", merged)
        self.assertIn("Autorskie Modyfikacje Użytkownika", merged)
        self.assertIn("Moja wlasna konfiguracja API_KEY=123", merged)

    def test_diagnostics_endpoint(self):
        from backend.app import api_get_diagnostics
        diag = api_get_diagnostics()
        self.assertEqual(diag["status"], "healthy")
        self.assertGreater(diag["total_skills"], 0)
        self.assertGreater(diag["repositories_count"], 0)
        self.assertIn("uptime_seconds", diag)
        self.assertIn("platform", diag)

    def test_repositories_endpoint(self):
        from backend.app import api_get_repos
        repos = api_get_repos()
        self.assertIsInstance(repos, list)
        self.assertGreater(len(repos), 0)
        for r in repos:
            self.assertIn("name", r)
            self.assertIn("is_downloaded", r)

if __name__ == "__main__":
    unittest.main()
