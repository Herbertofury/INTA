"""Write a Desktop portable ZIP that Windows and POSIX readers can both unpack."""
import argparse
import hashlib
import ntpath
from pathlib import Path, PureWindowsPath
import stat
import zipfile


def reserved(name):
    if hasattr(ntpath, "isreserved"):
        return ntpath.isreserved(name)
    return PureWindowsPath(name).is_reserved()


def entries(root):
    """Preserve empty directories; never reinterpret a literal backslash as a path."""
    def walk(folder):
        children = sorted(folder.iterdir())
        if not children and folder != root:
            yield folder.relative_to(root).as_posix() + "/", folder
        seen = set()
        for child in children:
            name = child.name
            if (name.casefold() in seen or name.endswith((" ", ".")) or reserved(name)
                    or any(ord(c) < 32 or c in '\\:*?"<>|' for c in name)):
                raise ValueError("Ambiguous or unsupported Windows filename")
            seen.add(name.casefold())
            info = child.lstat()
            if linked(info):
                raise ValueError("Linked payload entry")
            if stat.S_ISDIR(info.st_mode):
                yield from walk(child)
            elif stat.S_ISREG(info.st_mode):
                yield child.relative_to(root).as_posix(), child
            else:
                raise ValueError("Non-regular payload entry")

    def linked(info):
        return stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT

    if linked(root.lstat()) or not root.is_dir():
        raise ValueError("Expected a regular payload directory")
    return dict(walk(root))


def package(root, output):
    if output.resolve().is_relative_to(root.resolve()):
        raise ValueError("Write the ZIP outside the payload")
    expected = entries(root)
    if not expected:
        raise ValueError("Empty Desktop payload")
    # The Windows PowerShell/.NET Framework directory writer can emit literal
    # backslashes. Supply every archive name explicitly, including trailing /.
    with output.open("x+b") as stream:
        with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED, strict_timestamps=False) as archive:
            for name, path in expected.items():
                archive.write(path, name)
        with zipfile.ZipFile(stream) as archive:
            if archive.namelist() != list(expected):
                raise ValueError("Portable ZIP entry paths changed")
            for name, path in expected.items():
                if not name.endswith("/"):
                    with archive.open(name) as packed, path.open("rb") as original:
                        if (hashlib.file_digest(packed, "sha256").digest()
                                != hashlib.file_digest(original, "sha256").digest()):
                            raise ValueError("Portable ZIP content changed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("payload", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    package(args.payload, args.destination)
