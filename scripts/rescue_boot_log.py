"""Validate the ordered smoke markers in a bounded INTA guest serial log."""
from io import BytesIO
import re
import sys
from pathlib import Path

MAX_BYTES = 16 * 1024 * 1024


def passed(serial):
    # A failure anywhere in the console stream overrides a later or earlier pass.
    if len(serial) > MAX_BYTES or re.search(rb"INTA_SMOKE_FAIL\b", serial):
        return False
    markers = []
    for line in BytesIO(serial):
        if b"INTA_SMOKE_" not in line:
            continue
        # Count prefixed attempts too, but accept only complete guest lines.
        if line.startswith(b"INTA_SMOKE_") or re.search(rb"INTA_SMOKE_(?:START|PASS)\b", line):
            if len(markers) == 2 or not line.endswith(b"\n"):
                return False
            markers.append(line[:-1].removesuffix(b"\r"))
    return markers == [b"INTA_SMOKE_START", b"INTA_SMOKE_PASS"]


if __name__ == "__main__":
    with Path(sys.argv[1]).open("rb") as stream:
        serial = stream.read(MAX_BYTES + 1)
    if not passed(serial):
        sys.exit("Expected one completed INTA smoke test without a failure or another attempt")
