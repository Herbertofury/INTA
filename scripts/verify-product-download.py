#!/usr/bin/env python3
"""Match a public Desktop or Android download against a trusted checkout, offline.

Usage:
  python3 scripts/verify-product-download.py --list
  python3 scripts/verify-product-download.py /path/to/INTA-Desktop-x64.msi

Keep the original filename. On Windows use py -3 instead of python3.
No download, extraction, installation or signature verification takes place.
Never rely on a checksum beside an untrusted file. --list shows the published
previews only, not CI builds. Use mobile/android/verify-release.py for APK
signature checks and docs/rescue-media.md for Recovery media.

Exit 0: exact file match or list. Exit 1: wrong size or SHA-256; do not use.
Exit 2: check refused. One JSON object on stdout except for this help.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

ROOT = Path(__file__).resolve().parents[1]
DOWNLOADS = "https://github.com/Herbertofury/INTA/releases/download"


def approved_downloads():
    """Bind the reviewed file sizes and hashes to the exact Hub download cards."""
    catalog = json.loads((ROOT / "data/product-releases.json").read_text(encoding="utf-8"))
    android = json.loads((ROOT / "mobile/android/upgrade-baseline.json").read_text(encoding="utf-8"))
    # Refresh from each tag's SHA256SUMS and independently compare the uploaded
    # assets before moving these pins. Android already owns its upgrade hash.
    pins = {
        "desktop": ("desktop-0.2-preview.1", {
            "INTA-Desktop-x64.msi": (56_254_464, "efaa94f7a02eac3186f2ee8f3e15a73ecaa5377c7e485d523020af4130533ff8"),
            "INTA-Desktop-portable-x64.zip": (56_506_825, "dcc8d2186eeb82570c4abeab8327ee1879a034ab15681128bfcc3fe2e1a34fd3"),
        }),
        "mobile": ("mobile-0.2-preview.3", {
            "INTA-Mobile-Android.apk": (115_265, android["apkSha256"]),
        }),
    }
    if (catalog["schemaVersion"] != 1 or android["tag"] != pins["mobile"][0]
            or android["package"] != "com.inta.mobile" or android["tag"] != "mobile-" + android["versionName"]):
        raise ValueError("Release baseline changed")
    result = {}
    for product, (tag, assets) in pins.items():
        card, = [p for p in catalog["products"] if p["id"] == product]
        files = [item["file"] for item in card["downloads"]]
        if card["tag"] != tag or card["channel"] != "preview" or sorted(files) != sorted(assets):
            raise ValueError("Download card changed")
        for name, (size, digest) in assets.items():
            if not re.fullmatch("[0-9a-f]{64}", digest):
                raise ValueError("Missing release hash")
            result[name] = dict(product=product, tag=tag, file=name, bytes=size,
                                sha256=digest, url=f"{DOWNLOADS}/{tag}/{name}")
    return result


def check(path, pin):
    before = path.lstat()
    if not stat.S_ISREG(before.st_mode) or getattr(before, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        return "not-regular-file"
    if before.st_size != pin["bytes"]:
        return "size-mismatch"
    digest = hashlib.sha256()
    # Avoid following a replacement link or blocking on a switched FIFO on POSIX.
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    with os.fdopen(os.open(path, flags), "rb") as stream:
        if not os.path.samestat(before, os.fstat(stream.fileno())):
            return "file-changed"
        remaining = before.st_size
        while remaining:
            block = stream.read(min(remaining, 1024 * 1024))
            if not block:
                return "file-changed"
            digest.update(block)
            remaining -= len(block)
        after = path.lstat()
        if (stream.read(1) or not os.path.samestat(before, after)
                or before.st_size != after.st_size or before.st_mtime_ns != after.st_mtime_ns):
            return "file-changed"
    return None if digest.hexdigest() == pin["sha256"] else "sha256-mismatch"


def main(args):
    if args in (["-h"], ["--help"]):
        print(__doc__)
        return 0
    if len(args) != 1 or (args[0].startswith("-") and args[0] != "--list"):
        print(json.dumps(dict(status="refused", reason="invalid-arguments", help="--help")))
        return 2
    try:
        approved = approved_downloads()
    except (OSError, ValueError, KeyError, TypeError):
        print(json.dumps(dict(status="refused", reason="release-pins-inconsistent")))
        return 2
    if args == ["--list"]:
        print(json.dumps(dict(status="listed", downloads=list(approved.values()))))
        return 0
    path = Path(args[0])
    if path.name not in approved:
        recovery = path.suffix.lower() in {".iso", ".pyz"}
        print(json.dumps(dict(status="refused", reason="unsupported-download",
                              help="docs/rescue-media.md" if recovery else "--list")))
        return 2
    pin = approved[path.name]
    try:
        reason = check(path, pin)
    except OSError:
        reason = "unreadable-file"
    if reason in ("size-mismatch", "sha256-mismatch"):
        print(json.dumps(dict(status="mismatch", reason=reason, expected=pin,
                              action="Do not use this file. Download the exact linked release again.")))
        return 1
    if reason:
        print(json.dumps(dict(status="refused", reason=reason)))
        return 2
    print(json.dumps(dict(status="match", scope="file-bytes-only", **pin)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
