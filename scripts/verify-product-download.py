#!/usr/bin/env python3
"""Match a public Desktop, Android or Media Creator download against a trusted checkout, offline.

Usage:
  python3 scripts/verify-product-download.py --list
  python3 scripts/verify-product-download.py /path/to/INTA-Desktop-x64.msi
  python3 scripts/verify-product-download.py --creator rescue-recovery-20261128.2 INTA-Media-Creator.pyz
  python3 scripts/verify-product-download.py --creator rescue-media-20261207 INTA-Media-Creator.pyz

Use the first --creator example for the Recovery bundle's companion, the
second for the updated utility. No automatic fallback or program launch.
This verifies the portable file only, not an ISO.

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
RELEASES = "https://github.com/Herbertofury/INTA/releases"
DOWNLOADS = RELEASES + "/download"
CREATOR = "INTA-Media-Creator.pyz"
RECOVERY_TAG = "rescue-recovery-20261128.2"
UPDATED_TAG = "rescue-media-20261207"
# The Hub companion and the updated utility have the same filename, not the same bytes.
CREATOR_PINS = {
    RECOVERY_TAG: (22_879, "58b5285a04c0050a3dd53e42405014afa1891f1d4d381275e9f420174f2d6a72"),
    UPDATED_TAG: (986_909, "6349cb0cd08619d0b0183639dd6a3652e18775b638a4ed935ebff72f2cbfabaf"),
}


def approved_creator(tag):
    """Use only a reviewed tag; catalog and guide references can veto it, never supply a hash."""
    def unique_fields(pairs):
        obj = dict(pairs)
        if len(obj) != len(pairs):
            raise ValueError("Duplicate release field")
        return obj

    catalog = json.loads((ROOT / "data/product-releases.json").read_text(encoding="utf-8"),
                         object_pairs_hook=unique_fields)
    recovery, = [p for p in catalog["products"] if p["id"] == "rescue"]
    guide = (ROOT / "docs/rescue.md").read_text(encoding="utf-8")
    # The standalone utility is linked only from the guide, not a separate Hub card.
    card, instructions = guide.split("<!-- INTA:PRODUCT-RELEASES:END -->")
    tags = re.compile(re.escape(RELEASES) + r"/tag/(rescue-(?:media|recovery)-[^)\s]+)\)")
    if (type(catalog["schemaVersion"]) is not int or catalog["schemaVersion"] != 1
            or recovery["tag"] != RECOVERY_TAG or recovery["channel"] != "stable"
            or [asset["file"] for asset in recovery["downloads"]].count(CREATOR) != 1
            or set(tags.findall(card)) != {RECOVERY_TAG}
            or f"]({DOWNLOADS}/{RECOVERY_TAG}/{CREATOR})" not in card
            or set(tags.findall(instructions)) != {UPDATED_TAG}):
        raise ValueError("Media Creator release references changed")
    size, digest = CREATOR_PINS[tag]
    return {CREATOR: dict(product="rescue", tag=tag, file=CREATOR, bytes=size,
                          sha256=digest, url=f"{DOWNLOADS}/{tag}/{CREATOR}")}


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
    creator = (len(args) == 3 and args[0] == "--creator"
               and args[1] in CREATOR_PINS and not args[2].startswith("-"))
    if not creator and (len(args) != 1 or (args[0].startswith("-") and args[0] != "--list")):
        print(json.dumps(dict(status="refused", reason="invalid-arguments", help="--help")))
        return 2
    try:
        approved = approved_creator(args[1]) if creator else approved_downloads()
    except (OSError, ValueError, KeyError, TypeError):
        print(json.dumps(dict(status="refused", reason="release-pins-inconsistent")))
        return 2
    if args == ["--list"]:
        print(json.dumps(dict(status="listed", downloads=list(approved.values()))))
        return 0
    path = Path(args[-1])
    if path.name not in approved:
        recovery = path.suffix.lower() in {".iso", ".pyz"}
        help_path = "docs/rescue-media.md" if recovery else "--list"
        print(json.dumps(dict(status="refused", reason="unsupported-download",
                              help="--help" if creator else help_path)))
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
