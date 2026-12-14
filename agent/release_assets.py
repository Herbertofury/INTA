"""Read-only check of the merged Local Agent artifacts before a tagged release."""

import hashlib
from pathlib import Path
import sys


RIDS = ("linux-x64", "osx-arm64", "osx-x64", "win-x64")
HELPER = Path(__file__).with_name("install-agent.ps1")


def verify(dist):
    packages = [f"inta-agent-{rid}.zip" for rid in RIDS]
    required = {"SHA256SUMS.txt", HELPER.name, *packages, *(name + ".sha256" for name in packages)}
    files = list(dist.iterdir())
    if {path.name for path in files} != required or any(
        path.is_symlink() or not path.is_file() or not path.stat().st_size for path in files
    ):
        raise ValueError("Expected four Local Agent ZIPs, their checksum sidecars, Windows installer and SHA256SUMS.txt")
    if (dist / HELPER.name).read_bytes() != HELPER.read_bytes():
        raise ValueError("The Windows installer helper differs from the checked-out source")

    receipts = []
    for name in packages:
        with (dist / name).open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        receipt = f"{digest}  {name}\n"
        if (dist / (name + ".sha256")).read_text(encoding="ascii") != receipt:
            raise ValueError(f"Checksum sidecar does not match {name}")
        receipts.append(receipt)
    if (dist / "SHA256SUMS.txt").read_text(encoding="ascii") != "".join(receipts):
        raise ValueError("The aggregate checksum list does not match the four packages")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: release_assets.py <merged-artifact-directory>")
    try:
        verify(Path(sys.argv[1]))
    except (OSError, ValueError) as error:
        sys.exit(f"Local Agent release check failed: {error}")
    print("Verified all four Local Agent packages, checksums and the Windows installer helper.")
