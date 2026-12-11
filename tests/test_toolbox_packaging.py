"""Run the actual Toolbox packager against disposable Git and Pages evidence."""
from contextlib import redirect_stdout
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/package-inta-release.py"
SPEC = importlib.util.spec_from_file_location("package_inta_release", SCRIPT)
packager = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(packager)
STEM = "INTA-online-toolbox-2026-11-26"


def digest(data):
    return hashlib.sha256(data).hexdigest()


class ToolboxPackaging(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.output = self.root / "dist/release"
        self.shell = {
            "index.html": b"<title>Isolated INTA fixture</title>",
            "manifest.webmanifest": b"{}",
            "sw.js": b"// offline shell",
            "inta-app-icon.svg": b"<svg></svg>",
            "inta-touch-icon.png": b"fixture icon",
        }
        for name, content in self.shell.items():
            self.write("site/" + name, content)
        self.write("wiki/Home.md", b"# Home\n")
        self.write("reports/online-runtime/online-runtime.json", {
            "status": "passed", "sha256": digest(self.shell["index.html"]),
            "javascriptErrors": [], "externalRequests": [], "browser": "isolated fixture",
        })
        self.git("init", "-q")
        self.git("config", "user.name", "INTA Packaging Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        self.write("site/build-manifest.json", self.manifest(digest(self.shell["index.html"])))

    def manifest(self, hash_value):
        return {
            "files": {"site/index.html": hash_value},
            "onlineTools": 1, "onlineGroups": 1, "onlineWorkflows": 1, "tools": 1,
        }

    def write(self, rel, data):
        dest = self.root / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data if isinstance(data, bytes) else json.dumps(data).encode())

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.root), *args], text=True).strip()

    def checkpoint(self):
        self.git("add", "site", "wiki")
        self.git("commit", "-qm", "Fixture checkpoint")
        self.commit = self.git("rev-parse", "HEAD")
        self.write("reports/wiki-publish.json", {
            "status": "success", "source_head": self.commit, "expected_pages": 1,
            "verified_pages": 1, "verified_head": "fixture-wiki",
            "files": [{"name": "Home.md", "sha256": digest(b"# Home\n")}],
        })

    def run_packager(self):
        stdout = io.StringIO()
        # Read-only simulated Pages responses; no traffic or publishing.
        def pages(request, *, timeout):
            path = request.full_url.split("?", 1)[0].split("/INTA/", 1)[1]
            return io.BytesIO(self.shell[path or "index.html"])
        with patch.object(packager, "__file__", str(self.root / "scripts" / SCRIPT.name)), \
                patch.object(packager.urllib.request, "urlopen", side_effect=pages), \
                patch.object(sys, "argv", [SCRIPT.name, "--output", str(self.output)]), \
                patch.dict("os.environ", {"SOURCE_COMMIT": self.commit}), redirect_stdout(stdout):
            packager.main()
        return json.loads(stdout.getvalue())

    def test_late_build_validation_failure_does_not_block_verified_retry(self):
        self.write("site/build-manifest.json", self.manifest("0" * 64))
        self.checkpoint()
        with self.assertRaisesRegex(RuntimeError, "Generated build manifest differs"):
            self.run_packager()
        self.assertFalse(self.output.exists())
        self.assertEqual(list(self.output.parent.iterdir()), [])

        self.write("site/build-manifest.json", self.manifest(digest(self.shell["index.html"])))
        self.checkpoint()
        report = self.run_packager()
        self.assertEqual(report["sourceCommit"], self.commit)
        self.assertEqual({p.name for p in self.output.iterdir()}, {
            STEM + suffix for suffix in ("-source.zip", "-offline.html", "-manifest.json", "-SHA256SUMS.txt")
        } | {"release-notes.md"})
        with zipfile.ZipFile(self.output / (STEM + "-source.zip")) as archive:
            self.assertIsNone(archive.testzip())
            self.assertEqual(archive.read(f"INTA-{self.commit[:12]}/site/index.html"), self.shell["index.html"])
            self.assertIn("verification/reports/wiki-publish.json", archive.namelist())
        for row in (self.output / (STEM + "-SHA256SUMS.txt")).read_text().splitlines():
            expected, name = row.split("  ", 1)
            self.assertEqual(digest((self.output / name).read_bytes()), expected)

    def test_existing_notes_are_not_overwritten(self):
        self.checkpoint()
        self.write("dist/release/release-notes.md", b"Previous verified release notes")
        with self.assertRaisesRegex(RuntimeError, "Release output is not empty"):
            self.run_packager()
        self.assertEqual((self.output / "release-notes.md").read_bytes(), b"Previous verified release notes")
        self.assertEqual(len(list(self.output.iterdir())), 1)

    def test_existing_empty_destination_remains_supported(self):
        self.checkpoint()
        self.output.mkdir(parents=True)
        report = self.run_packager()
        self.assertEqual(report["sourceCommit"], self.commit)
        self.assertTrue((self.output / "release-notes.md").is_file())

    def test_destination_populated_during_staging_is_left_intact(self):
        self.checkpoint()
        real_packager = packager.package_into

        def competing_writer(*args):
            report = real_packager(*args)
            self.write("dist/release/owner-note.txt", b"Created while bundle was staging")
            return report

        with patch.object(packager, "package_into", side_effect=competing_writer):
            with self.assertRaisesRegex(RuntimeError, "Release output is not empty"):
                self.run_packager()
        self.assertEqual({p.name for p in self.output.iterdir()}, {"owner-note.txt"})
        self.assertEqual((self.output / "owner-note.txt").read_bytes(), b"Created while bundle was staging")
        self.assertEqual(list(self.output.parent.iterdir()), [self.output])
