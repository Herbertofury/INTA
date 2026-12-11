"""Exercise the toolbox reconciliation gate with real, disposable Git repos."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/reconcile-toolbox.py"
BRANCH = "online-toolbox-2026-11-26"


def git(cwd, *args, check=True):
    return subprocess.run(["git", *args], cwd=cwd, check=check, capture_output=True, text=True)


class ToolboxReconciliationTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.upstream, self.checkout = root / "upstream", root / "checkout"
        git(root, "init", "-b", "main", str(self.upstream))
        self.configure(self.upstream)
        for name, body in {
            "site/build-manifest.json": '{"files":["site/index.html"]}',
            "site/index.html": "base generated page",
            "portal/app.js": "if(updateCategory){$('.updates-category-tabs [data-update-category]').forEach",
            "data/updates-center.json": '{"commands":[]}',
            "data/tools.json": json.dumps([{"id": str(i)} for i in range(258)]),
            "data/online-tools.json": json.dumps({"tools": list(range(125)), "workflows": list(range(13))}),
            "authored.txt": "base authored text",
        }.items():
            file = self.upstream / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(body)
        git(self.upstream, "add", ".")
        git(self.upstream, "commit", "-m", "Base")
        git(self.upstream, "branch", BRANCH)
        git(root, "clone", "-b", BRANCH, str(self.upstream), str(self.checkout))
        self.configure(self.checkout)

    def configure(self, repo):
        git(repo, "config", "user.name", "Fixture")
        git(repo, "config", "user.email", "fixture@example.com")
        git(repo, "config", "commit.gpgsign", "false")

    def commit(self, repo, path, text):
        (repo / path).write_text(text)
        git(repo, "add", "--", path)
        git(repo, "commit", "-m", "Edit " + path)
        return git(repo, "rev-parse", "HEAD").stdout.strip()

    def reconcile(self):
        sha = git(self.checkout, "rev-parse", "HEAD").stdout.strip()
        return subprocess.run([sys.executable, str(SCRIPT)], cwd=self.checkout, text=True,
                              capture_output=True, env={**os.environ, "GITHUB_REF": "refs/heads/" + BRANCH,
                                                        "GITHUB_SHA": sha})

    def test_merge_that_never_started_does_not_rewrite_or_claim_main(self):
        self.commit(self.upstream, "authored.txt", "main edit")
        local = self.checkout / "authored.txt"
        local.write_text("unsaved toolbox edit")
        portal = self.checkout / "portal/app.js"
        before = portal.read_bytes()
        result = self.reconcile()
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn("Merge did not start", result.stderr)
        self.assertNotIn('"mergedMain"', result.stdout)
        self.assertEqual(local.read_text(), "unsaved toolbox edit")
        self.assertEqual(portal.read_bytes(), before)
        self.assertNotEqual(git(self.checkout, "rev-parse", "--verify", "MERGE_HEAD", check=False).returncode, 0)

    def test_clean_pending_merge_reports_pinned_parent(self):
        sha = self.commit(self.upstream, "authored.txt", "main edit")
        result = self.reconcile()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(git(self.checkout, "rev-parse", "MERGE_HEAD").stdout.strip(), sha)
        self.assertEqual(json.loads(result.stdout.splitlines()[-1])["mergedMain"], sha)
        self.assertEqual((self.checkout / "authored.txt").read_text(), "main edit")

    def test_already_integrated_revision_still_succeeds_without_merge_head(self):
        sha = git(self.checkout, "rev-parse", "HEAD").stdout.strip()
        self.commit(self.checkout, "authored.txt", "toolbox-only edit")
        result = self.reconcile()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout.splitlines()[-1])["mergedMain"], sha)
        self.assertNotEqual(git(self.checkout, "rev-parse", "--verify", "MERGE_HEAD", check=False).returncode, 0)

    def test_existing_merge_is_left_untouched(self):
        sha = self.commit(self.upstream, "authored.txt", "main edit")
        git(self.checkout, "fetch", "origin", "main")
        git(self.checkout, "merge", "--no-commit", "--no-ff", "origin/main")
        before = git(self.checkout, "status", "--porcelain=v1").stdout
        result = self.reconcile()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Existing merge in progress", result.stderr)
        self.assertEqual(git(self.checkout, "status", "--porcelain=v1").stdout, before)
        self.assertEqual(git(self.checkout, "rev-parse", "MERGE_HEAD").stdout.strip(), sha)

    def test_generated_conflict_preserves_existing_recovery(self):
        sha = self.commit(self.upstream, "site/index.html", "main generated page")
        self.commit(self.checkout, "site/index.html", "toolbox generated page")
        result = self.reconcile()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(git(self.checkout, "rev-parse", "MERGE_HEAD").stdout.strip(), sha)
        self.assertEqual(git(self.checkout, "ls-files", "-u").stdout, "")
        self.assertEqual((self.checkout / "site/index.html").read_text(), "toolbox generated page")

    def test_authored_conflict_preserves_index_for_review(self):
        sha = self.commit(self.upstream, "authored.txt", "main edit")
        self.commit(self.checkout, "authored.txt", "toolbox edit")
        result = self.reconcile()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Unresolved authored conflicts", result.stderr)
        self.assertEqual(json.loads((self.checkout / "reports/recovery/unresolved.json").read_text()),
                         {"main": sha, "files": ["authored.txt"]})
        self.assertIn("authored.txt", git(self.checkout, "ls-files", "-u").stdout)
        self.assertNotIn('"mergedMain"', result.stdout)
