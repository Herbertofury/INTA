"""Portable Creator bytes must not depend on the host OS stored in ZIP headers."""
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest import mock
import zipfile


ROOT = Path(__file__).resolve().parents[1]


class MediaPackageTests(unittest.TestCase):
    def test_same_archive_from_windows_and_unix_zip_defaults(self):
        package = runpy.run_path(str(ROOT / "scripts/package-media.py"))["package"]
        digests = []
        with tempfile.TemporaryDirectory() as folder:
            for origin in (0, 3):
                class HostEntry(zipfile.ZipInfo):
                    def __init__(self, *args, **kwargs):
                        super().__init__(*args, **kwargs)
                        self.create_system = origin

                output = Path(folder) / f"creator-{origin}.pyz"
                with mock.patch.object(zipfile, "ZipInfo", HostEntry):
                    digests.append(package(output)["sha256"])
                with zipfile.ZipFile(output) as archive:
                    self.assertIsNone(archive.testzip())
                    self.assertEqual(archive.read("__main__.py"), (ROOT / "media/inta-media.py").read_bytes())
                    self.assertEqual({entry.create_system for entry in archive.infolist()}, {0})
        self.assertEqual(digests[0], digests[1])
