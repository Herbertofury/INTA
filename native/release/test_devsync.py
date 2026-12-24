"""Exercise development build staging without activating a worker, compiler or signer."""

import contextlib
import ctypes
import importlib.util
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch


WORKER = Path(__file__).with_name("devsync.py")


class BuildRequested(Exception):
    """The fixture stops when sync requests a build inside its temporary stage."""


def worker_for(profile):
    spec = importlib.util.spec_from_file_location("devsync_fixture", WORKER)
    worker = importlib.util.module_from_spec(spec)
    with contextlib.ExitStack() as stack:
        stack.enter_context(patch.dict(os.environ, LOCALAPPDATA=str(profile)))
        if os.name != "nt":
            stack.enter_context(patch.dict(sys.modules, msvcrt=Mock()))
            stack.enter_context(patch.object(ctypes, "WinDLL", create=True, return_value=Mock()))
        spec.loader.exec_module(worker)
    return worker


class DevelopmentStagingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name).resolve()
        self.root = base / "fresh checkout"
        self.root.mkdir()
        self.target = self.root / "target"
        worker = self.worker = worker_for(base / "profile")
        worker.HOME.mkdir(parents=True)
        info = self.root.stat()
        cfg = dict(source=str(self.root), volume=str(info.st_dev), fileId=str(info.st_ino),
                   buildPath="", thumbprint="0" * 40)
        worker.CONFIG.write_text(json.dumps(cfg), encoding="utf8")
        if os.name != "nt":
            # Hosted Windows uses the actual configuration, locks and directory handles.
            worker.checked_config = lambda: (cfg, self.root)
            worker.lock = worker.handle = lambda path: contextlib.nullcontext()
        self.pointers = {}
        worker.shutil = Mock()
        worker.shutil.disk_usage.return_value.free = 1024**3
        worker.subprocess = Mock(CREATE_NO_WINDOW=0, STDOUT=-2)
        worker.subprocess.check_output.return_value = b"b" * 64
        worker.subprocess.run.side_effect = self.stop_at_build

    def stop_at_build(self, args, **options):
        self.assertEqual(args[3], "--output")
        stage = Path(args[4]).parent
        self.assertEqual(stage.parent, self.target)
        self.assertTrue(stage.name.startswith("sync-") and stage.is_dir())
        self.assertEqual(options["cwd"], self.root)
        self.assertEqual(options["env"]["CARGO_TARGET_DIR"], str(self.target))
        raise BuildRequested()

    def remember_existing_revisions(self):
        for name, marker in (("active.txt", b"a"), ("previous.txt", b"c")):
            self.pointers[name] = marker * 64
            (self.worker.HOME / name).write_bytes(self.pointers[name])

    def tearDown(self):
        paths = (self.worker.HOME / name for name in ("active.txt", "previous.txt"))
        self.assertEqual({p.name: p.read_bytes() for p in paths if p.exists()}, self.pointers)

    def rollback_fixture(self):
        self.remember_existing_revisions()
        self.worker.subprocess.run.side_effect = None
        status = self.worker.HOME / "status.json"
        receipt = json.dumps({"state": "current", "sourceDigest": "a" * 64, "updated": 1}).encode()
        status.write_bytes(receipt)
        return status, receipt

    def test_rollback_reports_the_verified_previous_digest(self):
        status, _ = self.rollback_fixture()
        with patch.object(self.worker, "time", SimpleNamespace(time=lambda: 42)):
            self.worker.rollback()
        previous = self.pointers["previous.txt"].decode()
        self.pointers["active.txt"] = (previous + os.linesep).encode()
        self.worker.subprocess.run.assert_called_once_with(
            [str(WORKER.resolve().with_name("INTA Verify.exe")),
             str(self.worker.HOME / "revisions" / previous), previous], check=True,
        )
        self.assertEqual(json.loads(status.read_bytes()),
                         {"state": "rolled-back", "sourceDigest": previous, "updated": 42})

    def test_rollback_refusals_preserve_status_and_pointers(self):
        status, receipt = self.rollback_fixture()
        previous = self.worker.HOME / "previous.txt"
        previous.write_bytes(b"invalid")
        with self.assertRaisesRegex(ValueError, "Invalid previous revision"):
            self.worker.rollback()
        self.worker.subprocess.run.assert_not_called()
        self.assertEqual(previous.read_bytes(), b"invalid")
        self.assertEqual(status.read_bytes(), receipt)
        previous.write_bytes(self.pointers["previous.txt"])
        self.worker.subprocess.run.side_effect = subprocess.CalledProcessError(1, "fixture")
        with self.assertRaises(subprocess.CalledProcessError):
            self.worker.rollback()
        self.assertEqual(status.read_bytes(), receipt)

    def test_rollback_pointer_write_failure_does_not_report_success(self):
        status, receipt = self.rollback_fixture()
        with patch.object(self.worker, "atomic", side_effect=OSError("pointer unavailable")) as write:
            with self.assertRaisesRegex(OSError, "pointer unavailable"):
                self.worker.rollback()
        write.assert_called_once_with(self.worker.HOME / "active.txt", "c" * 64 + "\n")
        self.assertEqual(status.read_bytes(), receipt)

    def test_rollback_status_failure_reports_committed_pointer_without_retry(self):
        status, receipt = self.rollback_fixture()
        atomic = self.worker.atomic

        def fail_status(path, content):
            if path == status:
                raise OSError("receipt unavailable")
            atomic(path, content)

        self.pointers["active.txt"] = b"c" * 64 + os.linesep.encode()
        with patch.object(self.worker, "atomic", side_effect=fail_status) as write:
            with self.assertRaisesRegex(RuntimeError, r"saved active\.txt.*status\.json"):
                self.worker.rollback()
        self.assertEqual([c.args[0] for c in write.call_args_list], [self.worker.HOME / "active.txt", status])
        self.worker.subprocess.run.assert_called_once()
        self.assertEqual(status.read_bytes(), receipt)

    def test_first_sync_creates_stage_and_failed_build_can_retry(self):
        self.assertFalse(self.target.exists())
        with self.assertRaises(BuildRequested):
            self.worker.sync()
        self.assertEqual(list(self.target.iterdir()), [])
        self.assertFalse((self.worker.HOME / "active.txt").exists())
        self.assertFalse((self.worker.HOME / "previous.txt").exists())
        self.remember_existing_revisions()
        retained = self.target / "keep.txt"
        retained.write_bytes(b"existing cache")
        with self.assertRaises(BuildRequested):
            self.worker.sync()
        self.assertEqual(list(self.target.iterdir()), [retained])
        self.assertEqual(retained.read_bytes(), b"existing cache")

    def test_unchanged_source_and_low_space_do_not_create_target(self):
        self.remember_existing_revisions()
        self.worker.subprocess.check_output.return_value = b"a" * 64
        self.worker.sync()
        self.worker.subprocess.check_output.return_value = b"b" * 64
        self.worker.shutil.disk_usage.return_value.free = 0
        with self.assertRaisesRegex(OSError, "512 MiB"):
            self.worker.sync()
        self.assertFalse(self.target.exists())
        self.worker.subprocess.run.assert_not_called()

    def test_file_at_target_is_preserved(self):
        self.target.write_bytes(b"not a directory")
        with self.assertRaisesRegex(ValueError, "target directory"):
            self.worker.sync()
        self.assertEqual(self.target.read_bytes(), b"not a directory")
        self.worker.subprocess.run.assert_not_called()

    def test_python_311_parent_metadata_and_refusals(self):
        # A 3.11 Path has no is_junction(). Never follow a redirected parent to classify it.
        parent = Mock(spec=["lstat", "is_symlink"])
        parent.is_symlink.return_value = False
        root = SimpleNamespace(parents=(parent,))
        with patch.object(self.worker, "os", SimpleNamespace(name="nt")):
            parent.lstat.return_value = SimpleNamespace(st_mode=stat.S_IFDIR, st_file_attributes=0)
            self.worker.guard_inputs(root)
            parent.lstat.assert_called_once_with()
            for mode, attrs in ((stat.S_IFDIR, stat.FILE_ATTRIBUTE_REPARSE_POINT),
                                (stat.S_IFLNK, 0), (stat.S_IFREG, 0)):
                with self.subTest(mode=mode, attrs=attrs):
                    parent.lstat.return_value = SimpleNamespace(st_mode=mode, st_file_attributes=attrs)
                    with self.assertRaisesRegex(ValueError, "ancestor"):
                        self.worker.guard_inputs(root)
            parent.lstat.side_effect = PermissionError("metadata unavailable")
            with self.assertRaises(PermissionError):
                self.worker.guard_inputs(root)

    def test_redirected_target_is_not_used(self):
        other = self.root / "other"
        other.mkdir()
        if os.name == "nt":
            cmd = Path(os.environ["SystemRoot"]) / "System32/cmd.exe"
            subprocess.run([cmd, "/d", "/c", "mklink", "/J", "target", "other"],
                           cwd=self.root, check=True, capture_output=True)
            self.addCleanup(self.target.rmdir)
            self.assertEqual(self.target.lstat().st_reparse_tag, stat.IO_REPARSE_TAG_MOUNT_POINT)
        else:
            self.target.symlink_to(other, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "ancestor"):
            self.worker.guard_inputs(self.target / "checkout")
        with self.assertRaisesRegex(ValueError, "target directory"):
            self.worker.sync()
        self.assertEqual(list(other.iterdir()), [])
        self.worker.subprocess.run.assert_not_called()


if __name__ == "__main__":
    if "--check-portable" in sys.argv:
        sys.argv.remove("--check-portable")
        packaged = Path(os.environ["RUNNER_TEMP"]) / "inta-portable/devsync.py"
        if packaged.read_bytes() != WORKER.read_bytes():
            sys.exit("Portable development worker differs from tested source")
        print("Portable development worker matches the staging test source.")
    unittest.main()
