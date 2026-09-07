import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.profiles import load_profiles, create_profile, delete_profile
from backend.rules_guard import get_guardrails_status, toggle_guardrail
from backend.skills import create_custom_skill

class TestProfilesAndGuardrails(unittest.TestCase):

    def test_load_default_profiles(self):
        profiles = load_profiles()
        self.assertGreaterEqual(len(profiles), 3)
        ids = [p["id"] for p in profiles]
        self.assertIn("fullstack-web", ids)
        self.assertIn("python-ai-architect", ids)

    def test_create_and_delete_profile(self):
        new_prof = create_profile("Testowy Profil", "Opis testowy", ["frontend-design", "007"])
        self.assertEqual(new_prof["name"], "Testowy Profil")
        self.assertEqual(len(new_prof["skills"]), 2)

        # Delete it
        success = delete_profile(new_prof["id"])
        self.assertTrue(success)

    def test_guardrails_status(self):
        status = get_guardrails_status()
        self.assertGreaterEqual(len(status), 3)
        rule_ids = [g["id"] for g in status]
        self.assertIn("git-guard", rule_ids)
        self.assertIn("secrets-shield", rule_ids)

    def test_toggle_guardrail(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmpdir:
            res_enable = toggle_guardrail("git-guard", True, tmpdir)
            self.assertEqual(res_enable["status"], "success")
            self.assertEqual(res_enable["action"], "enabled")

            # Check rule file created
            rule_path = os.path.join(tmpdir, ".agents", "rules", "git-guard.md")
            self.assertTrue(os.path.exists(rule_path))

            res_disable = toggle_guardrail("git-guard", False, tmpdir)
            self.assertEqual(res_disable["action"], "disabled")
            self.assertFalse(os.path.exists(rule_path))

    def test_create_custom_skill(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmpdir:
            res = create_custom_skill(
                name="my-custom-assistant",
                description="Testowy asystent",
                category="Programowanie",
                triggers="Uruchom gdy potrzebny test",
                instructions="Wykonaj instrukcje A i B",
                targets="gemini",
                project_path=tmpdir
            )
            self.assertEqual(res["status"], "success")
            skill_file = os.path.join(tmpdir, ".agents", "skills", "my-custom-assistant", "SKILL.md")
            self.assertTrue(os.path.exists(skill_file))
            with open(skill_file, "r", encoding="utf-8") as f:
                content = f.read()
            self.assertIn("my-custom-assistant", content)
            self.assertIn("Testowy asystent", content)

if __name__ == "__main__":
    unittest.main()
