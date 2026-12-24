#!/usr/bin/env python3
"""Package a self-contained INTA Local Agent publish directory."""
from pathlib import Path
import hashlib
import stat
import sys
import zipfile

if len(sys.argv) != 3:
    raise SystemExit("usage: package.py <publish-directory> <output.zip>")
source = Path(sys.argv[1]).resolve()
output = Path(sys.argv[2])
if not source.is_dir() or not any(source.iterdir()):
    raise SystemExit("publish directory is empty or missing")

# These are the four workflow archives. Custom ZIP names still accept other layouts.
host = {
    "inta-agent-win-x64.zip": "inta-agent.exe",
    "inta-agent-linux-x64.zip": "inta-agent",
    "inta-agent-osx-arm64.zip": "inta-agent",
    "inta-agent-osx-x64.zip": "inta-agent",
}.get(output.name)
if host:
    # Match the member's actual case even on a case-insensitive build volume.
    entry = next((path for path in source.iterdir() if path.name == host), None)
    info = entry.lstat() if entry else None
    if (info is None or not stat.S_ISREG(info.st_mode) or not info.st_size
            or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise SystemExit(f"{output.name} requires a nonempty regular {host} at the publish root")

# Collect exactly the regular-file inventory before creating or replacing any
# output. Do not follow links (including Windows junctions/reparse entries) or
# silently omit special nodes: a self-contained package must be self-contained.
def publish_files(root):
    files = []
    pending = [root]
    while pending:
        directory = pending.pop()
        for path in directory.iterdir():
            info = path.lstat()
            if (stat.S_ISLNK(info.st_mode)
                    or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
                raise SystemExit("publish directory contains a link or reparse entry")
            if stat.S_ISDIR(info.st_mode):
                pending.append(path)
            elif stat.S_ISREG(info.st_mode):
                files.append(path)
            else:
                raise SystemExit("publish directory contains a non-regular entry")
    return sorted(files)


# Check both the requested entry and resolved destinations before creating files.
# Otherwise the ZIP can include itself and a prior checksum on subsequent builds.
requested = output.parent.resolve() / output.name
output = output.resolve()
sidecar = output.with_suffix(output.suffix + ".sha256")
if any(path == source or source in path.parents for path in (requested, output, sidecar.resolve())):
    raise SystemExit("choose archive and checksum paths outside the publish directory")
files = publish_files(source)
if not files:
    raise SystemExit("publish directory contains no regular files")
output.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for path in files:
        archive.write(path, path.relative_to(source))
digest = hashlib.sha256(output.read_bytes()).hexdigest()
sidecar.write_text(digest + "  " + output.name + chr(10), encoding="ascii")
print(f"Packaged {len(files)} files into {output} (SHA-256 {digest})")
