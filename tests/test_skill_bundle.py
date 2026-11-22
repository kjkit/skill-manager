import os
import sys
import unittest
from io import BytesIO
import zipfile
import tempfile
import base64
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from backend.skills import get_skill_bundle_data, get_skill_zip_bytes

class TestSkillBundleFunctions(unittest.TestCase):
    def test_get_skill_bundle_data_and_zip(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            skill_dir = os.path.join(temp_dir, "sample-skill")
            os.makedirs(skill_dir, exist_ok=True)
            skill_md = os.path.join(skill_dir, "SKILL.md")
            with open(skill_md, "w", encoding="utf-8") as f:
                f.write("---\nname: sample-skill\ndescription: Test\n---\n# Test")
            
            bin_file = os.path.join(skill_dir, "icon.png")
            with open(bin_file, "wb") as f:
                f.write(b"\x00\x01\x02\x03\xff")

            with patch("backend.skills.REPOS_DIR", temp_dir):
                # 1. Test get_skill_bundle_data
                bundle = get_skill_bundle_data("sample-skill", path=skill_dir)
                self.assertEqual(bundle["name"], "sample-skill")
                self.assertTrue(len(bundle["files"]) >= 2)
                
                # Check text file
                txt_entry = next(f for f in bundle["files"] if f["path"] == "SKILL.md")
                self.assertFalse(txt_entry["is_binary"])
                self.assertIn("# Test", txt_entry["content"])

                # Check binary file
                bin_entry = next(f for f in bundle["files"] if f["path"] == "icon.png")
                self.assertTrue(bin_entry["is_binary"])
                decoded = base64.b64decode(bin_entry["content"])
                self.assertEqual(decoded, b"\x00\x01\x02\x03\xff")

                # 2. Test get_skill_zip_bytes
                zip_bytes = get_skill_zip_bytes("sample-skill", path=skill_dir)
                self.assertIsInstance(zip_bytes, bytes)
                self.assertTrue(len(zip_bytes) > 0)

                with zipfile.ZipFile(BytesIO(zip_bytes)) as zf:
                    names = zf.namelist()
                    self.assertIn("sample-skill/SKILL.md", names)
                    self.assertIn("sample-skill/icon.png", names)
                    self.assertEqual(zf.read("sample-skill/icon.png"), b"\x00\x01\x02\x03\xff")

    def test_get_skill_bundle_non_existent(self):
        with self.assertRaises(FileNotFoundError):
            get_skill_bundle_data("non_existent_skill_xyz", path="invalid/path/12345")

        with self.assertRaises(FileNotFoundError):
            get_skill_zip_bytes("non_existent_skill_xyz", path="invalid/path/12345")

if __name__ == '__main__':
    unittest.main()