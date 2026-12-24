"""Verify exact merged-main Windows packaging, without enabling release writes."""
from pathlib import Path
import re
import unittest


WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/inta-desktop-release.yml"


def event(source, name):
    match = re.search(rf"^  {name}:\n((?:    [^\n]*\n|\n)*)", source, re.MULTILINE)
    if not match:
        raise AssertionError(f"Missing {name} trigger")
    return match[1]


def paths(block):
    match = re.search(r"^    paths:\n((?:      - [^\n]+\n)+)", block, re.MULTILINE)
    if not match:
        raise AssertionError("Missing scoped paths")
    return match[1].splitlines()


class DesktopMainVerification(unittest.TestCase):
    def setUp(self):
        self.source = WORKFLOW.read_text(encoding="utf8")

    def test_main_push_runs_same_scoped_fixture_as_review(self):
        review = event(self.source, "pull_request")
        push = event(self.source, "push")
        self.assertIn("    branches: [main]\n", push)
        self.assertEqual(paths(review), paths(push))
        for path in ("native/**", "tests/verify_desktop_startup_dialog.ps1",
                     "tests/test_desktop_main_verification.py",
                     ".github/workflows/inta-desktop-release.yml"):
            self.assertIn(f"      - '{path}'", paths(push))
        self.assertIn("  workflow_dispatch:\n", self.source)

    def test_cleanup_selection_fixture_runs_on_pr_and_main(self):
        for trigger in ("pull_request", "push"):
            self.assertIn("      - 'tests/verify_cleanup_selection.ps1'", paths(event(self.source, trigger)))
        start = self.source.index("      - name: Verify cleanup review selection with inert records")
        end = self.source.index("      - name:", start + 1)
        block = self.source[start:end]
        self.assertIn("shell: pwsh", block)
        self.assertIn("./tests/verify_cleanup_selection.ps1", block)
        self.assertIn("No cleanup actions.", block)
        self.assertIn("$result.Count -ne 1", block)
        self.assertNotIn("cleanup --approve", block)

    def test_development_update_fixture_runs_on_pr_and_main(self):
        for trigger in ("pull_request", "push"):
            self.assertIn("      - 'tests/verify_development_updates.ps1'", paths(event(self.source, trigger)))
        start = self.source.index("      - name: Verify obsolete development update offers with inert callbacks")
        end = self.source.index("      - name:", start + 1)
        block = self.source[start:end]
        self.assertIn("shell: pwsh", block)
        self.assertIn("./tests/verify_development_updates.ps1", block)
        self.assertIn("no process or live watcher.", block)
        self.assertIn("$result.Count -ne 1", block)

    def test_integrated_state_fixture_runs_on_pr_and_main(self):
        for trigger in ("pull_request", "push"):
            self.assertIn("      - 'tests/verify_integrated_state.ps1'", paths(event(self.source, trigger)))
        start = self.source.index("      - name: Verify isolated native integration test state")
        end = self.source.index("      - name:", start + 1)
        block = self.source[start:end]
        self.assertIn("shell: pwsh", block)
        self.assertIn("./tests/verify_integrated_state.ps1", block)
        self.assertIn("24 isolated preflight and launch-boundary cases", block)
        self.assertIn("$result.Count -ne 1", block)

    def test_optimization_selection_fixture_runs_on_pr_and_main(self):
        for trigger in ("pull_request", "push"):
            self.assertIn("      - 'tests/verify_optimization_selection.ps1'", paths(event(self.source, trigger)))
        start = self.source.index("      - name: Verify Optimization detail ownership with inert records")
        end = self.source.index("      - name:", start + 1)
        block = self.source[start:end]
        self.assertIn("shell: pwsh", block)
        self.assertIn("./tests/verify_optimization_selection.ps1", block)
        self.assertIn("No diagnostics or changes.", block)
        self.assertIn("$result.Count -ne 1", block)

    def test_console_address_fixture_runs_on_pr_and_main(self):
        for trigger in ("pull_request", "push"):
            self.assertIn("      - 'tests/verify_console_address.ps1'", paths(event(self.source, trigger)))
        start = self.source.index("      - name: Verify console address review with inert paste events")
        end = self.source.index("      - name:", start + 1)
        block = self.source[start:end]
        self.assertIn("shell: pwsh", block)
        self.assertIn("./tests/verify_console_address.ps1", block)
        self.assertIn("No clipboard or network.", block)
        self.assertIn("$result.Count -ne 1", block)

    def test_workspace_probe_requires_original_process_and_live_diagnostics(self):
        script = (WORKFLOW.parents[2] / "native/release/verify-workspace.ps1").read_text(encoding="utf8")
        root = script[script.index("function Read-OwnedWorkspace"):script.index("function Identified")]
        self.assertIn("$identity.ProcessId -ne $p.Id", root)
        self.assertIn("[IntPtr]$identity.NativeWindowHandle -ne $handle", root)
        self.assertIn("$handle -ne $script:workspaceHandle", root)
        self.assertIn("$identity.Name -cne 'INTA Desktop'", root)
        wait = script[script.index("function Wait-For"):script.index("try {\n    $window = Wait-For")]
        self.assertIn("$script:window = Read-OwnedWorkspace", wait)
        self.assertIn("AddSeconds(30)", wait)
        self.assertIn("if ($p.HasExited) { throw", wait)
        self.assertIn("throw \"Timed out waiting for $Description.", wait)
        self.assertEqual(script.count("::Pattern).Select()"), 1)
        self.assertIn("'Workspace navigation'", script)
        self.assertIn("$page.Current.Name -ceq 'Diagnostics'", script)
        self.assertIn("Named 'Capability diagnostics'", script)
        self.assertIn("Named 'Review phone repair draft...'", script)
        self.assertIn("Verified 7-Zip catalog row HelpText", script)

    def test_checkpoint_selection_fixture_runs_on_pr_and_main(self):
        for trigger in ("pull_request", "push"):
            self.assertIn("      - 'tests/verify_checkpoint_selection.ps1'", paths(event(self.source, trigger)))
        start = self.source.index("      - name: Verify checkpoint selection and history with inert records")
        end = self.source.index("      - name:", start + 1)
        block = self.source[start:end]
        self.assertIn("shell: pwsh", block)
        self.assertIn("./tests/verify_checkpoint_selection.ps1", block)
        self.assertIn("Labels only, no operations.", block)
        self.assertIn("$result.Count -ne 1", block)

    def test_signin_review_fixture_runs_on_pr_and_main(self):
        for trigger in ("pull_request", "push"):
            self.assertIn("      - 'tests/verify_startup_review.ps1'", paths(event(self.source, trigger)))
        start = self.source.index("      - name: Verify sign-in review refresh with inert records")
        end = self.source.index("      - name:", start + 1)
        block = self.source[start:end]
        self.assertIn("shell: pwsh", block)
        self.assertIn("./tests/verify_startup_review.ps1", block)
        self.assertIn("List-only fixture.", block)
        self.assertIn("$result.Count -ne 1", block)

    def test_development_staging_tests_packaged_source_on_pr_and_main(self):
        for trigger in ("pull_request", "push"):
            self.assertIn("      - 'native/**'", paths(event(self.source, trigger)))
        package = self.source.index("      - name: Build a signed fixture and exercise the entire package")
        start = self.source.index("      - name: Check fresh and existing Desktop development staging")
        end = self.source.index("      - name:", start + 1)
        block = self.source[start:end]
        self.assertLess(package, start)
        self.assertIn("python -I -B native/release/test_devsync.py --check-portable -v", block)

    def test_development_staging_runs_in_real_windows_python_311(self):
        original = self.source.index("      - name: Check fresh and existing Desktop development staging")
        setup = self.source.index("          python-version: '3.11'")
        start = self.source.index("      - name: Check packaged development staging with Windows Python 3.11")
        self.assertLess(original, setup)
        self.assertLess(setup, start)
        block = self.source[start:]
        self.assertIn("os.name == 'nt' and sys.version_info[:2] == (3, 11)", block)
        self.assertIn("python -I -B native/release/test_devsync.py --check-portable -v", block)
        self.assertIn("if ($LASTEXITCODE) { exit $LASTEXITCODE }", block)

    def test_exact_event_revision_is_checked_before_fixture(self):
        proof = self.source.index("      - name: Verify the exact workflow event checkout")
        package = self.source.index("      - name: Build a signed fixture and exercise the entire package")
        self.assertLess(proof, package)
        block = self.source[proof:package]
        self.assertIn("git rev-parse HEAD", block)
        self.assertIn("$commit -cne $env:GITHUB_SHA", block)
        self.assertIn("git rev-parse 'HEAD^{tree}'", block)

    def test_disposable_verification_has_no_release_write(self):
        self.assertIn("permissions:\n  contents: read\njobs:", self.source)
        self.assertIn("runs-on: windows-latest", self.source)
        self.assertIn("persist-credentials: false", self.source)
        self.assertIn("CN=INTA disposable build test", self.source)
        self.assertIn("-KeyExportPolicy NonExportable", self.source)
        self.assertIn("$env:RUNNER_TEMP 'inta-release'", self.source)
        self.assertIn("tests/verify_desktop_startup_dialog.ps1 -DisposablePortableZip", self.source)
        self.assertNotRegex(self.source, r"(?i)(?:gh\s+release\s+(?:create|upload)|contents:\s*write|upload-artifact@|secrets\.)")
