"""Read-only release checks with a disposable ISO, never a mounted volume."""
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import sys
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
