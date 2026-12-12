"""Regression checks for INTA's existing temporary YARA-X qualification."""

from contextlib import ExitStack
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import manage


PIN = next(pin for pin in manage.PINS if pin["id"] == "yara-x")
ENGINE = os.environ.get("INTA_YR_TEST_EXE")


class YaraFixture(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="INTA fixture ")
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name).resolve()
        # Exercise the actual fixture on any host without changing its Windows
        # production gate or the real os module used by pathlib/subprocess.
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.object(manage, "os", SimpleNamespace(
            name="nt",
            environ={"SystemRoot": os.environ.get("SystemRoot", str(self.work))},
            path=os.path,
            fsync=os.fsync,
        )))
        stack.enter_context(patch.object(manage.platform, "machine", return_value="x86_64"))

    @staticmethod
    def override_runner(run):
        return patch.object(manage, "subprocess", SimpleNamespace(
            run=run, DEVNULL=subprocess.DEVNULL, PIPE=subprocess.PIPE, STDOUT=subprocess.STDOUT,
        ))

    def run_fake(self, transform=None, operation=None):
        def run(args, **kwargs):
            operation = args[1]
            if operation == "--version":
                return subprocess.CompletedProcess(
                    args, 0, f"yara-x-cli {PIN['version']}\n".encode(), None
                )
            self.assertEqual(operation, "scan")
            target = Path(kwargs["cwd"]) / args[-1]
            report = {"version": PIN["version"], "matches": []}
            if target.name == "sample.txt":
                report["matches"].append({"rule": "INTA_fixture", "file": str(target)})
            code, stderr = 0, b""
            if transform:
                report, code, stderr = transform(target, report)
            stdout = json.dumps(report).encode()
            # Faithfully simulate subprocess' previous merged-output behavior.
            if kwargs["stderr"] == subprocess.STDOUT:
                return subprocess.CompletedProcess(args, code, stdout + stderr, None)
            return subprocess.CompletedProcess(args, code, stdout, stderr)

        with self.override_runner(run):
            if operation is not None:
                return operation()
            return manage.fixture(PIN, Path("fake-yr"), self.work)

    def test_expected_controls_and_receipt_shape(self):
        receipt = self.run_fake()
        self.assertEqual(receipt["outcome"], "passed")
        self.assertEqual(receipt["mode"], "temporary local fixture")
        self.assertEqual(
            receipt["operations"],
            [{"operation": step, "exitCode": 0} for step in ("--version", "scan", "scan")],
        )
        self.assertEqual((self.work / "negative.txt").read_bytes(), b"ordinary text")

    def test_exit_zero_empty_report_with_diagnostic_is_not_a_clean_control(self):
        def transform(target, report):
            error = b"error: can't open negative.txt (os error 2)" if target.name == "negative.txt" else b""
            return report, 0, error

        with self.assertRaisesRegex(manage.Failure, "diagnostics"):
            self.run_fake(transform)

    def test_positive_must_refer_to_exact_rule_and_target(self):
        for changed in ({"rule": "NOT_INTA_fixture"}, {"file": str(self.work / "other.txt")}):
            def transform(target, report):
                if target.name == "sample.txt":
                    report["matches"][0].update(changed)
                return report, 0, b""

            with self.subTest(changed=changed), self.assertRaisesRegex(manage.Failure, "Positive"):
                self.run_fake(transform)

    def test_negative_rejects_any_match_and_incorrect_schema_or_version(self):
        for update in (
            {"matches": [{"rule": "UNEXPECTED", "file": str(self.work / "negative.txt")}]},
            {"matches": None},
            {"version": "0.0.0"},
            {"version": None},
        ):
            def transform(target, report):
                if target.name == "negative.txt":
                    report.update(update)
                return report, 0, b""

            with self.subTest(update=update), self.assertRaises(manage.Failure):
                self.run_fake(transform)

    def test_failed_control_does_not_promote_package_or_block_retry(self):
        root = self.work / "toolbox"
        root.mkdir()
        artifact = self.work / "local.zip"
        content = self.work / "fake-yr.exe"
        content.write_bytes(b"mock packaged executable")
        with zipfile.ZipFile(artifact, "w") as archive:
            archive.write(content, PIN["member"])
        pin = dict(PIN, exeSha256=manage.digest(content))

        def activate():
            return manage.activate(root, pin, True, None)

        def error_on_negative(target, report):
            return report, 0, b"unreadable control" if target.name == "negative.txt" else b""

        with (
            patch.object(manage, "cache", return_value=artifact),
            patch.object(manage, "source", return_value=self.work),
            patch.object(manage, "git", return_value=b"fixture notice"),
        ):
            with self.assertRaisesRegex(manage.Failure, "diagnostics"):
                self.run_fake(error_on_negative, activate)
            self.assertEqual(list(root.rglob("tool.json")), [])
            self.assertEqual(list(root.rglob(".inta-stage-*")), [])
            relative = self.run_fake(operation=activate)
        exe = root / relative
        self.assertEqual(exe.read_bytes(), content.read_bytes())
        receipt = manage.data(exe.parents[1] / "TEST-RESULTS/fixture.json")
        self.assertEqual(receipt["outcome"], "passed")

    @unittest.skipUnless(ENGINE, "set INTA_YR_TEST_EXE to a verified 1.25.0 binary")
    def test_real_engine_match_no_match_and_missing_input(self):
        exe = Path(ENGINE).resolve(strict=True)
        self.assertEqual(manage.fixture(PIN, exe, self.work)["outcome"], "passed")
        run = subprocess.run

        def disappear_before_scan(args, **kwargs):
            if args[1] == "scan" and args[-1] == "negative.txt":
                (self.work / "negative.txt").unlink()
                result = run(args, **kwargs)
                self.assertEqual(result.returncode, 0)
                diagnostics = result.stderr if result.stderr is not None else result.stdout
                self.assertIn(b"negative.txt", diagnostics)
                return result
            return run(args, **kwargs)

        with (
            self.override_runner(disappear_before_scan),
            self.assertRaisesRegex(manage.Failure, "diagnostics"),
        ):
            manage.fixture(PIN, exe, self.work)
