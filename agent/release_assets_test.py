"""Test the actual Local Agent archive writer and release selection without publishing."""

import hashlib
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest

import release_assets


HERE = Path(__file__).resolve().parent
WORKFLOW = (HERE.parent / ".github/workflows/local-agent.yml").read_text(encoding="utf8")
WINDOWS = "inta-agent-win-x64.zip"
SIDECAR = WINDOWS + ".sha256"


class ReleaseAssetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        root = Path(temp.name)
        cls.merged = root / "merged"
        cls.rids = sorted(re.findall(r"^\s+rid: ([a-z0-9-]+)$", WORKFLOW, re.MULTILINE))
        receipts = []
        for rid in cls.rids:
            source = root / rid
            source.mkdir()
            binary = "inta-agent.exe" if rid == "win-x64" else "inta-agent"
            (source / binary).write_bytes(b"inert fixture " + rid.encode("ascii"))
            archive = cls.merged / f"inta-agent-{rid}.zip"
            subprocess.run([sys.executable, "-I", "-B", HERE / "package.py", source, archive],
                           check=True, stdout=subprocess.PIPE)
            digest = hashlib.sha256(archive.read_bytes()).hexdigest()
            receipts.append(f"{digest}  {archive.name}\n")
        # The Windows archive writer emits CRLF. The aggregate is generated on Linux.
        win = cls.merged / SIDECAR
        win.write_bytes(win.read_text(encoding="ascii").replace("\n", "\r\n").encode("ascii"))
        (cls.merged / "SHA256SUMS.txt").write_bytes("".join(receipts).encode("ascii"))
        shutil.copyfile(HERE / "install-agent.ps1", cls.merged / "install-agent.ps1")

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.dist = shutil.copytree(self.merged, self.root / "dist")

    def test_release_selects_all_archives_and_complete_windows_install_set(self):
        self.assertEqual(tuple(self.rids), release_assets.RIDS)
        release_assets.verify(self.dist)
        # Inspect the workflow's file arguments as data. Never invoke gh or the installer.
        line, = re.findall(r"^\s+run: (gh release create .+)$", WORKFLOW, re.MULTILINE)
        args = shlex.split(line)
        paths = [p for pattern in args[4:args.index("--title")] for p in self.root.glob(pattern)]
        expected = [self.dist / f"inta-agent-{rid}.zip" for rid in self.rids]
        expected.extend(self.dist / name for name in ("SHA256SUMS.txt", "install-agent.ps1", SIDECAR))
        self.assertCountEqual(paths, expected)

    def test_missing_or_extra_files_refuse_release(self):
        for name in ("install-agent.ps1", SIDECAR, WINDOWS):
            with self.subTest(name=name):
                path = self.dist / name
                path.unlink()
                with self.assertRaisesRegex(ValueError, "Expected four"):
                    release_assets.verify(self.dist)
                shutil.copyfile(self.merged / name, path)
        (self.dist / "stale.zip").write_bytes(b"unlisted")
        with self.assertRaisesRegex(ValueError, "Expected four"):
            release_assets.verify(self.dist)

    def test_all_platform_digests_and_helper_must_match(self):
        for path in sorted(self.dist.iterdir()):
            with self.subTest(file=path.name):
                original = path.read_bytes()
                path.write_bytes(original + b"changed")
                with self.assertRaises(ValueError):
                    release_assets.verify(self.dist)
                path.write_bytes(original)


if __name__ == "__main__":
    unittest.main()
