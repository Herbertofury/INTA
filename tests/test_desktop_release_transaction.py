"""Exercise the release transaction with local fixtures; no signer or Windows build."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
TRANSACTION = ROOT / "native/release/release-transaction.ps1"
SHELL = shutil.which("pwsh") or shutil.which("powershell.exe")
NAMES = {"INTA-Desktop-x64.msi", "INTA-Desktop-portable-x64.zip", "SHA256SUMS"}

HARNESS = r"""
param($Transaction, $TestRoot, $Scenario)
$ErrorActionPreference = 'Stop'
$dest = Join-Path $TestRoot 'Final Release'
$target = Join-Path $TestRoot 'target'
function Write-Fixture($path, $label) {
    foreach ($name in 'INTA-Desktop-x64.msi','INTA-Desktop-portable-x64.zip','SHA256SUMS') {
        [IO.File]::WriteAllText((Join-Path $path $name), $label)
    }
}
& $Transaction -Destination $dest -WorkRoot $target -Assemble {
    param($out,$work)
    if ((Test-Path -LiteralPath $dest) -or ([IO.Path]::GetDirectoryName($out) -cne $TestRoot)) {
        throw 'Publication was not staged in a fresh sibling.'
    }
    [IO.File]::WriteAllText((Join-Path $work 'scratch'), 'fixture')
    'assembling-fixture'
    Write-Fixture $out 'candidate'
    'context: checking INTA-Desktop-x64.msi'
    # make-msi.py prints its output as a standalone line, before the signing check.
    Join-Path $out 'INTA-Desktop-x64.msi'
    if ($Scenario -eq 'incomplete') { [IO.File]::Delete((Join-Path $out 'SHA256SUMS')) }
    if ($Scenario -eq 'failure') { throw 'Synthetic verification failed' }
    if ($Scenario -eq 'wrong-case') {
        [IO.File]::Delete((Join-Path $out 'SHA256SUMS'))
        [IO.File]::WriteAllText((Join-Path $out 'sha256sums'), 'candidate')
    }
    if ($Scenario -eq 'race') {
        # A second build finishes after our precheck but before our rename.
        & $Transaction -Destination $dest -WorkRoot $target -Assemble {
            param($otherOut, $otherWork)
            Write-Fixture $otherOut 'winner'
            [pscustomobject]@{sourceDigest='winner-receipt';revision='winner'}
        }
    }
    if ($Scenario -ne 'missing-receipt') {
        [pscustomobject]@{sourceDigest='candidate-receipt';revision='fixture'}
    }
}
"""


@unittest.skipUnless(SHELL, "PowerShell required for Desktop release transaction")
class ReleaseTransactionTests(unittest.TestCase):
    def setUp(self):
        fixture = tempfile.TemporaryDirectory()
        self.addCleanup(fixture.cleanup)
        self.root = Path(fixture.name).resolve() / "QA [release]"
        self.dest = self.root / "Final Release"
        self.harness = self.root / "mock.ps1"
        self.prior = self.root / "target/release-bundle-historical"
        self.prior.mkdir(parents=True)
        (self.prior / "keep").write_bytes(b"prior")
        self.harness.write_text(HARNESS, encoding="utf-8")

    def attempt(self, scenario, *, success=False):
        result = subprocess.run(
            [SHELL, "-NoProfile", "-NonInteractive", "-File", str(self.harness),
             str(TRANSACTION), str(self.root), scenario],
            capture_output=True, text=True, timeout=30,
            env={**os.environ, "NO_COLOR": "1", "POWERSHELL_TELEMETRY_OPTOUT": "1",
                 "POWERSHELL_UPDATECHECK": "Off"},
        )
        self.assertEqual(result.returncode == 0, success, result.stderr)
        self.assertEqual("candidate-receipt" in result.stdout, success)
        lines = result.stdout.splitlines()
        self.assertEqual("assembling-fixture" in lines, scenario != "existing")
        self.assertEqual("context: checking INTA-Desktop-x64.msi" in lines, scenario != "existing")
        self.assertNotIn(".inta-pending-", result.stdout)
        self.assertEqual(lines.count(str(self.dest / "INTA-Desktop-x64.msi")), int(success))
        self.assertEqual(list(self.root.glob(".inta-pending-*")), [])
        self.assertEqual(list(self.prior.parent.iterdir()), [self.prior])
        self.assertEqual((self.prior / "keep").read_bytes(), b"prior")
        return result.stderr

    def test_failure_can_retry_same_destination(self):
        self.assertIn("Synthetic verification failed", self.attempt("failure"))
        self.assertFalse(self.dest.exists())
        for scenario, message in (("wrong-case", "Unexpected Desktop release output"),
                                  ("incomplete", "Incomplete Desktop release output"),
                                  ("missing-receipt", "Missing Desktop release receipt")):
            with self.subTest(scenario=scenario):
                self.assertIn(message, self.attempt(scenario))
                self.assertFalse(self.dest.exists())
        self.attempt("success", success=True)
        self.assertEqual({f.name: f.read_bytes() for f in self.dest.iterdir()},
                         {name: b"candidate" for name in NAMES})

    def test_late_winner_and_existing_release_are_untouched(self):
        self.attempt("race")
        self.assertEqual({f.name: f.read_bytes() for f in self.dest.iterdir()},
                         {name: b"winner" for name in NAMES})
        before = {p: (p.stat().st_ino, p.stat().st_mtime_ns, p.read_bytes())
                  for p in self.dest.iterdir()}
        self.assertIn("Select a new release output directory", self.attempt("existing"))
        self.assertEqual(before, {p: (p.stat().st_ino, p.stat().st_mtime_ns, p.read_bytes())
                                  for p in self.dest.iterdir()})
