"""The download checker must reject ambiguous local release metadata."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
CHECK = Path("scripts/verify-product-download.py")
CATALOG = Path("data/product-releases.json")
ANDROID = Path("mobile/android/upgrade-baseline.json")


class ReleaseMetadataTests(unittest.TestCase):
    def test_ambiguous_input_refuses_instead_of_listing_downloads(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for relative in (CHECK, CATALOG, ANDROID):
                dest = root / relative
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / relative, dest)

            def invoke(code, payload=None):
                proc = subprocess.run([sys.executable, str(root / CHECK), "--list"],
                                      cwd=root, capture_output=True, text=True, timeout=10)
                self.assertEqual(proc.stderr, "")
                self.assertEqual(proc.returncode, code, proc.stdout)
                result = json.loads(proc.stdout)
                if payload:
                    self.assertEqual(result, payload)
                else:
                    self.assertEqual(result["status"], "listed")
                    self.assertEqual(len(result["downloads"]), 3)

            invoke(0)
            for path, original_token, replacement in (
                (CATALOG, '"schemaVersion": 1', '"schemaVersion": 0, "schemaVersion": 1'),
                (CATALOG, '"schemaVersion": 1', '"schemaVersion": true'),
                (CATALOG, '"channel": "preview"', '"channel": "stable", "channel": "preview"'),
                (ANDROID, '"apkSha256": "', '"apkSha256": null, "apkSha256": "'),
            ):
                file = root / path
                original = (ROOT / path).read_text(encoding="utf-8")
                self.assertIn(original_token, original)
                with self.subTest(path=path, replacement=replacement):
                    try:
                        file.write_text(original.replace(original_token, replacement, 1), encoding="utf-8")
                        invoke(2, {"status": "refused", "reason": "release-pins-inconsistent"})
                    finally:
                        file.write_text(original, encoding="utf-8")
            invoke(0)
