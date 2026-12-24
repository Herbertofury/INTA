"""Check Android CI's freshly built optics ZIP members, not APK signatures or runtime."""

import stat
import struct
import sys
import zipfile


LIBRARY = "libinta_optics.so"
ABIS = {
    "arm64-v8a": (2, 183),
    "armeabi-v7a": (1, 40),
    "x86": (1, 3),
    "x86_64": (2, 62),
}
EXPECTED = {f"lib/{abi}/{LIBRARY}": abi for abi in ABIS}
MAX_ARCHIVE = 8 * 1024 * 1024
MAX_ENTRIES = 256
MAX_LIBRARY = 2 * 1024 * 1024


class Refused(ValueError):
    """A bounded, path-free explanation suitable for the ordinary CI log."""


def require(ok, reason):
    if not ok:
        raise Refused(reason)


def optics_name(name):
    path = name.replace("\\", "/")
    return path.startswith("lib/") and path.rstrip("/").rsplit("/", 1)[-1] == LIBRARY


def check_member(info, abi):
    kind = stat.S_IFMT(info.external_attr >> 16)
    require(kind in (0, stat.S_IFREG) and not info.is_dir() and not info.external_attr & 0x10,
            f"{abi}: optics member is not a regular file")
    require(not info.flag_bits & 0x41, f"{abi}: encrypted optics member")
    # The existing build uses zip -0. Do not decompress even a listed optics entry.
    require(info.compress_type == zipfile.ZIP_STORED and info.compress_size == info.file_size,
            f"{abi}: optics member must be stored uncompressed")
    require(0 < info.file_size <= MAX_LIBRARY, f"{abi}: optics member size outside CI bound")


def check_local_header(source, info, abi, archive_size):
    require(0 <= info.header_offset <= archive_size - 30, f"{abi}: invalid ZIP member offset")
    source.seek(info.header_offset)
    entry = source.read(10)
    require(len(entry) == 10 and entry[:4] == b"PK\x03\x04", f"{abi}: invalid local ZIP header")
    flags, method = struct.unpack_from("<HH", entry, 6)
    require(not flags & 0x41, f"{abi}: encrypted local optics member")
    require(flags == info.flag_bits and method == info.compress_type, f"{abi}: inconsistent local ZIP header")


def check_header(header, abi, elf_class, machine):
    size = 52 if elf_class == 1 else 64
    require(len(header) == size and header[:4] == b"\x7fELF", f"{abi}: missing or short ELF header")
    require(header[4] == elf_class, f"{abi}: wrong ELF class")
    require(header[5:7] == b"\x01\x01", f"{abi}: expected little-endian current ELF identification")
    kind, actual_machine, version = struct.unpack_from("<HHI", header, 16)
    header_size, = struct.unpack_from("<H", header, 40 if elf_class == 1 else 52)
    require(kind == 3 and version == 1 and header_size == size, f"{abi}: invalid shared-object ELF header")
    require(actual_machine == machine, f"{abi}: ELF machine does not match the ABI")


def verify(source):
    """Check only four small headers in a bounded, read-only ZIP."""
    archive_size = source.seek(0, 2)
    require(0 < archive_size <= MAX_ARCHIVE, "archive size outside CI bound")
    source.seek(0)
    try:
        with zipfile.ZipFile(source) as archive:
            entries = archive.infolist()
            require(len(entries) <= MAX_ENTRIES, "archive entry count outside CI bound")
            selected = {}
            for info in entries:
                if not (optics_name(info.orig_filename) or optics_name(info.filename)):
                    continue
                require(info.orig_filename == info.filename and info.filename in EXPECTED,
                        "unexpected optics member path")
                abi = EXPECTED[info.filename]
                require(abi not in selected, f"{abi}: duplicate optics member")
                check_member(info, abi)
                selected[abi] = info
            for abi, (elf_class, machine) in ABIS.items():
                require(abi in selected, f"{abi}: missing optics member")
                info = selected[abi]
                check_local_header(source, info, abi, archive_size)
                with archive.open(info, "r") as member:
                    check_header(member.read(52 if elf_class == 1 else 64), abi, elf_class, machine)
    except (zipfile.BadZipFile, EOFError, RuntimeError, UnicodeError):
        raise Refused("malformed or unreadable ZIP") from None


def main(argv):
    if len(argv) != 1:
        print("Usage: verify_optics_abi.py NEW_UNSIGNED_CI_APK", file=sys.stderr)
        return 2
    try:
        with open(argv[0], "rb") as source:
            verify(source)
    except (Refused, OSError) as error:
        reason = str(error) if isinstance(error, Refused) else "cannot read CI build output"
        print(f"Android optics ABI check failed: {reason}", file=sys.stderr)
        return 1
    print("INTA_ANDROID_OPTICS_ABI_HEADERS_OK arm64-v8a armeabi-v7a x86 x86_64")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
