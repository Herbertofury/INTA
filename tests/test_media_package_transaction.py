"""Verify transactional Media Creator packaging without writing real releases."""
import hashlib
import os
from pathlib import Path
import runpy
import stat
import tempfile
import unittest
from unittest import mock
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PRIOR = b"previous verified fixture bytes"


class MediaPackageTransactionTests(unittest.TestCase):
    def setUp(self):
        self.package = runpy.run_path(str(ROOT / "scripts/package-media.py"))["package"]

    def assert_preserved(self, failure):
        for exists in (False, True):
            with self.subTest(existing=exists), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                target = root / "creator.pyz"
                if exists:
                    target.write_bytes(PRIOR)
                with failure(), self.assertRaises(OSError):
                    self.package(target)
                if exists:
                    self.assertEqual(target.read_bytes(), PRIOR)
                else:
                    self.assertFalse(target.exists())
                self.assertEqual(set(root.iterdir()), {target} if exists else set())

    def test_partial_write_exception(self):
        real = tempfile.NamedTemporaryFile
        class Fault:
            def __init__(self, *args, **kwargs):
                self.stream = real(*args, **kwargs)
            def __enter__(self):
                return self
            def __exit__(self, *args):
                self.stream.close()
            @property
            def name(self):
                return self.stream.name
            def write(self, data):
                self.stream.write(data[:17])
                raise OSError("simulated partial write")
        self.assert_preserved(lambda: mock.patch.object(tempfile, "NamedTemporaryFile", Fault))

    def test_short_write_without_exception(self):
        real = tempfile.NamedTemporaryFile
        class Fault:
            def __init__(self, *args, **kwargs):
                self.stream = real(*args, **kwargs)
            def __enter__(self):
                return self
            def __exit__(self, *args):
                self.stream.close()
            @property
            def name(self):
                return self.stream.name
            def write(self, data):
                return self.stream.write(data[:17])
        self.assert_preserved(lambda: mock.patch.object(tempfile, "NamedTemporaryFile", Fault))

    def test_fsync_failure(self):
        self.assert_preserved(lambda: mock.patch.object(os, "fsync", side_effect=OSError("sync failed")))

    def test_staged_readback_mismatch(self):
        real = Path.read_bytes
        def changed(path):
            data = real(path)
            return bytes([data[0] ^ 1]) + data[1:] if path.name.startswith(".inta-media-") else data
        self.assert_preserved(lambda: mock.patch.object(Path, "read_bytes", changed))

    def test_chmod_failure(self):
        real = Path.chmod
        def failed(path, *args, **kwargs):
            if path.name == "creator.pyz" or path.name.startswith(".inta-media-"):
                raise OSError("mode change failed")
            return real(path, *args, **kwargs)
        self.assert_preserved(lambda: mock.patch.object(Path, "chmod", failed))

    def test_replace_failure_and_retry(self):
        self.assert_preserved(lambda: mock.patch.object(os, "replace", side_effect=PermissionError("locked target")))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            target = root / "creator.pyz"
            target.write_bytes(PRIOR)
            info = self.package(target)
            data = target.read_bytes()
            with zipfile.ZipFile(target) as archive:
                self.assertIsNone(archive.testzip())
                self.assertEqual(archive.read("__main__.py"), (ROOT / "media/inta-media.py").read_bytes())
            self.assertEqual(info["bytes"], len(data))
            self.assertEqual(info["sha256"], hashlib.sha256(data).hexdigest())
            if os.name != "nt":
                self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o755)
            self.assertEqual(self.package(target)["sha256"], info["sha256"])
            self.assertEqual(target.read_bytes(), data)
            self.assertEqual(set(root.iterdir()), {target})
