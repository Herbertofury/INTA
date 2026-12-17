"""Verify a rerun cannot leave an earlier passing Hub receipt in place."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/check-online-runtime.py"


class OnlineRuntimeReceiptTests(unittest.TestCase):
    def test_failed_rerun_makes_prior_same_artifact_pass_noncurrent(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            html = root / "offline.html"
            html.write_bytes(b"<html><title>Incomplete fixture</title></html>")
            digest = hashlib.sha256(html.read_bytes()).hexdigest()
            receipt = root / "online-runtime.json"
            receipt.write_text(json.dumps({"status": "passed", "sha256": digest}))
            result = subprocess.run([sys.executable, str(SCRIPT), "--html", str(html),
                                     "--browser", str(root / "missing-browser"), "--output", str(root)],
                                    capture_output=True, text=True, timeout=20)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, "")
            self.assertEqual(json.loads(receipt.read_text())["status"], "failed")
            self.assertEqual(json.loads(receipt.read_text())["sha256"], digest)
            self.assertEqual(sorted(p.name for p in root.iterdir()), [html.name, receipt.name])
