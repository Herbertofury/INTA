"""Offline structural checks only: these synthetic catalogs do not boot a guest."""
import hashlib
import importlib.util
import json
import os
import stat
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import textwrap
import unittest
from unittest.mock import patch


MEDIA = Path(__file__).resolve().parents[1] / "native/workbench/media"
spec = importlib.util.spec_from_file_location("rescue_iso", MEDIA / "rescue_iso.py")
iso = importlib.util.module_from_spec(spec)
spec.loader.exec_module(iso)


def image(*sections, platform=0):
    """An initial entry, then (header, platform, count) sections."""
    data = bytearray(24 * 2048)
    for sector, kind in ((16, 1), (17, 0), (18, 255)):
        struct.pack_into("B6s", data, sector * 2048, kind, b"CD001\x01")
    struct.pack_into("32s", data, 16 * 2048 + 40, b"INTA_RESCUE")
    struct.pack_into("<32s32xI", data, 17 * 2048 + 7, b"EL TORITO SPECIFICATION", 20)
    offset = 20 * 2048
    first_word = 1 | (platform << 8)
    struct.pack_into("<H26xHH", data, offset, first_word, -(first_word + 0xaa55) & 0xffff, 0xaa55)
    struct.pack_into("<B5xHI", data, offset + 32, 0x88, 4, 21)
    offset += 64
    for marker, platform, count in sections:
        struct.pack_into("<BBH", data, offset, marker, platform, count)
        offset += 32
        for _ in range(count):
            struct.pack_into("<B5xHI", data, offset, 0x88, 4, 22)
            offset += 32
    return data


class RescueIsoTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="inta-offline-iso-")
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "inta-rescue-amd64.iso"

    def verify_cli(self, data, expected):
        self.path.write_bytes(data)
        manifest = self.path.with_name("SHA256SUMS")
        sums = f"{expected}  {self.path.name}\n".encode("ascii")
        manifest.write_bytes(sums)
        result = subprocess.run(
            [sys.executable, "-B", str(MEDIA / "inta-media.py"), "verify", str(self.path)],
            capture_output=True, text=True, timeout=10,
        )
        self.assertEqual(self.path.read_bytes(), data)
        self.assertEqual(manifest.read_bytes(), sums)
        return result

    def test_cli_reports_only_checked_firmware_entries(self):
        cases = [
            ("inta-rescue-amd64.iso", image(), ["bios"]),
            ("inta-winpe-arm64.iso", image(platform=0xef), ["uefi"]),
            ("inta-winpe-amd64.iso", image((0x91, 0xef, 1)), ["bios", "uefi"]),
            ("inta-rescue-amd64.iso", image((0x90, 0, 1), (0x91, 0xef, 1)), ["bios", "uefi"]),
            ("inta-rescue-amd64.iso", image((0x91, 0xef, 61)), ["bios", "uefi"]),
        ]
        for name, data, modes in cases:
            with self.subTest(name=name, modes=modes):
                self.path = self.path.with_name(name)
                digest = hashlib.sha256(data).hexdigest()
                result = self.verify_cli(data, digest)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stderr, "")
                self.assertEqual(json.loads(result.stdout), {
                    "name": self.path.name, "volumeLabel": "INTA_RESCUE", "bytes": len(data),
                    "bootEntries": modes, "sha256": digest, "checksumMatched": True,
                })

    def test_matching_checksum_does_not_excuse_an_incomplete_catalog(self):
        for sections in (
            ((0x92, 0xef, 1),),                        # invalid first header
            ((0x90, 0xef, 1),),                        # next header missing
            ((0x90, 0xef, 1), (0x92, 0, 1)),          # invalid continuation
            ((0x90, 0xef, 61),),                       # exactly at the sector boundary
        ):
            with self.subTest(sections=sections):
                data = image(*sections)
                result = self.verify_cli(data, hashlib.sha256(data).hexdigest())
                self.assertEqual(result.returncode, 1)
                self.assertEqual(result.stdout, "")
                self.assertIn("El Torito", json.loads(result.stderr)["error"])

    def test_intact_catalog_does_not_excuse_an_incorrect_checksum(self):
        result = self.verify_cli(image((0x91, 0xef, 1)), "0" * 64)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, "")
        self.assertIn("checksum", json.loads(result.stderr)["error"])

    @unittest.skipUnless(hasattr(os, "mkfifo") and hasattr(os, "O_NONBLOCK"), "POSIX FIFO required")
    def test_fifo_selection_and_substitution_do_not_wait_for_a_writer(self):
        # Exercise actual filesystem FIFOs in a disposable subprocess. The
        # original blocking opener would otherwise hang on a real race.
        original = image()
        script = textwrap.dedent("""
            import importlib.util
            import os
            from pathlib import Path
            import sys
            from unittest.mock import patch

            media, filename, checksum, mode = sys.argv[1:]
            spec = importlib.util.spec_from_file_location("rescue_iso", Path(media) / "rescue_iso.py")
            iso = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(iso)
            path = Path(filename)
            actual_open = open

            def replace():
                path.unlink()
                os.mkfifo(path)

            def replace_at_open(name, *args, **kwargs):
                if Path(name) == path:
                    replace()
                return actual_open(name, *args, **kwargs)

            if mode == "selected":
                replace()
            try:
                if mode == "selected":
                    iso.verify_iso(path, checksum)
                else:
                    with patch("builtins.open", side_effect=replace_at_open), patch("io.open", side_effect=replace_at_open):
                        iso.verify_iso(path, checksum)
            except ValueError as error:
                print(error)
            else:
                raise AssertionError("FIFO unexpectedly verified")
        """)
        for mode in ("selected", "substituted"):
            with self.subTest(mode=mode):
                self.path.write_bytes(original)
                try:
                    result = subprocess.run(
                        [sys.executable, "-B", "-c", script, str(MEDIA), str(self.path),
                         hashlib.sha256(original).hexdigest(), mode],
                        capture_output=True, text=True, timeout=5,
                    )
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertEqual(result.stdout.strip(), "ISO must be a regular file.")
                    self.assertEqual(result.stderr, "")
                    self.assertTrue(stat.S_ISFIFO(self.path.lstat().st_mode))
                finally:
                    self.path.unlink(missing_ok=True)

    @unittest.skipIf(os.name == "nt", "POSIX permits replacing a file while it is open")
    def test_replaced_path_cannot_inherit_the_original_file_result(self):
        original = image()
        self.path.write_bytes(original)
        replacement = self.path.with_suffix(".new")
        replacement.write_bytes(image((0x91, 0xef, 1)))
        stamp = self.path.stat().st_mtime_ns
        os.utime(replacement, ns=(stamp, stamp))
        file_digest = hashlib.file_digest

        def replace_during_hash(stream, algorithm):
            digest = file_digest(stream, algorithm)
            replacement.replace(self.path)
            return digest

        with patch.object(iso.hashlib, "file_digest", replace_during_hash):
            with self.assertRaisesRegex(ValueError, "changed"):
                iso.verify_iso(self.path, hashlib.sha256(original).hexdigest())
        self.assertEqual(self.path.read_bytes(), image((0x91, 0xef, 1)))
