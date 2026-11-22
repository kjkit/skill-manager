import os
import tempfile
import unittest
from unittest.mock import patch, MagicMock
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.app import app, _require_loopback
from backend.config import sanitize_skill_name, is_safe_subpath
from backend.fs_explorer import render_explore_path


class TestSecurityHardening(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_sanitize_skill_name_blocks_traversal(self):
        self.assertEqual(sanitize_skill_name("valid-skill_1.0"), "valid-skill_1.0")
        for bad in ["../secret", "..\\secret", "foo/bar", "foo\\bar", "..", ".", "", "bad;rm -rf"]:
            with self.assertRaises(ValueError):
                sanitize_skill_name(bad)

    def test_is_safe_subpath(self):
        with tempfile.TemporaryDirectory() as root:
            inside = os.path.join(root, "sub", "file.md")
            outside = os.path.join(os.path.dirname(root), "outside.md")
            self.assertTrue(is_safe_subpath(inside, [root]))
            self.assertFalse(is_safe_subpath(outside, [root]))

    def test_bundle_blocks_arbitrary_absolute_path(self):
        with tempfile.TemporaryDirectory() as outside_dir:
            res = self.client.get(
                "/api/skills/bundle",
                params={"name": "test-skill", "path": outside_dir},
            )
            self.assertEqual(res.status_code, 403)

    def test_download_zip_blocks_arbitrary_absolute_path(self):
        with tempfile.TemporaryDirectory() as outside_dir:
            res = self.client.get(
                "/api/skills/download-zip",
                params={"name": "test-skill", "path": outside_dir},
            )
            self.assertEqual(res.status_code, 403)

    def test_skill_content_blocks_traversal_name(self):
        res = self.client.get(
            "/api/skills/content",
            params={"name": "../../etc/passwd"},
        )
        self.assertEqual(res.status_code, 400)

    def test_loopback_guard_blocks_remote_ip(self):
        mock_req = MagicMock()
        mock_req.client.host = "192.168.1.55"
        with self.assertRaises(HTTPException) as ctx:
            _require_loopback(mock_req)
        self.assertEqual(ctx.exception.status_code, 403)

        mock_req.client.host = "127.0.0.1"
        _require_loopback(mock_req)  # Should not raise

    def test_explore_escapes_xss_in_filename(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            xss_name = "<img src=x onerror=alert(1)>"
            mock_entry = MagicMock()
            mock_entry.name = xss_name
            mock_entry.is_dir.return_value = True
            mock_stat = MagicMock()
            mock_stat.st_mtime = 1700000000
            mock_stat.st_size = 0
            mock_entry.stat.return_value = mock_stat

            class _MockScandir(list):
                def __enter__(self):
                    return self
                def __exit__(self, *args):
                    return False

            with patch("backend.fs_explorer.REPO_PATH", tmpdir), \
                 patch("backend.fs_explorer.get_repositories", return_value=[]), \
                 patch("os.scandir", return_value=_MockScandir([mock_entry])):
                resp = render_explore_path("")
                body = resp.body.decode("utf-8")
                self.assertNotIn("<img src=x onerror=alert(1)>", body)
                self.assertIn("&lt;img src=x onerror=alert(1)&gt;", body)


if __name__ == "__main__":
    unittest.main()
