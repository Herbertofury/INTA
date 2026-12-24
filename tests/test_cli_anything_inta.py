import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("inta_harness", ROOT / "scripts/cli-anything-inta.py")
harness = importlib.util.module_from_spec(spec)
spec.loader.exec_module(harness)


class NativeHarness(unittest.TestCase):
    def setUp(self):
        fixture = tempfile.TemporaryDirectory()
        self.addCleanup(fixture.cleanup)
        self.binary = pathlib.Path(fixture.name) / "inta-agent"
        self.binary.write_bytes(b"mocked native fixture")
        self.pin = hashlib.sha256(self.binary.read_bytes()).hexdigest()

    def test_exact_read_only_backend_command(self):
        payload = b'{"status":"ready","activeId":"12345678-1234-4321-9876-123456789abc","plans":[{"id":"12345678-1234-4321-9876-123456789abc","name":"Balanced"}],"errorCode":null}'
        with patch.object(harness.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, payload, b"")) as run:
            self.assertEqual(harness.inventory(self.binary, self.pin)["plans"][0]["name"], "Balanced")
        run.assert_called_once_with([str(self.binary), "--power-plans"], capture_output=True, check=True, shell=False, timeout=12)

    def test_windows_style_digest_case_preserves_exact_pin(self):
        scheme = "12345678-1234-4321-9876-123456789abc"
        report = dict(status="ready", activeId=scheme, plans=[dict(id=scheme, name="Balanced")], errorCode=None)
        payload = json.dumps(report).encode()
        mixed = "".join(ch.upper() if i % 2 == 0 else ch for i, ch in enumerate(self.pin))
        for accepted in (self.pin.upper(), mixed, self.pin):
            with self.subTest(pin=accepted):
                with patch.object(harness.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, payload, b"")) as run:
                    self.assertEqual(harness.inventory(self.binary, accepted), report)
                run.assert_called_once_with([str(self.binary), "--power-plans"], capture_output=True,
                                            check=True, shell=False, timeout=12)

        mismatched = ("A" if self.pin[0] != "a" else "B") + self.pin[1:].upper()
        refused = ("G" + self.pin[1:], "\uff26" + self.pin[1:], self.pin[:-1], self.pin + "\n", mismatched)
        for rejected in refused:
            with self.subTest(pin=rejected):
                with patch.object(harness.subprocess, "run") as run, self.assertRaises(ValueError):
                    harness.inventory(self.binary, rejected)
                run.assert_not_called()

    def test_sleep_state_snapshot_is_a_fixed_one_shot_with_strict_boolean_flags(self):
        report = dict(schema=1, status="ready", readOnly=True, source="system-power-capabilities-prefix",
                      states=dict(standbyS1=False, standbyS2=False, standbyS3=True, hibernateS4=True,
                                  hibernationFilePresent=False))
        def result():
            return subprocess.CompletedProcess([], 0, json.dumps(report).encode(), b"")
        with patch.object(harness.subprocess, "run", return_value=result()) as run:
            self.assertEqual(harness.sleep_states(self.binary, self.pin), report)
        run.assert_called_once_with([str(self.binary), "--sleep-states"], capture_output=True, check=True,
                                    shell=False, timeout=12, stdin=subprocess.DEVNULL)
        report["states"]["standbyS3"] = 1
        with patch.object(harness.subprocess, "run", return_value=result()), self.assertRaises(ValueError):
            harness.sleep_states(self.binary, self.pin)
        report.update(status="unavailable", states=None)
        with patch.object(harness.subprocess, "run", return_value=result()):
            self.assertEqual(harness.sleep_states(self.binary, self.pin)["status"], "unavailable")
        report["states"] = {"extra": "must-not-be-reported"}
        with patch.object(harness.subprocess, "run", return_value=result()), self.assertRaises(ValueError):
            harness.sleep_states(self.binary, self.pin)

    def test_startup_validates_source_coverage_and_never_invokes_shell(self):
        def source(scope, view, key, names=()):
            return dict(scope=scope, view=view, key=key, status="read", entryNames=list(names), truncated=False)
        rows = [source("current-user", "shared", "Run", ("Synthetic",)),
                source("current-user", "shared", "RunOnce"),
                source("machine", "default", "Run"),
                source("machine", "default", "RunOnce")]
        report = dict(schema=1, scope="windows-logon-run-keys-only", readOnly=True,
                      enabledState="not-evaluated", argumentsCollected=False, sources=rows)
        def result():
            return subprocess.CompletedProcess([], 0, json.dumps(report).encode(), b"")
        with patch.object(harness.subprocess, "run", return_value=result()) as run:
            self.assertEqual(harness.startup_inventory(self.binary, self.pin)["status"], "ready")
        run.assert_called_once_with([str(self.binary), "--startup-inventory"], capture_output=True,
                                    check=True, shell=False, timeout=12)
        rows[1]["status"] = "unavailable"
        with patch.object(harness.subprocess, "run", return_value=result()):
            self.assertEqual(harness.startup_inventory(self.binary, self.pin)["status"], "incomplete")
        rows[1]["entryNames"] = ["Unexpected"]
        with patch.object(harness.subprocess, "run", return_value=result()):
            with self.assertRaises(ValueError):
                harness.startup_inventory(self.binary, self.pin)
        rows[1] = rows[0]
        with patch.object(harness.subprocess, "run", return_value=result()):
            with self.assertRaises(ValueError):
                harness.startup_inventory(self.binary, self.pin)

    def test_startup_folder_opt_in_and_private_field_refusal(self):
        sources = [dict(scope=scope, view=view, key=key, status="read", entryNames=[], truncated=False)
                   for scope, view in (("current-user", "shared"), ("machine", "default"))
                   for key in ("Run", "RunOnce")]
        folders = [dict(scope="current-user", status="read", entryNames=["Example tool.lnk"], truncated=False),
                   dict(scope="all-users", status="not-present", entryNames=[], truncated=False)]
        report = dict(schema=2, scope="windows-logon-registrations-and-local-startup-folders",
                      readOnly=True, enabledState="not-evaluated", argumentsCollected=False,
                      sources=sources, startupFolders=folders, startupSettingsUri="ms-settings:startupapps")
        def response():
            return subprocess.CompletedProcess([], 0, json.dumps(report).encode(), b"")
        with patch.object(harness.subprocess, "run", return_value=response()) as call:
            self.assertEqual(harness.startup_inventory(self.binary, self.pin, True)["status"], "ready")
        call.assert_called_once_with([str(self.binary), "--startup-inventory", "--include-folders"],
                                    capture_output=True, check=True, shell=False, timeout=12)
        folders[1]["status"] = "location-not-scanned"
        with patch.object(harness.subprocess, "run", return_value=response()):
            self.assertEqual(harness.startup_inventory(self.binary, self.pin, True)["status"], "incomplete")
            with self.assertRaises(ValueError):
                harness.startup_inventory(self.binary, self.pin)
        for replacement in (["C:/private/name"], ["two", "two"], [".."], ["unexpected:stream"], [None]):
            with self.subTest(replacement=replacement):
                folders[0]["entryNames"] = replacement
                with patch.object(harness.subprocess, "run", return_value=response()):
                    with self.assertRaises(ValueError):
                        harness.startup_inventory(self.binary, self.pin, True)
        folders[0]["entryNames"] = []
        folders[0]["path"] = "C:/private"
        with patch.object(harness.subprocess, "run", return_value=response()):
            with self.assertRaises(ValueError):
                harness.startup_inventory(self.binary, self.pin, True)

    def test_program_display_metadata_only(self):
        report = dict(schema=1, scope="windows-desktop-registrations", readOnly=True,
                      commandsCollected=False, skipped=0, errors=0, capped=False,
                      rows=[dict(name="Synthetic", version="1.0", publisher="Publisher", scope="Current user")])
        def run():
            return subprocess.CompletedProcess([], 0, json.dumps(report).encode(), b"")
        with patch.object(harness.subprocess, "run", return_value=run()) as call:
            self.assertEqual(harness.installed_programs(self.binary, self.pin)["status"], "ready")
        call.assert_called_once_with([str(self.binary), "--installed-programs"], capture_output=True,
                                    check=True, shell=False, timeout=12)
        report["errors"] = 1
        with patch.object(harness.subprocess, "run", return_value=run()):
            self.assertEqual(harness.installed_programs(self.binary, self.pin)["status"], "incomplete")
        report["rows"][0]["uninstallString"] = "not a display field"
        with patch.object(harness.subprocess, "run", return_value=run()):
            with self.assertRaises(ValueError):
                harness.installed_programs(self.binary, self.pin)

    def test_storage_reports_only_valid_aggregate_totals_and_exact_arguments(self):
        target = self.binary.parent / "folder with spaces & symbols"
        report = dict(schemaVersion=1, resultType="storage-preview", observedAt="2026-11-28T02:59:20.1234567+00:00",
                      minimumAgeDays=7, entryLimit=5, entriesScanned=2, filesScanned=2, logicalBytes=9,
                      olderFiles=1, olderLogicalBytes=5, specialEntriesSkipped=0, readErrors=0,
                      depthLimitedDirectories=0, entryLimitReached=False, partial=False)
        def output():
            return subprocess.CompletedProcess([], 0, json.dumps(report).encode(), b"")
        with patch.object(harness.subprocess, "run", return_value=output()) as call:
            self.assertEqual(harness.storage_preview(self.binary, self.pin, target, 7, 5)["status"], "ready")
        call.assert_called_once_with([str(self.binary), "--storage-preview", str(target), "7", "5"],
                                    capture_output=True, check=True, shell=False, timeout=30)
        for name, files, total, older, older_bytes, read_errors, expected in (
            ("all old", 2, 9, 2, 9, 0, "ready"),
            ("all old zero-byte", 2, 0, 2, 0, 0, "ready"),
            ("empty", 0, 0, 0, 0, 0, "ready"),
            ("old subset", 2, 9, 1, 5, 0, "ready"),
            ("recent zero-byte", 2, 9, 1, 9, 0, "ready"),
            ("partial all old", 2, 9, 2, 9, 1, "incomplete"),
            ("partial empty", 0, 0, 0, 0, 1, "incomplete"),
            ("all old bytes missing", 2, 9, 2, 0, 0, None),
            ("all old bytes differ", 2, 9, 2, 5, 0, None),
            ("partial all old bytes differ", 2, 9, 2, 5, 1, None),
        ):
            candidate = dict(report, entriesScanned=files, filesScanned=files, logicalBytes=total,
                             olderFiles=older, olderLogicalBytes=older_bytes,
                             readErrors=read_errors, partial=bool(read_errors))
            reply = subprocess.CompletedProcess([], 0, json.dumps(candidate).encode(), b"")
            with self.subTest(name=name), patch.object(harness.subprocess, "run", return_value=reply):
                if expected is None:
                    with self.assertRaisesRegex(ValueError, "inconsistent native storage totals"):
                        harness.storage_preview(self.binary, self.pin, target, 7, 5)
                else:
                    self.assertEqual(harness.storage_preview(self.binary, self.pin, target, 7, 5),
                                     {"status": expected, **candidate})
        report.update(entriesScanned=5, entryLimitReached=True, partial=True)
        with patch.object(harness.subprocess, "run", return_value=output()):
            self.assertEqual(harness.storage_preview(self.binary, self.pin, target, 7, 5)["status"], "incomplete")
        for key, invalid in (("filesScanned", True), ("olderLogicalBytes", 10), ("partial", False),
                             ("observedAt", "2026-02-30T02:59:20+00:00"), ("entryLimit", 6), ("rootPath", str(target))):
            present, saved = key in report, report.get(key)
            report[key] = invalid
            with patch.object(harness.subprocess, "run", return_value=output()):
                with self.assertRaises(ValueError):
                    harness.storage_preview(self.binary, self.pin, target, 7, 5)
            if present:
                report[key] = saved
            else:
                del report[key]
        with patch.object(harness.subprocess, "run") as call:
            for folder, days, limit in ((pathlib.Path("relative"), 7, 5),
                                        (pathlib.Path(self.binary.anchor), 7, 5), (target, 7, 0), (target, -1, 5)):
                with self.assertRaises(ValueError):
                    harness.storage_preview(self.binary, self.pin, folder, days, limit)
        call.assert_not_called()

    def test_rclone_receives_only_bounded_stdin_and_pinned_command(self):
        binary = self.binary.rename(self.binary.with_name("rclone.exe" if harness.os.name == "nt" else "rclone"))
        data = b"local fixture"
        selected = binary.parent.resolve() / "private client & file.bin"
        selected.write_bytes(data)
        digest = hashlib.sha256(data).hexdigest()
        result = subprocess.CompletedProcess([], 0, (digest+"  -\n").encode(), b"unprojected")
        with patch.dict(harness.os.environ, {"RCLONE_CONFIG": "secret", "HTTPS_PROXY": "private"}):
            with patch.object(harness.subprocess, "run", return_value=result) as call:
                binary = binary.resolve()
                self.assertEqual(harness.rclone_local_sha256(binary, self.pin, selected, digest)["status"], "ready")
            cmd = call.call_args.args[0]
            self.assertEqual(cmd, [str(binary), "--config=", "hashsum", "sha256", "-"])
            self.assertEqual(call.call_args.kwargs["input"], data)
            self.assertFalse(call.call_args.kwargs["shell"])
            self.assertFalse({"RCLONE_CONFIG", "HTTPS_PROXY"} & set(call.call_args.kwargs["env"]))
        with patch.object(harness.subprocess, "run", return_value=result):
            self.assertEqual(harness.rclone_local_sha256(binary, self.pin, selected, "0" * 64)["status"], "mismatch")
        with patch.object(harness.subprocess, "run") as call:
            for file in (selected.parent, pathlib.Path("relative.bin")):
                with self.assertRaises(ValueError):
                    harness.rclone_local_sha256(binary, self.pin, file, digest)
            with patch.object(harness, "MAX_LOCAL_HASH", 2), self.assertRaises(ValueError):
                harness.rclone_local_sha256(binary, self.pin, selected, digest)
        call.assert_not_called()
        self.assertEqual(selected.read_bytes(), data)

    def test_robocopy_binds_only_the_fixed_dry_run(self):
        src, dst = pathlib.PureWindowsPath("C:/safe source"), pathlib.PureWindowsPath("C:/safe target")
        binary = pathlib.PureWindowsPath("C:/Windows/System32/robocopy.exe")
        with (patch.object(harness, "os", unittest.mock.Mock()) as platform,
              patch.object(harness, "windows_compare_directory", side_effect=lambda p:p),
              patch.object(harness, "windows_system_directory", return_value=binary.parent),
              patch.object(harness, "executable", return_value=binary) as admit,
              patch.object(harness.subprocess, "run", return_value=subprocess.CompletedProcess([], 3)) as run):
            platform.name = "nt"
            result = harness.robocopy_metadata_preview(src,dst,self.pin)
            self.assertEqual(result, {"status":"ready","writesRequested":False,"recursive":False,"exitCode":3,
                "copyWouldBeConsidered":True,"extrasReported":True,"mismatchReported":False,"contentCompared":False})
            admit.assert_called_once_with(binary,self.pin,frozenset({"robocopy.exe"}))
            run.assert_called_once_with([str(binary),str(src),str(dst),"*","/L","/XJ","/R:0","/W:0","/NP","/NJH","/NJS","/NFL","/NDL"],
                stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,shell=False,timeout=15)
            run.reset_mock()
            with self.assertRaises(ValueError):
                harness.robocopy_metadata_preview(src,src / "nested",self.pin)
            run.assert_not_called()
            run.return_value = subprocess.CompletedProcess([], 8)
            self.assertEqual(harness.robocopy_metadata_preview(src,dst,self.pin)["status"],"unavailable")

    @unittest.skipUnless(os.name == "nt" and os.environ.get("GITHUB_ACTIONS") == "true"
                         and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted",
                         "requires disposable Windows-only hosted fixture")
    def test_installed_windows_robocopy_leaves_both_fixtures_unchanged(self):
        binary=harness.windows_system_directory() / "robocopy.exe"
        pin=hashlib.sha256(binary.read_bytes()).hexdigest()
        with tempfile.TemporaryDirectory(prefix="INTA Robocopy ") as root:
            src,dst=(pathlib.Path(root)/name for name in ("source folder","target folder"))
            src.mkdir();dst.mkdir()
            new_file=src/"new only.txt"; new_file.write_bytes(b"source fixture")
            extra=dst/"extra only.txt"; extra.write_bytes(b"destination fixture")
            def snapshot():
                return [(p.name,p.read_bytes(),p.stat().st_mtime_ns) for base in (src,dst) for p in sorted(base.iterdir())]
            before=snapshot()
            native=subprocess.run([str(binary),str(src),str(dst),"*","/L","/R:0","/W:0","/XJ"],
                                  capture_output=True, timeout=15, shell=False)
            self.assertTrue(0 <= native.returncode <= 7)
            actual=harness.robocopy_metadata_preview(src,dst,pin)
            self.assertEqual(actual["exitCode"],native.returncode)
            self.assertTrue(actual["copyWouldBeConsidered"])
            self.assertTrue(actual["extrasReported"])
            self.assertEqual(snapshot(),before)
            with self.assertRaises(ValueError):
                harness.robocopy_metadata_preview(src,dst,"0"*64)
            self.assertEqual(snapshot(),before)

    def test_bad_pin_never_launches(self):
        with patch.object(harness.subprocess, "run") as run:
            with self.assertRaises(ValueError):
                harness.inventory(self.binary, "c" * 64)
        run.assert_not_called()

    def test_ambiguous_or_empty_ready_response_refused(self):
        for payload in (b'{"status":"ready","status":"unsupported","activeId":null,"plans":[],"errorCode":null}',
                        b'{"status":"ready","activeId":null,"plans":[],"errorCode":null}'):
            with patch.object(harness.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, payload, b"")):
                with self.assertRaises(ValueError):
                    harness.inventory(self.binary, self.pin)


if __name__ == "__main__":
    unittest.main()
