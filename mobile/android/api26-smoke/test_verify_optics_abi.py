"""Synthetic, in-memory ZIP/ELF fixtures. No Android SDK or APK input."""

import io
import stat
import struct
import unittest
import warnings
import zipfile
from unittest.mock import patch

from verify_optics_abi import MAX_ARCHIVE, MAX_ENTRIES, MAX_LIBRARY, Refused, verify


# Values are intentionally separate from the verifier's expected mapping.
CASES = (
    ("arm64-v8a", 2, 183),
    ("armeabi-v7a", 1, 40),
    ("x86", 1, 3),
    ("x86_64", 2, 62),
)
NAMES = [f"lib/{abi}/libinta_optics.so" for abi, _, _ in CASES]


def elf(elf_class, machine, byte_order=1):
    size = 52 if elf_class == 1 else 64
    header = bytearray(size)
    header[:7] = b"\x7fELF" + bytes((elf_class, byte_order, 1))
    struct.pack_into("<HHI", header, 16, 3, machine, 1)
    struct.pack_into("<H", header, 40 if elf_class == 1 else 52, size)
    return bytes(header) + b"not an executable payload"


def members():
    return [(name, elf(elf_class, machine)) for name, (_, elf_class, machine) in zip(NAMES, CASES)]


def archive(entries):
    buf = io.BytesIO()
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="Duplicate name:", category=UserWarning)
        with zipfile.ZipFile(buf, "w") as out:
            for name, data in entries:
                out.writestr(name, data)
    return buf


class OpticsAbiTest(unittest.TestCase):
    def test_each_abi_and_only_these_payloads_are_opened(self):
        entries = members() + [("classes.dex", b"not DEX"), ("lib/x86/libother.so", b"not ELF")]
        source = archive(entries)
        opened, reads = [], []
        original_open = zipfile.ZipFile.open
        original_read = zipfile.ZipExtFile.read

        def observe(instance, info, *args, **kwargs):
            opened.append(info.filename)
            return original_open(instance, info, *args, **kwargs)

        def observe_read(member, length=-1):
            reads.append(length)
            return original_read(member, length)

        with patch.object(zipfile.ZipFile, "open", observe), patch.object(zipfile.ZipExtFile, "read", observe_read):
            verify(source)
        self.assertCountEqual(opened, NAMES)
        self.assertCountEqual(reads, [52, 52, 64, 64])

    def test_requires_four_unique_canonical_optics_members(self):
        for extra, message in (
            (members()[:-1], "missing"),
            (members() + [members()[1]], "duplicate"),
            (members() + [("lib/mips/libinta_optics.so", elf(1, 8))], "unexpected"),
            (members() + [("lib/x86/extra/libinta_optics.so", elf(1, 3))], "unexpected"),
            (members() + [("lib\\x86\\libinta_optics.so", elf(1, 3))], "unexpected"),
            (members() + [("lib/x86/libinta_optics.so/", b"")], "unexpected"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(Refused, message):
                verify(archive(extra))

    def test_refuses_wrong_or_malformed_header(self):
        for data, message in (
            (elf(2, 62), "machine"),  # x86_64 under the arm64-v8a ZIP name
            (elf(1, 183) + bytes(12), "class"),
            (elf(2, 183, byte_order=2), "little-endian"),
            (elf(2, 183)[:20], "short ELF"),
            (bytes(80), "missing or short ELF"),
            (elf(2, 183)[:16] + b"\x02\x00" + elf(2, 183)[18:], "shared-object"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(Refused, message):
                verify(archive([(NAMES[0], data), *members()[1:]]))

    def test_refuses_nonregular_optics_member(self):
        info = zipfile.ZipInfo(NAMES[0])
        info.create_system = 3
        info.external_attr = (stat.S_IFLNK | 0o777) << 16
        with self.assertRaisesRegex(Refused, "regular file"):
            verify(archive([(info, elf(2, 183)), *members()[1:]]))

    def test_refuses_encrypted_optics_member_without_reading_it(self):
        original = archive(members()).getvalue()
        central = original.index(b"PK\x01\x02")
        for index, flag in ((central + 8, 1), (6, 1), (central + 8, 0x40)):
            data = bytearray(original)
            data[index] |= flag
            with self.subTest(index=index, flag=flag), self.assertRaisesRegex(Refused, "encrypted"):
                verify(io.BytesIO(data))

    def test_refuses_compressed_optics_member_and_enforces_limits(self):
        info = zipfile.ZipInfo(NAMES[0])
        info.compress_type = zipfile.ZIP_DEFLATED
        for source, message in (
            (archive([(info, b"x" * 8192), *members()[1:]]), "uncompressed"),
            (archive([(NAMES[0], b"x" * (MAX_LIBRARY + 1)), *members()[1:]]), "member size"),
            (archive(members() + [(f"extra-{i}", b"") for i in range(MAX_ENTRIES)]), "entry count"),
            (io.BytesIO(bytes(MAX_ARCHIVE + 1)), "archive size"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(Refused, message):
                verify(source)

    def test_refuses_malformed_zip_or_inconsistent_local_entry(self):
        original = archive(members()).getvalue()
        wrong_local_name = original.replace(NAMES[0].encode(), b"X" + NAMES[0][1:].encode(), 1)
        wrong_local_method = bytearray(original)
        wrong_local_method[8] = 8
        for data in (b"not a ZIP", original[:-12], wrong_local_name, wrong_local_method):
            with self.subTest(length=len(data)), self.assertRaisesRegex(Refused, "ZIP"):
                verify(io.BytesIO(data))


if __name__ == "__main__":
    unittest.main()
