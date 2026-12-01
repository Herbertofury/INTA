"""Exercise the copied restart check without accessing any Windows registry."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
PWSH = os.getenv("INTA_TEST_PWSH") or shutil.which("pwsh")
OPEN = "[Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine', $view)"
FIXTURE = r"""
$ErrorActionPreference = 'Stop'
class FixtureKey {
    [string]$Path
    FixtureKey([string]$path) { $this.Path = $path }
    [string[]] GetSubKeyNames() {
        switch ($this.Path) {
            '' { return @('SOFTWARE') }
            'SOFTWARE' { return @('Microsoft') }
            'SOFTWARE/Microsoft' { return @('Windows') }
            'SOFTWARE/Microsoft/Windows' { return @('CurrentVersion') }
        }
        if ($this.Path.EndsWith('/CurrentVersion')) {
            return @('WindowsUpdate', 'Component Based Servicing')
        }
        if ($this.Path.EndsWith('/WindowsUpdate')) {
            if ($env:REBOOT_FIXTURE -eq 'missing-parent') { return @() }
            if ($env:REBOOT_FIXTURE -eq 'denied') { throw [UnauthorizedAccessException]::new('fixture denied') }
            return @('Auto Update')
        }
        if ($this.Path.EndsWith('/Auto Update') -and $env:REBOOT_FIXTURE -ne 'clear') {
            return @('RebootRequired')
        }
        return @()
    }
    [FixtureKey] OpenSubKey([string]$name, [bool]$writable) {
        if ($writable) { throw 'Unexpected write' }
        if ($env:REBOOT_FIXTURE -eq 'changed' -and $name -eq 'Auto Update') { return $null }
        return [FixtureKey]::new(($this.Path + '/' + $name).TrimStart('/'))
    }
    [void] Dispose() {}
}
function Open-Fixture {
    param($View)
    if ($View -notin 'Registry64','Registry32') { throw 'Unexpected registry view' }
    if ($env:REBOOT_FIXTURE -eq 'unavailable') { throw 'fixture registry unavailable' }
    [FixtureKey]::new('')
}
function Get-Service {
    [CmdletBinding()]
    param([string[]]$Name)
    if (($Name -join ',') -cne 'TrustedInstaller,wuauserv,msiserver') { throw 'Unexpected service query' }
    foreach ($item in $Name) { [pscustomobject]@{ Name = $item; Status = 'Stopped' } }
}
"""


@unittest.skipUnless(PWSH, "PowerShell required for restart-check fixture")
class UpdateRebootCheckTests(unittest.TestCase):
    def test_marker_states_remain_independent_and_read_only(self):
        cards = json.loads((ROOT / "data/updates-center.json").read_text())["commands"]
        card = next(c for c in cards if c["id"] == "update-reboot-check")
        self.assertEqual(card["risk"], "read-only")
        self.assertEqual(card["code"].count(OPEN), 1)
        with tempfile.TemporaryDirectory() as tmp:
            fixture = Path(tmp, "fixture.ps1")
            fixture.write_text(FIXTURE + card["code"].replace(OPEN, "(Open-Fixture $view)"),
                               encoding="utf-8")
            for mode, expected, reason in (
                ("present", ["Present", "Not found"], ""),
                ("clear", ["Not found", "Not found"], ""),
                ("missing-parent", ["Not found", "Not found"], ""),
                ("denied", ["Unknown", "Not found"], "fixture denied"),
                ("changed", ["Unknown", "Not found"], "listed parent key could not be opened"),
                ("unavailable", ["Unknown", "Unknown"], "fixture registry unavailable"),
            ):
                with self.subTest(mode=mode):
                    run = subprocess.run([PWSH, "-NoProfile", "-NonInteractive", "-File", str(fixture)],
                                         env={**os.environ, "REBOOT_FIXTURE": mode}, text=True,
                                         check=True, timeout=20, capture_output=True)
                    self.assertEqual(run.stderr, "")
                    states = [line.split(":", 1)[1].strip() for line in run.stdout.splitlines()
                              if line.startswith("Status :")]
                    self.assertEqual(states, expected, run.stdout)
                    self.assertIn(reason, run.stdout)
                    for label in ("RebootRequired", "RebootPending", "wuauserv", "does not rule out"):
                        self.assertIn(label, run.stdout)
