#!/usr/bin/env python3
"""Reject any public customer wallpaper without an exact reviewed identity."""
from hashlib import sha256
from pathlib import Path
import sys

# AOSP framework default wallpaper, exact upstream image and complete notice.
# https://github.com/aosp-mirror/platform_frameworks_base/tree/1cdfff555f4a21f71ccc978290e2e212e2f8b168/core/res
APPROVED = {
    "android-aosp.png": (759105, "4e18bbf114e4af69fccfae67d16ab18b740356108d403f3cd2a198a9d9cec066"),
    "android-aosp.NOTICE.txt": (10695, "38751245389e1e23f73e6f5384b5cbe7fa972cc4410c5adc9c04b082a0b9561a"),
    "android-aosp.provenance.json": (1055, "9bf75d28d10bf6d1e609324e94fd25df706e1c304ec728b93b48f8dfbecb919d"),
}


def verify_public_wallpapers(directory: Path) -> None:
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError("Expected a real qualified wallpaper directory")
    entries = {p.name: p for p in directory.iterdir()}
    if entries.keys() != APPROVED.keys():
        raise ValueError("Public wallpaper files differ from the exact approved set")
    for name, (size, digest) in APPROVED.items():
        path = entries[name]
        if path.is_symlink() or not path.is_file() or path.stat().st_size != size:
            raise ValueError(f"Unexpected wallpaper file identity: {name}")
        if sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Unexpected wallpaper content: {name}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: check-customer-wallpapers.py <emitted wallpaper directory>")
    try:
        verify_public_wallpapers(Path(sys.argv[1]))
    except (OSError, ValueError) as error:
        raise SystemExit(str(error)) from error
    print("Verified exact approved wallpaper and license/attribution set.")
