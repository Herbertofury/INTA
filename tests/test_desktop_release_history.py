"""Use real local Git histories; stop before any Desktop build or signing."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
RELEASE = Path("native/release/release.ps1")
SHELL = shutil.which("pwsh") or shutil.which("powershell.exe")


@unittest.skipUnless(SHELL, "PowerShell required for Desktop release preflight")
class DesktopReleaseHistoryTests(unittest.TestCase):
    def test_empty_shallow_and_full_checkouts(self):
        with tempfile.TemporaryDirectory() as work:
            parent = Path(work)
            full = parent / "full source"
            full.mkdir()
            empty = parent / "no commits"
            empty.mkdir()
            shallow = parent / "short history"
            env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
            env.update(HOME=work, GIT_CONFIG_NOSYSTEM="1", GIT_ALLOW_PROTOCOL="file",
                       POWERSHELL_TELEMETRY_OPTOUT="1", POWERSHELL_UPDATECHECK="Off", NO_COLOR="1")

            def git(repo, *args):
                return subprocess.check_output(["git", *args], cwd=repo, env=env, text=True).strip()

            for repo in (empty, full):
                git(repo, "init", "-q")
                (repo / RELEASE).parent.mkdir(parents=True)
                shutil.copyfile(ROOT / RELEASE, repo / RELEASE)
            git(full, "config", "user.name", "Fixture")
            git(full, "config", "user.email", "fixture@example.invalid")
            git(full, "add", ".")
            git(full, "commit", "-qm", "First")
            git(full, "commit", "-q", "--allow-empty", "-m", "Second")
            git(parent, "clone", "-q", "--depth=1", full.as_uri(), str(shallow))
            self.assertEqual(git(full, "rev-parse", "HEAD"), git(shallow, "rev-parse", "HEAD"))
            self.assertEqual(git(full, "rev-list", "--count", "HEAD"), "2")
            self.assertEqual(git(shallow, "rev-list", "--count", "HEAD"), "1")

            # This existing-output guard immediately follows the history check.
            # It keeps even the valid control away from all packaging commands.
            output = parent / "existing"
            output.mkdir()
            for repo, message in ((empty, "committed HEAD"), (shallow, "full Git history"),
                                  (full, "Select a new release output directory")):
                with self.subTest(checkout=repo.name):
                    result = subprocess.run(
                        [SHELL, "-NoProfile", "-NonInteractive", "-File", str(repo / RELEASE),
                         "-OutputDirectory", str(output), "-Thumbprint", "fixture"],
                        cwd=parent, env={**env, "GIT_ALLOW_PROTOCOL": "none"},
                        capture_output=True, text=True, timeout=30,
                    )
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn(message, result.stderr)
                    self.assertFalse((repo / "target").exists())
            self.assertEqual(list(output.iterdir()), [])
            self.assertEqual(git(shallow, "rev-parse", "--is-shallow-repository"), "true")
