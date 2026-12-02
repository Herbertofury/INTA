"""Build an interpreter-free Wasm probe from exported original Petz routines."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import pefile

from qualified_petz5 import SHA256 as PETZ_5_SHA256


ROUTINES = (
    ("?AddState@Allele@@QAEXH@Z", "original_add_allele_state"),
    ("?HasState@Allele@@QBE_NH@Z", "original_has_allele_state"),
    ("?GetAdjustedWeight@Allele@@QBEHH@Z", "original_adjust_allele_weight"),
)
SOURCES = {
    "6ed4edf4ffca2c73a7969a20268ca790afe2094e94429cf612b22f17d4291c0f":
        ("petz3", ((0x4594B0, 0x20), (0x4594D0, 0x23), (0x459830, 0x34))),
    "6f11d4ffd630694096fe95b31d988a1c7a0c1a0c1a921e78577278a4408d3b79":
        ("petz4-retail", ((0x539CD0, 0x20), (0x539CF0, 0x23), (0x53A040, 0x32))),
    "6f492e37b4fb76aff970b80e2fd7ac1e2de01caedd5551ddc505e80ff714bdae":
        ("petz4-4.2", ((0x4BA220, 0x20), (0x4BA240, 0x23), (0x4BA590, 0x32))),
    PETZ_5_SHA256:
        ("petz5", ((0x4BDC40, 0x20), (0x4BDC60, 0x23), (0x4BDFB0, 0x32))),
}
EXPORTS = ("petz_add_allele_state", "petz_has_allele_state", "petz_adjust_allele_weight")


def lift_original(contents, pcrecomp, bounds):
    sys.path.insert(0, str(pcrecomp))
    from tools.lift import lift32_cpu

    pe = pefile.PE(data=contents)
    base = pe.OPTIONAL_HEADER.ImageBase
    entries = {symbol.name.decode("ascii"): base + symbol.address
               for symbol in pe.DIRECTORY_ENTRY_EXPORT.symbols if symbol.name}

    def read_va(address, count):
        return pe.get_data(address - base, count)

    lift32_cpu.IMAGE_BASE = base
    lifter = lift32_cpu.Lifter(pe, pe.OPTIONAL_HEADER.SizeOfImage, read_va)
    units = ['#include "cpu.h"']
    translated = []
    for (name, native_name), (address, length) in zip(ROUTINES, bounds, strict=True):
        if entries.get(name) != address:
            raise SystemExit(f"Original export address does not match: {name}.")
        section = pe.get_section_by_rva(address - base)
        if not section or not section.Characteristics & 0x20000000:
            raise SystemExit(f"Original export is outside executable memory: {name}.")
        code = read_va(address, length)
        if len(code) != length:
            raise SystemExit(f"Original export is truncated: {name}.")
        translation = lifter.lift_function(code, address)
        if any(marker in translation for marker in ("RECOMP_TODO(", "dispatch(", "dispatch_jmp(")):
            raise SystemExit(f"Translation has an unsupported instruction or open call: {name}.")
        lift_name = f"L_{address:08X}"
        units.append(f"#define {lift_name} {native_name}\n{translation}")
        translated.append({
            "symbol": name, "address": f"0x{address:08x}", "size": length,
            "sha256": hashlib.sha256(code).hexdigest(),
        })
    return "\n\n".join(units) + "\n", translated


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--executable", required=True, type=Path)
    parser.add_argument("--pcrecomp", required=True, type=Path)
    parser.add_argument("--emsdk", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()

    contents = args.executable.read_bytes()
    source_hash = hashlib.sha256(contents).hexdigest()
    if source_hash not in SOURCES:
        raise SystemExit("Expected an inspected retail Petz 3, 4, or 5 executable.")
    edition, bounds = SOURCES[source_hash]
    source, translated = lift_original(contents, args.pcrecomp.resolve(), bounds)
    args.out.mkdir(parents=True, exist_ok=True)
    generated = args.out / f"{edition}-allele.generated.c"
    generated.write_text(source, encoding="utf-8")
    upstream = args.emsdk / "upstream"
    clang = upstream / "bin" / ("clang.exe" if sys.platform == "win32" else "clang")
    sysroot = upstream / "emscripten" / "cache" / "sysroot"
    harness = Path(__file__).resolve().with_name("allele-probe.c")
    with tempfile.NamedTemporaryFile(dir=args.out, prefix="petz-allele-", suffix=".partial",
                                     delete=False) as output:
        candidate = Path(output.name)
    try:
        subprocess.run([
            str(clang), "--target=wasm32-unknown-emscripten", f"--sysroot={sysroot}",
            "-std=c11", "-O2", "-flto", "-fno-strict-aliasing", "-nostdlib",
            f"-I{args.pcrecomp / 'runtime' / 'recomp32_cpu'}", "-Wl,--no-entry",
            "-Wl,--fatal-warnings", *(f"-Wl,--export={name}" for name in EXPORTS),
            str(harness), str(generated), "-o", str(candidate),
        ], check=True)
        compiled = candidate.read_bytes()
        if not compiled.startswith(b"\0asm"):
            raise SystemExit("The compiler did not emit a WebAssembly binary.")
        wasm_hash = hashlib.sha256(compiled).hexdigest()
        wasm = args.out / f"petz-allele-{wasm_hash}.wasm"
        candidate.replace(wasm)
    finally:
        candidate.unlink(missing_ok=True)
    (args.out / f"{edition}-allele.json").write_text(json.dumps({
        "edition": edition,
        "executable_sha256": source_hash,
        "routines": translated,
        "wasm": wasm.name,
    }, indent=2) + "\n", encoding="utf-8")
    print(f"{edition}: {wasm}  SHA-256 {wasm_hash}")


if __name__ == "__main__":
    main()
