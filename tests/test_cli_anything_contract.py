"""Exercise the CLI as a caller, without running a real device backend."""
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

CLI = Path(__file__).resolve().parents[1] / "scripts" / "cli-anything-inta.py"
DEMO_VALUE = "authored-private-name-not-for-stdout-or-stderr"


class CommandContract(unittest.TestCase):
    def run_cli(self, *args):
        return subprocess.run([sys.executable, str(CLI), *args], capture_output=True,
                              check=False, timeout=10, stdin=subprocess.DEVNULL)

    def assert_argument_refusal(self, result, operation):
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stderr, b"")
        self.assertEqual(len(result.stdout.splitlines()), 1)
        self.assertEqual(json.loads(result.stdout),
                         {"operation": operation, "status": "refused", "reason": "invalid-arguments"})

    def test_unknown_or_missing_operation_is_refused_without_echo(self):
        for args in ([], ["--json", DEMO_VALUE], ["--unknown", DEMO_VALUE]):
            with self.subTest(args=args):
                self.assert_argument_refusal(self.run_cli(*args), None)

    def test_missing_required_arguments_for_every_existing_operation(self):
        for operation in ("power-plans", "sleep-states", "startup-inventory", "installed-programs",
                          "storage-preview", "rclone-sha256", "robocopy-preview",
                          "forensics-image-structure"):
            with self.subTest(operation=operation):
                self.assert_argument_refusal(self.run_cli("--json", operation), operation)

    def test_invalid_subcommand_values_are_not_echoed(self):
        storage = ("storage-preview", "--folder", ".", "--agent-binary", ".", "--agent-sha256", "0" * 64)
        for extra in (("--entry-limit", DEMO_VALUE), ("--entry-limit",), ("--unexpected", DEMO_VALUE)):
            with self.subTest(extra=extra):
                self.assert_argument_refusal(self.run_cli(*storage, *extra), storage[0])

    def test_help_is_still_human_readable(self):
        for args, flag in ((("--help",), b"power-plans"),
                           (("--json", "power-plans", "--help"), b"--agent-sha256")):
            with self.subTest(args=args):
                result = self.run_cli(*args)
                self.assertEqual(result.returncode, 0)
                self.assertEqual(result.stderr, b"")
                self.assertIn(b"usage:", result.stdout)
                self.assertIn(flag, result.stdout)

    def test_valid_invocation_refused_before_native_dispatch_keeps_old_envelope(self):
        result = self.run_cli("--json", "power-plans", "--agent-binary", ".",
                              "--agent-sha256", "0" * 64)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stderr, b"")
        self.assertEqual(result.stdout.splitlines(), [b'{"operation": "power-plans", "status": "refused"}'])

    @unittest.skipIf(os.name == "nt", "must not run native Robocopy")
    def test_valid_nonready_invocation_keeps_exit_one(self):
        result = self.run_cli("--json", "robocopy-preview", "--source", ".", "--destination", ".",
                              "--robocopy-sha256", "0" * 64)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stderr, b"")
        self.assertEqual(json.loads(result.stdout), {"operation": "robocopy-preview",
                         "status": "unsupported", "writesRequested": False, "recursive": False})


if __name__ == "__main__":
    unittest.main()
