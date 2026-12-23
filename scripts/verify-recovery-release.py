#!/usr/bin/env python3
"""Check the published, recovery-only INTA ISO beside SHA256SUMS, offline.

Run from a trusted checkout. Reads the release pin from Media Creator, not the
download directory. This checks bytes and catalog entries, not a live boot.
"""
import argparse
import json
from pathlib import Path
import re
import runpy
import sys


ROOT = Path(__file__).resolve().parents[1]
ISO = "inta-rescue-recovery-amd64.iso"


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


def verify_recovery(path):
    if path.name != ISO:
        raise ValueError(f"Choose the original {ISO}, not a full Rescue or Windows PE ISO.")
    sums = path.with_name("SHA256SUMS")
    if any(item.is_symlink() or not item.is_file() for item in (path, sums)):
        raise ValueError("Choose a regular Recovery ISO alongside its regular SHA256SUMS file.")

    creator = runpy.run_path(str(ROOT / "media/inta-media.py"))
    pin = recovery_pin(creator)
    with sums.open("rb") as stream:
        data = stream.read(65_537)
    if len(data) > 65_536:
        raise ValueError("Checksum manifest exceeds 64 KiB.")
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
