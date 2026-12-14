"""Offline subprocess contract for exact published application downloads."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
CHECK = Path("scripts/verify-product-download.py")
CATALOG = Path("data/product-releases.json")
ANDROID = Path("mobile/android/upgrade-baseline.json")
APK = "INTA-Mobile-Android.apk"
MSI = "INTA-Desktop-x64.msi"
ZIP = "INTA-Desktop-portable-x64.zip"


class DownloadTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.downloads = self.root / "private case name"
        self.downloads.mkdir()

    def invoke(self, *args, code, origin=ROOT):
        proc = subprocess.run([sys.executable, "-B", str(origin / CHECK), *map(str, args)],
                              cwd=self.downloads, capture_output=True, text=True, timeout=10)
        self.assertEqual(proc.returncode, code, proc.stdout + proc.stderr)
        self.assertEqual(proc.stderr, "")
        self.assertNotIn("private case name", proc.stdout)
        if args == ("--help",):
            self.assertIn("No download", proc.stdout)
            return
        self.assertEqual(len(proc.stdout.splitlines()), 1)
        return json.loads(proc.stdout)

    def fixture(self):
        for relative in (CHECK, CATALOG, ANDROID):
            (self.root / relative).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / relative, self.root / relative)

    def test_public_catalog_and_help(self):
        self.invoke("--help", code=0)
        rows = self.invoke("--list", code=0)["downloads"]
        self.assertEqual([r["file"] for r in rows], [MSI, ZIP, APK])
        self.assertEqual([r["bytes"] for r in rows], [56254464, 56506825, 115265])
        self.assertEqual(rows[-1]["sha256"], json.loads((ROOT / ANDROID).read_text())["apkSha256"])
        for row in rows:
            self.assertRegex(row["sha256"], r"^[a-f0-9]{64}$")
            self.assertEqual(row["url"], "https://github.com/Herbertofury/INTA/releases/download/"
                             + row["tag"] + "/" + row["file"])

    def test_match_then_same_size_tamper_with_replaced_sidecar(self):
        self.fixture()
        path = self.downloads / APK
        data = b"X" * 115265
        path.write_bytes(data)
        baseline = json.loads((self.root / ANDROID).read_text())
        baseline["apkSha256"] = hashlib.sha256(data).hexdigest()
        (self.root / ANDROID).write_text(json.dumps(baseline))
        ok = self.invoke(path, code=0, origin=self.root)
        self.assertEqual((ok["status"], ok["scope"]), ("match", "file-bytes-only"))
        self.assertEqual(ok["sha256"], baseline["apkSha256"])
        self.assertEqual(path.read_bytes(), data)
        wrong = data[:-1] + b"Y"
        path.write_bytes(wrong)
        (self.downloads / "SHA256SUMS").write_text(hashlib.sha256(wrong).hexdigest() + "  " + APK)
        result = self.invoke(path, code=1, origin=self.root)
        self.assertEqual(result["reason"], "sha256-mismatch")
        self.assertEqual(result["expected"]["sha256"], ok["sha256"])
        self.assertEqual(path.read_bytes(), wrong)

    def test_multiblock_and_wrong_length(self):
        check = runpy.run_path(str(ROOT / CHECK))["check"]
        data = b"A" * (1024 * 1024) + b"B"
        path = self.downloads / ZIP
        path.write_bytes(data)
        pin = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        self.assertIsNone(check(path, pin))
        path.write_bytes(data[:-1] + b"C")
        self.assertEqual(check(path, pin), "sha256-mismatch")
        for name in (MSI, ZIP, APK):
            (self.downloads / name).write_bytes(b"short")
            self.assertEqual(self.invoke(name, code=1)["reason"], "size-mismatch")

    def test_refuses_missing_renamed_directory_and_bad_arguments(self):
        self.assertEqual(self.invoke(MSI, code=2)["reason"], "unreadable-file")
        (self.downloads / MSI).mkdir()
        self.assertEqual(self.invoke(MSI, code=2)["reason"], "not-regular-file")
        for args in [(), ("--private case name",), (MSI, "private case name")]:
            self.assertEqual(self.invoke(*args, code=2)["reason"], "invalid-arguments")
        self.assertEqual(self.invoke("private case name.apk", code=2)["reason"], "unsupported-download")
        for name in ["inta-rescue-recovery-amd64.iso", "INTA-Media-Creator.pyz"]:
            self.assertEqual(self.invoke(name, code=2)["help"], "docs/rescue-media.md")

    @unittest.skipUnless(os.name == "posix", "POSIX link and FIFO fixture")
    def test_special_files_are_not_read(self):
        (self.downloads / ZIP).write_bytes(b"sample")
        (self.downloads / MSI).symlink_to(ZIP)
        os.mkfifo(self.downloads / APK)
        for name in (MSI, APK):
            self.assertEqual(self.invoke(name, code=2)["reason"], "not-regular-file")

    def test_changed_tag_duplicate_or_swapped_files_fail_closed(self):
        self.fixture()
        for change in ("tag", "duplicate", "cross-product", "android"):
            with self.subTest(change=change):
                obj = json.loads((ROOT / CATALOG).read_text())
                desktop, mobile = obj["products"][:2]
                if change == "tag":
                    desktop["tag"] = "desktop-0.2-preview.2"
                elif change == "duplicate":
                    obj["products"].append(desktop)
                elif change == "cross-product":
                    desktop["downloads"], mobile["downloads"] = mobile["downloads"], desktop["downloads"]
                else:
                    baseline = json.loads((self.root / ANDROID).read_text())
                    baseline["tag"] = "mobile-0.2-preview.4"
                    (self.root / ANDROID).write_text(json.dumps(baseline))
                (self.root / CATALOG).write_text(json.dumps(obj))
                self.assertEqual(self.invoke("--list", code=2, origin=self.root)["reason"],
                                 "release-pins-inconsistent")
