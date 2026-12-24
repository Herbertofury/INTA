"""Test the real API26 preflight without starting SDK, ADB or an emulator."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "mobile/android/api26-smoke/run.sh"


@unittest.skipUnless(os.name == "posix" and shutil.which("bash"), "POSIX Bash fixture")
class Api26RunnerScope(unittest.TestCase):
    def test_exact_hosted_runner_context_only(self):
        sha = subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "HEAD"], text=True).strip()
        base = {
            "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
            "GITHUB_REPOSITORY": "Herbertofury/INTA", "GITHUB_SHA": sha,
        }
        cases = [
            ("ordinary PR", {"GITHUB_EVENT_NAME": "pull_request", "GITHUB_REF": "refs/pull/123/merge"}, True),
            ("canonical main", {"GITHUB_EVENT_NAME": "push", "GITHUB_REF": "refs/heads/main"}, True),
            ("non-main push", {"GITHUB_EVENT_NAME": "push", "GITHUB_REF": "refs/heads/feature"}, False),
            ("fork push", {"GITHUB_EVENT_NAME": "push", "GITHUB_REF": "refs/heads/main", "GITHUB_REPOSITORY": "other/INTA"}, False),
            ("local", {"GITHUB_ACTIONS": "false", "GITHUB_EVENT_NAME": "push", "GITHUB_REF": "refs/heads/main"}, False),
            ("self hosted", {"RUNNER_ENVIRONMENT": "self-hosted", "GITHUB_EVENT_NAME": "push", "GITHUB_REF": "refs/heads/main"}, False),
            ("manual dispatch", {"GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/main"}, False),
            ("PR head ref", {"GITHUB_EVENT_NAME": "pull_request", "GITHUB_REF": "refs/pull/123/head"}, False),
            ("PR target", {"GITHUB_EVENT_NAME": "pull_request_target", "GITHUB_REF": "refs/heads/main"}, False),
            ("checkout mismatch", {"GITHUB_EVENT_NAME": "push", "GITHUB_REF": "refs/heads/main", "GITHUB_SHA": "0" * 40}, False),
            ("malformed SHA", {"GITHUB_EVENT_NAME": "pull_request", "GITHUB_REF": "refs/pull/123/merge", "GITHUB_SHA": "HEAD"}, False),
        ]
        with tempfile.TemporaryDirectory() as scratch:
            # The first invocation of timeout is immediately after the read-only
            # runner/checkout gate. This sentinel never runs its arguments.
            stop = Path(scratch) / "timeout"
            stop.write_text("#!/bin/sh\nprintf 'PRECHECK_BOUNDARY_ONLY\\n'\nexit 77\n", encoding="utf8")
            stop.chmod(0o700)
            for name, changes, allowed in cases:
                with self.subTest(name=name):
                    env = dict(os.environ, **base)
                    env.update(changes)
                    env["PATH"] = scratch + os.pathsep + env["PATH"]
                    for key in ("ANDROID_HOME", "JAVA_HOME_21_X64", "RUNNER_TEMP"):
                        env.pop(key, None)
                    run = subprocess.run(["bash", str(SCRIPT)], env=env, capture_output=True, text=True, timeout=10)
                    self.assertEqual(run.returncode, 77 if allowed else 1, run.stdout + run.stderr)
                    self.assertEqual("PRECHECK_BOUNDARY_ONLY" in run.stdout, allowed)
                    if allowed:
                        self.assertIn("Checkout " + sha, run.stdout)
