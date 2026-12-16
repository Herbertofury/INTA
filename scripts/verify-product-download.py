#!/usr/bin/env python3
"""Match a published app or Recovery-only ISO against a trusted checkout, offline.

Usage:
  python3 scripts/verify-product-download.py --list
  python3 scripts/verify-product-download.py /path/to/INTA-Desktop-x64.msi
  python3 scripts/verify-product-download.py --creator rescue-recovery-20261128.2 INTA-Media-Creator.pyz
  python3 scripts/verify-product-download.py --creator rescue-media-20261207 INTA-Media-Creator.pyz
  python3 scripts/verify-product-download.py --recovery rescue-recovery-20261128.2 inta-rescue-recovery-amd64.iso

Use the first --creator example for the Recovery bundle's companion, the
second for the updated utility. No automatic fallback or program launch.
--creator verifies the portable file only. --recovery checks only the
published Recovery-only file's byte count and SHA-256. It cannot verify
bootability, filesystem structure, signatures or hardware compatibility.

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
# Checked against the tagged asset metadata, SHA256SUMS and image-qualification.json.
RECOVERY_ISO = "inta-rescue-recovery-amd64.iso"
RECOVERY_BYTES = 635_254_784
RECOVERY_SHA256 = "c6cdce492702fa57c96d40f8a5e519c4c1f5458dfc669c607460ea0382e2b2bb"
# The Hub companion and the updated utility have the same filename, not the same bytes.
CREATOR_PINS = {
    RECOVERY_TAG: (22_879, "58b5285a04c0050a3dd53e42405014afa1891f1d4d381275e9f420174f2d6a72"),
    UPDATED_TAG: (986_909, "6349cb0cd08619d0b0183639dd6a3652e18775b638a4ed935ebff72f2cbfabaf"),
}


def read_release_json(relative):
    """Refuse metadata with ambiguous fields or invalid JSON constants."""
    def unique_fields(pairs):
        obj = dict(pairs)
        if len(obj) != len(pairs):
            raise ValueError("Duplicate release field")
        return obj

    def invalid_constant(value):
        raise ValueError(f"Invalid JSON constant: {value}")

    return json.loads((ROOT / relative).read_text(encoding="utf-8"),
                      object_pairs_hook=unique_fields, parse_constant=invalid_constant)


def release_catalog():
    catalog = read_release_json("data/product-releases.json")
    if type(catalog["schemaVersion"]) is not int or catalog["schemaVersion"] != 1:
        raise ValueError("Unsupported product release schema")
    return catalog


def recovery_references():
    """Catalog and guide references can veto a pin, never supply its hash."""
    catalog = release_catalog()
    recovery, = [p for p in catalog["products"] if p["id"] == "rescue"]
    guide = (ROOT / "docs/rescue.md").read_text(encoding="utf-8")
    # The standalone utility is linked only from the guide, not a separate Hub card.
    card, instructions = guide.split("<!-- INTA:PRODUCT-RELEASES:END -->")
    tags = re.compile(re.escape(RELEASES) + r"/tag/(rescue-(?:media|recovery)-[^)\s]+)\)")
    if (recovery["tag"] != RECOVERY_TAG or recovery["channel"] != "stable"
            or set(tags.findall(card)) != {RECOVERY_TAG}):
        raise ValueError("Recovery release references changed")
    return recovery, card, set(tags.findall(instructions))


def approved_creator(tag):
    recovery, card, instructions = recovery_references()
    _, card = card.split("<!-- INTA:PRODUCT-RELEASES:START -->")
    links = [url for url in re.findall(r"\]\(([^()\s]+)\)", card)
             if re.split(r"[?#]", url, maxsplit=1)[0].rsplit("/", 1)[-1] == CREATOR]
    if ([asset["file"] for asset in recovery["downloads"]].count(CREATOR) != 1
            or links != [f"{DOWNLOADS}/{RECOVERY_TAG}/{CREATOR}"]
            or instructions != {UPDATED_TAG}):
        raise ValueError("Media Creator release references changed")
    size, digest = CREATOR_PINS[tag]
    return {CREATOR: dict(product="rescue", tag=tag, file=CREATOR, bytes=size,
                          sha256=digest, url=f"{DOWNLOADS}/{tag}/{CREATOR}")}


def approved_recovery():
    recovery, card, _ = recovery_references()
    url = f"{DOWNLOADS}/{RECOVERY_TAG}/{RECOVERY_ISO}"
    links = re.findall(r"\]\(([^()\s]*" + re.escape(RECOVERY_ISO) + r")\)", card)
    if (recovery["version"] != "2026-11-28.2" or links != [url]
            or [asset["file"] for asset in recovery["downloads"]].count(RECOVERY_ISO) != 1):
        raise ValueError("Recovery ISO references changed")
    return {RECOVERY_ISO: dict(product="rescue", tag=RECOVERY_TAG, file=RECOVERY_ISO,
                               bytes=RECOVERY_BYTES, sha256=RECOVERY_SHA256, url=url)}


def approved_downloads():
    """Bind the reviewed file sizes and hashes to the exact Hub download cards."""
    catalog = release_catalog()
    android = read_release_json("mobile/android/upgrade-baseline.json")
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
    if (android["tag"] != pins["mobile"][0]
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
    tagged_file = len(args) == 3 and not args[2].startswith("-")
    creator = tagged_file and args[0] == "--creator" and args[1] in CREATOR_PINS
    recovery = tagged_file and args[0] == "--recovery" and args[1] == RECOVERY_TAG
    if not (creator or recovery) and (len(args) != 1 or (args[0].startswith("-") and args[0] != "--list")):
        print(json.dumps(dict(status="refused", reason="invalid-arguments", help="--help")))
        return 2
    try:
        if recovery:
            approved = approved_recovery()
        elif creator:
            approved = approved_creator(args[1])
        else:
            approved = approved_downloads()
    except (OSError, ValueError, KeyError, TypeError):
        print(json.dumps(dict(status="refused", reason="release-pins-inconsistent")))
        return 2
    if args == ["--list"]:
        print(json.dumps(dict(status="listed", downloads=list(approved.values()))))
        return 0
    path = Path(args[-1])
    if path.name not in approved:
        rescue_file = path.suffix.lower() in {".iso", ".pyz"}
        help_path = "docs/rescue-media.md" if rescue_file else "--list"
        print(json.dumps(dict(status="refused", reason="unsupported-download",
                              help="--help" if tagged_file else help_path)))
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
