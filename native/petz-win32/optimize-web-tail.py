"""Keep terminal Petz guest transfers stack-neutral in the browser build."""

import argparse
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wasm", required=True, type=Path)
    parser.add_argument("--emsdk", required=True, type=Path)
    args = parser.parse_args()
    wasm = args.wasm.resolve(strict=True)
    optimizer = args.emsdk / "upstream" / "bin" / ("wasm-opt.exe" if sys.platform == "win32" else "wasm-opt")
    with tempfile.NamedTemporaryFile(dir=wasm.parent, suffix=".tail.partial",
                                     delete=False) as destination:
        candidate = Path(destination.name)
    try:
        subprocess.run([str(optimizer), str(wasm), "--enable-tail-call", "--tail-call",
                        "--strip-dwarf", "-g", "-o", str(candidate)], check=True)
        contents = candidate.read_bytes()
        if not contents.startswith(b"\0asm"):
            raise SystemExit("Binaryen did not emit a WebAssembly module.")
        digest = hashlib.sha256(contents).hexdigest()
        candidate.replace(wasm)
    finally:
        candidate.unlink(missing_ok=True)
    print(f"{wasm.name}: {len(contents):,} bytes, SHA-256 {digest}")


if __name__ == "__main__":
    main()
