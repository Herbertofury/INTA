"""Exercise the Hub's pinned customer swap against an offline, shallow Git clone."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


HELPER = Path(__file__).resolve().parents[1] / "scripts/preserve-public-customer.sh"

# Match the pinned builder's optional Git lookup, without needing its full asset tree.
BUILDER = """
import {execFileSync} from 'node:child_process';
import {cpSync, writeFileSync} from 'node:fs';
cpSync('customer', 'site/customer', {recursive: true});
let sourceRevision;
try { sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim(); }
catch { /* The original archive omitted sourceRevision here. */ }
if ('TEST_REVISION' in process.env) sourceRevision = process.env.TEST_REVISION || undefined;
writeFileSync('site/customer/build-info.json', JSON.stringify({sourceRevision}));
"""


@unittest.skipUnless(os.name == "posix" and all(shutil.which(cmd) for cmd in ("bash", "git", "tar", "node")),
                     "Requires the Pages runner's POSIX shell, Git, tar and Node")
class PreservedCustomerTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.env = {"PATH": os.environ["PATH"], "HOME": str(root), "RUNNER_TEMP": str(root),
                    "GIT_CONFIG_NOSYSTEM": "1", "GIT_ALLOW_PROTOCOL": "file"}
        origin = root / "origin"
        origin.mkdir()
        self.clone = root / "hub"

        def git(*args):
            return subprocess.check_output(["git", *args], cwd=origin, env=self.env, text=True).strip()

        git("init", "-q")
        git("config", "user.name", "Fixture")
        git("config", "user.email", "fixture@example.invalid")
        for path in ("package.json", "assets/inta-brand/logo", "portal/app.js", "data/tools.json",
                     ".openai/hosting.json", "customer/petz-release.json"):
            (origin / path).parent.mkdir(parents=True, exist_ok=True)
            (origin / path).write_text("{}")
        (origin / "scripts").mkdir()
        (origin / "scripts/build-customer.mjs").write_text(BUILDER)
        (origin / "customer/index.html").write_text("public")
        git("add", ".")
        git("commit", "-qm", "Public customer")
        self.pin = git("rev-parse", "HEAD")
        (origin / "customer/index.html").write_text("unpublished")
        git("commit", "-qam", "Current checkout")
        self.current = git("rev-parse", "HEAD")
        git("clone", "-q", "--depth=1", origin.as_uri(), str(self.clone))
        self.output = self.clone / "site/customer"
        self.output.mkdir(parents=True)
        (self.output / "index.html").write_text("review")
        self.env["INTA_PUBLIC_CUSTOMER_SHA"] = self.pin

    def preserve(self, **extra):
        return subprocess.run(["bash", str(HELPER)], cwd=self.clone, env={**self.env, **extra},
                              capture_output=True, text=True, timeout=30)

    def test_revision_and_public_bytes_match_the_pin_not_the_checkout(self):
        result = self.preserve()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.output / "index.html").read_text(), "public")
        info = json.loads((self.output / "build-info.json").read_text())
        self.assertEqual(info["sourceRevision"], self.pin)
        self.assertEqual((self.clone / "customer/index.html").read_text(), "unpublished")
        self.assertFalse((self.output / ".git").exists())

    def test_missing_or_wrong_revision_leaves_review_output_untouched(self):
        for revision in ("", self.current):
            with self.subTest(revision=revision):
                result = self.preserve(TEST_REVISION=revision)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("revision does not match the public pin", result.stderr)
                self.assertEqual((self.output / "index.html").read_text(), "review")
                self.assertFalse((self.output / "build-info.json").exists())
