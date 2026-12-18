"""Exercise Media Creator archive publication without running the bundled app."""
import hashlib
import importlib.util
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
import zipfile


spec = importlib.util.spec_from_file_location(
    "package_media", Path(__file__).resolve().parents[1] / "scripts/package-media.py")
media = importlib.util.module_from_spec(spec)
spec.loader.exec_module(media)


class PackageMediaTests(unittest.TestCase):
    def test_failed_permission_step_preserves_existing_archive(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "INTA-Media-Creator.pyz"
            output.write_bytes(b"previous archive")
            original_mode = stat.S_IMODE(output.stat().st_mode)
            with patch.object(Path, "chmod", side_effect=OSError("fixture chmod failure")):
                with self.assertRaisesRegex(OSError, "fixture chmod failure"):
                    media.package(output)
            self.assertEqual(output.read_bytes(), b"previous archive")
            self.assertEqual(stat.S_IMODE(output.stat().st_mode), original_mode)
            self.assertEqual(list(output.parent.iterdir()), [output])

    def test_failed_replace_leaves_previous_bytes_and_cleans_staging(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "INTA-Media-Creator.pyz"
            output.write_bytes(b"previous archive")
            with patch.object(media.os, "replace", side_effect=PermissionError("fixture file in use")):
                with self.assertRaisesRegex(PermissionError, "fixture file in use"):
                    media.package(output)
            self.assertEqual(output.read_bytes(), b"previous archive")
            self.assertEqual(list(output.parent.iterdir()), [output])

    def test_success_replaces_archive_and_reports_exact_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "nested" / "INTA-Media-Creator.pyz"
            first = media.package(output)
            data = output.read_bytes()
            self.assertTrue(data.startswith(b"#!/usr/bin/env python3\n"))
            self.assertEqual(first["sha256"], hashlib.sha256(data).hexdigest())
            self.assertEqual(first["bytes"], len(data))
            with zipfile.ZipFile(output) as archive:
                self.assertIsNone(archive.testzip())
                self.assertIn("__main__.py", archive.namelist())
                self.assertIn("inta-resources/data/rescue-download-channel.json", archive.namelist())
            output.write_bytes(b"previous archive")
            self.assertEqual(media.package(output), first)
            self.assertEqual(output.read_bytes(), data)
            self.assertEqual(list(output.parent.iterdir()), [output])
