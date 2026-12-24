#!/usr/bin/env python3
"""Check the published, recovery-only INTA ISO beside SHA256SUMS, offline.

Run from a trusted checkout. Reads the release pin from Media Creator, not the
download directory. This checks bytes and catalog entries, not a live boot.
"""
import argparse
import json
import os
from pathlib import Path
import re
import runpy
import stat
import sys


ROOT = Path(__file__).resolve().parents[1]
ISO = "inta-rescue-recovery-amd64.iso"
MANIFEST_LIMIT = 65_536


def recovery_pin(creator):
    # Support the standalone Creator pin and the edition-aware Creator channel.
    # Neither route may use the default (historical, full Rescue) channel.
    if "STABLE_RECOVERY" in creator:
        pin = creator["STABLE_RECOVERY"]
        if creator["RECOVERY_ISO"] != ISO or pin["qualification"] != "qualified":
            raise ValueError("The bundled Recovery release is not qualified.")
    elif "products" in creator:
        pin = creator["download_channel"]("recovery-only")
        if pin["filename"] != ISO or pin["qualification"] != "recovery-only":
            raise ValueError("The bundled Recovery channel is not recovery-only.")
    else:
        raise ValueError("No approved Recovery channel is available.")
    if not re.fullmatch(r"rescue-recovery-[0-9]{8}\.[0-9]+", pin["tag"]):
        raise ValueError("Expected a pinned Recovery release tag.")
    return pin


def _manifest_identity(info):
    if (not stat.S_ISREG(info.st_mode)
            or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise ValueError("Choose a regular SHA256SUMS file, not a link or special file.")
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns)


def read_checksum_manifest(path):
    # Bind the selected regular file to the read descriptor. Nonblocking and
    # no-follow flags protect the POSIX check/open window from a substituted
    # FIFO or final-component symlink. General filesystem I/O is not timed.
    before = path.lstat()
    identity = _manifest_identity(before)
    if before.st_size > MANIFEST_LIMIT:
        raise ValueError("Checksum manifest exceeds 64 KiB.")
    flags = getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_NOFOLLOW", 0)
    with open(path, "rb", opener=lambda name, mode: os.open(name, mode | flags)) as stream:
        opened = os.fstat(stream.fileno())
        if _manifest_identity(opened) != identity:
            raise ValueError("SHA256SUMS changed before verification.")
        data = stream.read(MANIFEST_LIMIT + 1)
        if len(data) > MANIFEST_LIMIT:
            raise ValueError("Checksum manifest exceeds 64 KiB.")
        observed = os.fstat(stream.fileno())
        # ctime can differ between path and descriptor APIs on Windows;
        # compare it only between like observations.
        if (len(data) != opened.st_size or _manifest_identity(observed) != identity
                or opened.st_ctime_ns != observed.st_ctime_ns):
            raise ValueError("SHA256SUMS changed during verification.")
    after = path.lstat()
    if _manifest_identity(after) != identity or before.st_ctime_ns != after.st_ctime_ns:
        raise ValueError("SHA256SUMS changed during verification.")
    return data


def verify_recovery(path):
    if path.name != ISO:
        raise ValueError(f"Choose the original {ISO}, not a full Rescue or Windows PE ISO.")
    sums = path.with_name("SHA256SUMS")
    if any(item.is_symlink() or not item.is_file() for item in (path, sums)):
        raise ValueError("Choose a regular Recovery ISO alongside its regular SHA256SUMS file.")

    creator = runpy.run_path(str(ROOT / "media/inta-media.py"))
    pin = recovery_pin(creator)
    data = read_checksum_manifest(sums)
    expected = creator["expected_digest"](data.decode("ascii"), ISO)
    if expected != pin["sha256"]:
        raise ValueError("SHA256SUMS differs from the approved Recovery release.")

    verifier = runpy.run_path(str(ROOT / "native/workbench/media/rescue_iso.py"))
    info = verifier["verify_iso"](path, expected)
    if (info["volumeLabel"] != "INTA_RECOVERY" or set(info["bootEntries"]) != {"bios", "uefi"}
            or ("bytes" in pin and info["bytes"] != pin["bytes"])):
        raise ValueError("Unexpected Recovery volume, size or firmware catalog.")
    return dict(info, edition="recovery-only", tag=pin["tag"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("iso", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(verify_recovery(args.iso)))
    except (ValueError, OSError) as error:
        print(json.dumps({"error": str(error)}), file=sys.stderr)
        sys.exit(1)
