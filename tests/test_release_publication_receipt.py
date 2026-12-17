"""Exercise complete release readback using only synthetic bytes and API responses."""
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/check-release-publication.py"
RECEIPT = Path("reports/release-publish.json")
SOURCE = "a" * 40
STEM = "INTA-online-toolbox-2026-11-26"
FILES = [STEM + suffix for suffix in ("-source.zip", "-offline.html", "-manifest.json", "-SHA256SUMS.txt")]
URL = "https://github.com/example/INTA/releases/download/example/"


class ReleasePublicationReceiptTests(unittest.TestCase):
    def test_failed_repeat_verification_removes_previous_success(self):
        def github(command, **kwargs):
            path = command[-1]
            if "releases/tags/" in path:
                reply = {"draft": False, "html_url": URL,
                         "assets": [{"name": name, "browser_download_url": URL + name} for name in FILES]}
            else:
                reply = {"object": {"type": "commit", "sha": SOURCE}}
            return subprocess.CompletedProcess(command, 0, json.dumps(reply), "")

        fail_asset = False

        def download(url, **kwargs):
            name = url.removeprefix(URL)
            self.assertIn(name, FILES)
            return io.BytesIO(b"wrong bytes" if fail_asset and name == FILES[-1] else name.encode())

        with tempfile.TemporaryDirectory() as work:
            original = Path.cwd()
            try:
                os.chdir(work)
                Path("dist/release").mkdir(parents=True)
                for name in FILES:
                    (Path("dist/release") / name).write_bytes(name.encode())
                with patch.dict(os.environ, {"GITHUB_REPOSITORY": "example/INTA",
                                             "SOURCE_COMMIT": SOURCE, "RELEASE_TAG": "example",
                                             "GITHUB_OUTPUT": "outputs"}), \
                     patch("subprocess.run", side_effect=github), \
                     patch("urllib.request.urlopen", side_effect=download), \
                     patch("sys.argv", [str(SCRIPT), "after"]), patch("sys.stdout", new_callable=io.StringIO):
                    runpy.run_path(str(SCRIPT), run_name="__main__")
                    previous = RECEIPT.read_bytes()
                    success = json.loads(previous)
                    self.assertEqual(success["sourceCommit"], SOURCE)
                    self.assertEqual([asset["name"] for asset in success["assets"]], FILES)
                    sys.argv[-1] = "freshness"
                    runpy.run_path(str(SCRIPT), run_name="__main__")
                    self.assertEqual(RECEIPT.read_bytes(), previous)
                    sys.argv[-1] = "after"
                    fail_asset = True
                    with self.assertRaisesRegex(RuntimeError, "Downloaded release bytes differ"):
                        runpy.run_path(str(SCRIPT), run_name="__main__")
                    self.assertFalse(RECEIPT.exists(), "failed readback still claims previous success")
                    fail_asset = False
                    runpy.run_path(str(SCRIPT), run_name="__main__")
                    self.assertEqual(RECEIPT.read_bytes(), previous)
            finally:
                os.chdir(original)
