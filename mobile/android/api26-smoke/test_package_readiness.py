"""Exercise the real API26 package-readiness block with inert Bash reads."""
from pathlib import Path
import subprocess
import unittest

SCRIPT = Path(__file__).with_name("run.sh")
START = "# boot_completed is not proof that package Binder replies."
END = "printf 'Verified disposable guest"

HARNESS = r'''
set -euo pipefail
scenario=$1
SECONDS=0
deadline=9
fail() { printf 'REFUSED:%s at %s\n' "$*" "$SECONDS" >&2; exit 1; }
require_backend() { :; }
sleep() { SECONDS=$((SECONDS + 1)); }
# No ADB, emulator, install or file operation can occur in this fixture.
budgeted_read() {
    case "$*" in
        '12 guest shell service check package && pm path android')
            if [[ "$scenario" == bad-health ]]; then printf 'Service package: not found\n'; return 0; fi
            printf 'Service package: found\npackage:/system/framework/framework-res.apk\n'
            ;;
        '12 guest shell pm list packages com.inta.mobile')
            case "$scenario" in
                timeout-once) if (( SECONDS == 0 )); then return 124; fi ;;
                persistent-timeout) return 124 ;;
                installed) printf 'package:com.inta.mobile\n' ;;
                other-error) return 1 ;;
                unexpected-output) printf 'Unexpected package-manager response\n' ;;
            esac
            ;;
        *) printf 'unexpected command in fixture\n' >&2; return 99 ;;
    esac
}
'''
# The old source performed a read_once outside the loop. Use its actual
# definition so this same harness can prove the prior timeout failure.
POST = r"""printf 'ACCEPTED at %s\n' "$SECONDS" """


def run_fixture(source, scenario):
    start = source.index(START)
    block = source[start:source.index(END, start)]
    read = source[source.index("read_once() {"):source.index("\nrequire_backend\ndevices=")]
    return subprocess.run(["bash", "-c", HARNESS + read + "\n" + block + "\n" + POST,
                           "fixture", scenario], capture_output=True, text=True, timeout=5)


class PackageReadinessTest(unittest.TestCase):
    def setUp(self):
        self.source = SCRIPT.read_text(encoding="utf-8")

    def test_ready_empty_fresh_guest(self):
        result = run_fixture(self.source, "ready")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("ACCEPTED", result.stdout)

    def test_first_fresh_list_timeout_rechecks_readiness_and_recovers(self):
        result = run_fixture(self.source, "timeout-once")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertRegex(result.stdout, r"ACCEPTED at [1-4]")

    def test_persistent_timeout_exhausts_original_budget(self):
        result = run_fixture(self.source, "persistent-timeout")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("PackageManager readiness exhausted boot budget (fresh package list timed out (exit 124))", result.stderr)
        self.assertNotIn("ACCEPTED", result.stdout)

    def test_non_timeout_failure_and_nonempty_package_list_fail_closed(self):
        for scenario, reason in (("other-error", "fresh package list failed (exit 1)"),
                                 ("installed", "INTA package already present on guest"),
                                 ("unexpected-output", "INTA package already present on guest")):
            with self.subTest(scenario=scenario):
                result = run_fixture(self.source, scenario)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(reason, result.stderr)
                self.assertNotIn("ACCEPTED", result.stdout)

    def test_bad_health_never_accepts_guest(self):
        result = run_fixture(self.source, "bad-health")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("PackageManager readiness exhausted boot budget", result.stderr)
        self.assertNotIn("ACCEPTED", result.stdout)


if __name__ == "__main__":
    unittest.main()
