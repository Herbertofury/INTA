"""Read-only release checks with a disposable ISO, never a mounted volume."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import stat
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/verify-recovery-release.py"
spec = importlib.util.spec_from_file_location("recovery_release", SCRIPT)
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


def fixture():
    data = bytearray(24 * 2048)
    for sector, kind in ((16, 1), (17, 0), (18, 255)):
        struct.pack_into("B6s", data, sector * 2048, kind, b"CD001\x01")
    struct.pack_into("32s", data, 16 * 2048 + 40, b"INTA_RECOVERY")
    struct.pack_into("<32s32xI", data, 17 * 2048 + 7, b"EL TORITO SPECIFICATION", 20)
    catalog = 20 * 2048
    struct.pack_into("<H26xHH", data, catalog, 1, -(1 + 0xaa55) & 0xffff, 0xaa55)
    struct.pack_into("<B5xHI", data, catalog + 32, 0x88, 4, 21)
    struct.pack_into("<BBH", data, catalog + 64, 0x91, 0xef, 1)
    struct.pack_into("<B5xHI", data, catalog + 96, 0x88, 4, 22)
    return data


class RecoveryReleaseTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.iso = self.root / "inta-rescue-recovery-amd64.iso"
        self.sums = self.root / "SHA256SUMS"

    def write_pair(self, data):
        self.iso.write_bytes(data)
        digest = hashlib.sha256(data).hexdigest()
        self.sums.write_bytes(f"{digest}  {self.iso.name}\n".encode("ascii"))
        return digest

    def test_cli_never_trusts_a_locally_rehashed_image_or_another_edition(self):
        self.write_pair(fixture())
        checksums = self.sums.read_bytes()
        for name, sums, reason in (
            (self.iso.name, checksums, "approved Recovery"),
            (self.iso.name, checksums * 2, "exactly one"),
            (self.iso.name, checksums + bytes(65536), "64 KiB"),
            ("inta-rescue-amd64.iso", checksums, "original"),
            ("inta-winpe-amd64.iso", checksums, "original"),
        ):
            with self.subTest(name=name, reason=reason):
                self.sums.write_bytes(sums)
                result = subprocess.run([sys.executable, "-I", "-B", str(SCRIPT), name],
                                        cwd=self.root, timeout=10, capture_output=True, text=True)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(result.stdout, "")
                self.assertIn(reason, json.loads(result.stderr)["error"])
                self.assertEqual(self.iso.read_bytes(), fixture())
                self.assertEqual(self.sums.read_bytes(), sums)

    def test_real_parser_requires_recovery_volume_and_both_firmware_entries(self):
        for case in ("intact", "wrong volume", "missing UEFI", "wrong size"):
            with self.subTest(case=case):
                data = fixture()
                if case == "wrong volume":
                    data[16 * 2048 + 40] = ord("X")
                if case == "missing UEFI":
                    data[20 * 2048 + 96] = 0
                pin = {"sha256": self.write_pair(data), "tag": "rescue-recovery-20261128.2",
                       "bytes": len(data) + int(case == "wrong size")}
                # Only the trusted checkout's release identity is synthetic.
                with patch.object(release, "recovery_pin", return_value=pin):
                    if case == "intact":
                        result = release.verify_recovery(self.iso)
                        self.assertEqual(result["sha256"], pin["sha256"])
                        self.assertEqual(result["edition"], "recovery-only")
                        self.assertEqual(result["bootEntries"], ["bios", "uefi"])
                    else:
                        with self.assertRaisesRegex(ValueError, "Unexpected Recovery"):
                            release.verify_recovery(self.iso)

    def test_checksum_regular_replacement_after_selection_is_refused(self):
        self.write_pair(fixture())
        original = self.sums.read_bytes()
        replacement = self.root / "replacement"
        replacement.write_bytes(original)
        real_open = os.open

        def replace_before_open(name, flags):
            self.assertEqual(Path(name), self.sums)
            os.replace(replacement, self.sums)
            return real_open(name, flags)

        # Same valid bytes, different selected identity must be refused.
        with patch.object(release.os, "open", side_effect=replace_before_open):
            with self.assertRaisesRegex(ValueError, "SHA256SUMS changed before"):
                release.read_checksum_manifest(self.sums)
        self.assertEqual(self.sums.read_bytes(), original)
        self.assertEqual(self.iso.read_bytes(), fixture())

    @unittest.skipUnless(hasattr(os, "mkfifo") and hasattr(os, "O_NONBLOCK"),
                         "POSIX FIFO replacement fixture")
    def test_checksum_fifo_replacement_uses_nonblocking_open_and_refuses(self):
        self.write_pair(fixture())
        real_open = os.open

        def replace_before_open(name, flags):
            self.assertEqual(Path(name), self.sums)
            self.assertTrue(flags & os.O_NONBLOCK, "unsafe blocking FIFO open")
            self.sums.unlink()
            os.mkfifo(self.sums)
            return real_open(name, flags)

        with patch.object(release.os, "open", side_effect=replace_before_open):
            with self.assertRaisesRegex(ValueError, "regular SHA256SUMS"):
                release.read_checksum_manifest(self.sums)
        self.assertTrue(stat.S_ISFIFO(self.sums.lstat().st_mode))
        self.assertEqual(self.iso.read_bytes(), fixture())

    @unittest.skipUnless(hasattr(os, "O_NOFOLLOW") and os.name == "posix",
                         "POSIX no-follow fixture")
    def test_checksum_symlink_replacement_does_not_read_target(self):
        self.write_pair(fixture())
        target = self.root / "other"
        target.write_bytes(self.sums.read_bytes())
        original = target.read_bytes()
        real_open = os.open

        def replace_before_open(name, flags):
            self.assertEqual(Path(name), self.sums)
            self.assertTrue(flags & os.O_NOFOLLOW)
            self.sums.unlink()
            self.sums.symlink_to(target)
            return real_open(name, flags)

        with patch.object(release.os, "open", side_effect=replace_before_open):
            with self.assertRaises(OSError):
                release.read_checksum_manifest(self.sums)
        self.assertTrue(self.sums.is_symlink())
        self.assertEqual(target.read_bytes(), original)

    def test_checksum_changed_during_read_is_refused(self):
        self.write_pair(fixture())
        before = self.sums.stat()
        original = self.sums.read_bytes()
        real_fstat = os.fstat
        calls = 0

        def modify_after_read(fd):
            nonlocal calls
            calls += 1
            if calls == 2:
                self.sums.write_bytes((b"1" if original[:1] == b"0" else b"0") + original[1:])
                os.utime(self.sums, ns=(before.st_atime_ns, before.st_mtime_ns + 2_000_000_000))
            return real_fstat(fd)

        with patch.object(release.os, "fstat", side_effect=modify_after_read):
            with self.assertRaisesRegex(ValueError, "SHA256SUMS changed during"):
                release.read_checksum_manifest(self.sums)
        self.assertEqual(calls, 2)
        self.assertEqual(self.iso.read_bytes(), fixture())

    def test_checksum_path_replaced_after_read_is_refused(self):
        self.write_pair(fixture())
        original = self.sums.read_bytes()
        replacement = self.root / "replacement"
        replacement.write_bytes(original)
        real_lstat = Path.lstat
        calls = 0

        def replace_before_final_stat(path, *args, **kwargs):
            nonlocal calls
            if path == self.sums:
                calls += 1
                if calls == 2:
                    os.replace(replacement, self.sums)
            return real_lstat(path, *args, **kwargs)

        with patch.object(Path, "lstat", replace_before_final_stat):
            with self.assertRaisesRegex(ValueError, "SHA256SUMS changed during"):
                release.read_checksum_manifest(self.sums)
        self.assertEqual(calls, 2)
        self.assertEqual(self.sums.read_bytes(), original)
