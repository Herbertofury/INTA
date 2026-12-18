"""Synthetic regressions for the shared brand registry's PNG header validation."""
import hashlib
from pathlib import Path
import struct
import sys
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from brand_icons import load_registry, validate_registry


class BrandPngHeaderTests(unittest.TestCase):
    def setUp(self):
        original = next(iter(load_registry(ROOT)["assets"].values()))
        self.raw = (ROOT / original["path"]).read_bytes()
        self.asset = dict(original, path="fixture.png")

    def validate(self, data, **overrides):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "fixture.png").write_bytes(data)
            asset = {**self.asset, "sha256": hashlib.sha256(data).hexdigest(), **overrides}
            return validate_registry({"assets": {"fixture": asset}}, root)

    def test_good_header_keeps_existing_icon(self):
        self.assertEqual(self.validate(self.raw), [])

    def test_magic_bytes_alone_do_not_make_a_valid_png_header(self):
        for data in (self.raw[:8], self.raw[:32], self.raw[:12] + b"IDAT" + self.raw[16:],
                     self.raw[:8] + struct.pack(">I", 14) + self.raw[12:],
                     self.raw[:32] + bytes([self.raw[32] ^ 1]) + self.raw[33:]):
            with self.subTest(header=data[:33]):
                self.assertIn("fixture: invalid PNG header", self.validate(data))

    def test_png_dimensions_must_match_registry_integers(self):
        width, height = struct.unpack(">II", self.raw[16:24])
        wrong = 60 if width != 60 else 61
        fixtures = ((self.raw, {"width": wrong}), (self.raw, {"width": str(width)}),
                    (self.raw, {"width": float(width)}))
        for data, overrides in fixtures:
            with self.subTest(overrides=overrides):
                self.assertIn("fixture: invalid thumbnail dimensions", self.validate(data, **overrides))

        # Valid header checksum, but an out-of-range image disguised by normal registry dimensions.
        chunk = self.raw[12:16] + struct.pack(">II", 512, height) + self.raw[24:29]
        raw = self.raw[:12] + chunk + struct.pack(">I", zlib.crc32(chunk)) + self.raw[33:]
        self.assertIn("fixture: invalid thumbnail dimensions", self.validate(raw))
