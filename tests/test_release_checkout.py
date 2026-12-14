"""Exercise the release inputs through Git's checkout filters, even on Linux."""
import hashlib
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which("git") and (ROOT / ".git").exists(), "requires a Git checkout")
class ReleaseCheckoutTests(unittest.TestCase):
    def test_approved_mark_and_media_creator_survive_crlf_checkout(self):
        package = runpy.run_path(str(ROOT / "scripts/package-media.py"))["package"]
        artwork = runpy.run_path(str(ROOT / "scripts/release_artwork.py"))
        mark = "docs/assets/inta-mark.svg"
        paths = subprocess.check_output([
            "git", "ls-files", "-z", "--", mark, "scripts/release_artwork.py",
            "media", "native/workbench/media", "data/brand-icons.json",
            "data/rescue*-download-channel.json",
            f"assets/brand-icons/{artwork['FIRST_PARTY_PNG'][:20]}.png",
        ], cwd=ROOT)
        digests = {}
        with tempfile.TemporaryDirectory() as name:
            for mode in ("false", "true"):
                checkout = Path(name) / mode
                subprocess.run([
                    "git", "-c", "core.eol=lf", "-c", f"core.autocrlf={mode}",
                    "checkout-index", f"--prefix={checkout.as_posix()}/", "-z", "--stdin",
                ], cwd=ROOT, input=paths, check=True)
                self.assertEqual(hashlib.sha256((checkout / mark).read_bytes()).hexdigest(),
                                 artwork["FIRST_PARTY_SVG"])
                archive = checkout / "creator.pyz"
                result = package(archive, checkout)
                digests[mode] = hashlib.sha256(archive.read_bytes()).hexdigest()
                self.assertEqual(digests[mode], result["sha256"])
        self.assertEqual(digests["false"], digests["true"])
