"""The Desktop release must retain path identity across ZIP extractors."""
import hashlib
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile


RELEASE = Path(__file__).resolve().parents[1] / "native/release"
WRITER = RELEASE / "portable-zip.py"
package = runpy.run_path(str(WRITER))["package"]


def inventory(root):
    return {path.relative_to(root).as_posix():
            None if path.is_dir() else hashlib.sha256(path.read_bytes()).hexdigest()
            for path in root.rglob("*")}


class DesktopPortableZip(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.payload = self.root / "Desktop payload"
        self.zip = self.root / "INTA-Desktop-portable-x64.zip"
        (self.payload / "base/empty/nested").mkdir(parents=True)
        (self.payload / "base/guides").mkdir()
        (self.payload / "base/guides/Réparer un PC.md").write_bytes("café\r\n".encode())
        (self.payload / "base/manifest.json").write_bytes(b'{"files":[]}\r\n')
        (self.payload / "inta-portable.marker").write_bytes(b"portable")
        (self.payload / "zero.bin").touch()

    def test_release_entry_point_and_standard_reader(self):
        wrapper = (RELEASE / "release.ps1").read_text(encoding="utf-8")
        self.assertIn("(Join-Path $PSScriptRoot 'portable-zip.py') $payload $zip", wrapper)
        expected = inventory(self.payload)
        subprocess.run([sys.executable, "-I", "-B", str(WRITER), str(self.payload), str(self.zip)],
                       check=True, timeout=20)
        with zipfile.ZipFile(self.zip) as archive:
            self.assertEqual(sorted(archive.namelist()), [
                "base/empty/nested/", "base/guides/Réparer un PC.md", "base/manifest.json",
                "inta-portable.marker", "zero.bin",
            ])
            self.assertEqual(archive.read("base/manifest.json"), b'{"files":[]}\r\n')
            archive.extractall(self.root / "extracted")
        self.assertEqual(inventory(self.root / "extracted"), expected)
        self.assertEqual(inventory(self.payload), expected)

    @unittest.skipUnless(shutil.which("powershell.exe") or shutil.which("pwsh"), "PowerShell unavailable")
    def test_expand_archive_preserves_names_empty_directories_and_hashes(self):
        package(self.payload, self.zip)
        dest = self.root / "PowerShell copy"
        ps = shutil.which("powershell.exe") or shutil.which("pwsh")
        subprocess.run([ps, "-NoProfile", "-NonInteractive", "-Command",
                        "$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath $env:ZIP_FILE "
                        "-DestinationPath $env:ZIP_DEST"],
                       env=dict(os.environ, ZIP_FILE=str(self.zip), ZIP_DEST=str(dest)), check=True, timeout=45)
        self.assertEqual(inventory(dest), inventory(self.payload))

    def test_never_overwrite_or_include_output(self):
        self.zip.write_bytes(b"existing")
        with self.assertRaises(FileExistsError):
            package(self.payload, self.zip)
        self.assertEqual(self.zip.read_bytes(), b"existing")
        with self.assertRaises(ValueError):
            package(self.payload, self.payload / "output.zip")
        self.assertFalse((self.payload / "output.zip").exists())

    @unittest.skipUnless(os.name == "posix", "POSIX-only ambiguous filename fixtures")
    def test_reject_ambiguous_windows_entries(self):
        for name in ["base\\wrong.txt", "x:y", "nul.txt", "trailing.", "trailing ", "ZERO.bin"]:
            with self.subTest(name=name):
                bad = self.payload / name
                bad.touch()
                with self.assertRaises(ValueError):
                    package(self.payload, self.zip)
                self.assertFalse(self.zip.exists())
                bad.unlink()

    @unittest.skipUnless(os.name == "posix", "POSIX symbolic-link fixture")
    def test_do_not_follow_linked_directory(self):
        (self.payload / "outside").symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(ValueError):
            package(self.payload, self.zip)
        self.assertFalse(self.zip.exists())
