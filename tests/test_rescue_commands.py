"""Check only the full-source launcher's command lookup loop, never the tools."""
from pathlib import Path
import subprocess
import sys
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "live/includes.chroot/usr/local/bin/inta-self-test"
LOOKUP = r"""command() {
    [ "$#" = 2 ] && [ "$1" = -v ] || exit 99
    if [ "$2" = "$MISSING" ]; then return 7; fi
    printf '/private/bin/%s\n' "$2"
}
"""


@unittest.skipUnless(sys.platform.startswith("linux"), "Linux Rescue preflight")
class RescueCommands(unittest.TestCase):
    def resolve(self, missing=""):
        checks, boundary, _ = SCRIPT.read_text(encoding="utf-8").partition("test -x /usr/local/bin/inta-rescue")
        self.assertTrue(boundary)
        self.assertTrue(checks.rstrip().endswith("\ndone"))
        return subprocess.run(["/bin/sh"], input=LOOKUP + checks, text=True, capture_output=True,
                              timeout=5, env={"PATH": "/nonexistent", "MISSING": missing})

    def test_available_commands_keep_the_preflight_quiet(self):
        result = self.resolve()
        self.assertEqual((result.returncode, result.stdout, result.stderr), (0, "", ""))

    def test_missing_launcher_dependencies_report_the_name_and_preserve_failure(self):
        for name in ("xfce4-terminal", "lsblk", "inxi", "sudo", "testdisk"):
            with self.subTest(name=name):
                result = self.resolve(name)
                self.assertEqual(result.returncode, 7)
                self.assertEqual(result.stdout, "")
                self.assertEqual(result.stderr, f"Required Rescue command not found: {name}\n")
