"""The public wallpaper allowlist rejects missing, extra or changed files."""
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location(
    'inta_wallpaper_gate', Path(__file__).resolve().parents[1] / 'scripts/check-customer-wallpapers.py')
gate = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(gate)


class CustomerWallpaperGateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'wallpapers'
        self.root.mkdir()
        self.files = {
            'android-aosp.png': b'original image',
            'android-aosp.NOTICE.txt': b'upstream notice',
            'android-aosp.provenance.json': b'{"source":"upstream"}',
        }
        self.assertEqual(set(self.files), set(gate.APPROVED))
        mock = {name: (len(data), hashlib.sha256(data).hexdigest())
                for name, data in self.files.items()}
        self.addCleanup(patch.stopall)
        patch.object(gate, 'APPROVED', mock).start()
        for name, data in self.files.items():
            (self.root / name).write_bytes(data)

    def rejected(self):
        with self.assertRaises((OSError, ValueError)):
            gate.verify_public_wallpapers(self.root)

    def test_exact_set_accepted(self):
        gate.verify_public_wallpapers(self.root)

    def test_extra_file_rejected(self):
        (self.root / 'windows-xp-bliss.jpg').write_bytes(b'unknown')
        self.rejected()

    def test_missing_notice_rejected(self):
        (self.root / 'android-aosp.NOTICE.txt').unlink()
        self.rejected()

    def test_equal_length_drift_rejected_for_each_file(self):
        for name, content in self.files.items():
            with self.subTest(name=name):
                path = self.root / name
                path.write_bytes(bytes([content[0] ^ 1]) + content[1:])
                self.rejected()
                path.write_bytes(content)

    def test_nested_directory_rejected(self):
        (self.root / 'unexpected').mkdir()
        self.rejected()

    def test_directory_for_file_rejected(self):
        path = self.root / 'android-aosp.png'
        path.unlink()
        path.mkdir()
        self.rejected()

    def test_missing_directory_rejected(self):
        self.root = self.root.with_name('missing')
        self.rejected()

    def test_symlink_file_rejected(self):
        path = self.root / 'android-aosp.png'
        outside = self.root.parent / 'copy.png'
        outside.write_bytes(self.files[path.name])
        path.unlink()
        try:
            path.symlink_to(outside)
        except (OSError, NotImplementedError):
            self.skipTest('Symlink creation unavailable on this test runner')
        self.rejected()

    def test_symlink_root_rejected(self):
        real = self.root
        self.root = real.with_name('linked')
        try:
            self.root.symlink_to(real, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest('Symlink creation unavailable on this test runner')
        self.rejected()
