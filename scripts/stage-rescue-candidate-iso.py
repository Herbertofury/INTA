#!/usr/bin/env python3
"""Verify the original Actions archive and stage only its exact Rescue ISO."""
import argparse
import hashlib
import os
import re
import stat
import tempfile
import zipfile
import zlib
from pathlib import Path

ISO = "inta-rescue-amd64.iso"
CREATOR = "INTA-Media-Creator.pyz"
SUMS = "SHA256SUMS"
REQUIRED = {ISO, CREATOR, SUMS}
ALLOWED = REQUIRED | {"inta-rescue-amd64.packages"}
CHUNK = 1024 * 1024


class BoundedZipInput:
    """Bound central-directory reads as well as streamed member reads."""

    def __init__(self, stream):
        self.stream = stream
        self.size = stream.seek(0, 2)
        self.seek = stream.seek
        self.tell = stream.tell
        self.seekable = stream.seekable

    def read(self, size=-1):
        if size < 0:
            size = max(0, self.size - self.tell())
        if size > CHUNK:
            raise ValueError("Candidate ZIP metadata exceeds the read limit")
        return self.stream.read(size)


def sha256(stream, write=None):
    digest = hashlib.sha256()
    size = 0
    for block in iter(lambda: stream.read(CHUNK), b""):
        size += len(block)
        digest.update(block)
        if write is not None:
            write(block)
    return digest.hexdigest(), size


def verify_and_copy(archive, archive_sha, iso_sha, iso_bytes, write):
    if (not all(re.fullmatch(r"[0-9a-f]{64}", value) for value in (archive_sha, iso_sha))
            or iso_bytes < 1):
        raise ValueError("Expected exact original archive and ISO identities")
    archive.seek(0)
    if sha256(archive)[0] != archive_sha:
        raise ValueError("Original candidate ZIP SHA-256 did not match")
    # The ZIP parser sees exactly the already-hashed open file description.
    with zipfile.ZipFile(BoundedZipInput(archive)) as candidate:
        members = candidate.infolist()
        names = [member.orig_filename for member in members]
        if len(names) != len(set(names)):
            raise ValueError("Duplicate candidate ZIP member name")
        if not REQUIRED <= set(names) <= ALLOWED:
            raise ValueError("Missing or unexpected candidate ZIP member")
        if any(member.is_dir() or stat.S_IFMT(member.external_attr >> 16) not in (0, stat.S_IFREG)
               for member in members):
            raise ValueError("Candidate ZIP member is not a regular file")
        if any(member.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) for member in members):
            raise ValueError("Unexpected candidate ZIP compression method")

        iso = candidate.getinfo(ISO)
        manifest = candidate.getinfo(SUMS)
        if iso.file_size != iso_bytes:
            raise ValueError("Original candidate ISO byte count did not match")
        if manifest.file_size > 1024:
            raise ValueError("Original candidate checksum list exceeds the size limit")
        records = {}
        for line in candidate.read(manifest).decode("ascii").splitlines():
            item = re.fullmatch(r"([0-9a-f]{64}) [ *](inta-rescue-amd64\.iso|INTA-Media-Creator\.pyz)", line)
            if item is None or item[2] in records:
                raise ValueError("Unexpected original candidate checksum record")
            records[item[2]] = item[1]
        if set(records) != {ISO, CREATOR} or records[ISO] != iso_sha:
            raise ValueError("Original candidate checksum list did not match")
        with candidate.open(CREATOR) as creator:
            if sha256(creator)[0] != records[CREATOR]:
                raise ValueError("Original candidate Creator SHA-256 did not match")
        with candidate.open(iso) as source:
            if sha256(source, write) != (iso_sha, iso_bytes):
                raise ValueError("Original candidate ISO SHA-256 or byte count did not match")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("archive_sha256")
    parser.add_argument("iso_sha256")
    parser.add_argument("iso_bytes", type=int)
    args = parser.parse_args()
    try:
        # This workflow-owned destination must not already exist. Stage on the
        # same filesystem and expose the known final name only after validation.
        args.destination.mkdir(mode=0o700)
        try:
            with tempfile.TemporaryDirectory(dir=args.destination) as stage, args.archive.open("rb") as archive:
                staged = Path(stage) / ISO
                with staged.open("xb") as output:
                    verify_and_copy(archive, args.archive_sha256, args.iso_sha256, args.iso_bytes, output.write)
                    output.flush()
                    os.fsync(output.fileno())
                with staged.open("rb") as saved:
                    if sha256(saved) != (args.iso_sha256, args.iso_bytes):
                        raise ValueError("Written candidate ISO SHA-256 or byte count did not match")
                staged.rename(args.destination / ISO)
        except BaseException:
            # Only remove our own empty destination; preserve any conflicting file.
            # A failed verification must not prevent an explicit retry.
            try:
                args.destination.rmdir()
            except OSError:
                pass
            raise
    except (UnicodeError, OSError, RuntimeError, EOFError, zipfile.BadZipFile, zlib.error):
        parser.exit(1, "Candidate receipt refused: unreadable ZIP, checksum list, or staging folder\n")
    except ValueError as error:
        parser.exit(1, f"Candidate receipt refused: {error}\n")


if __name__ == "__main__":
    main()
