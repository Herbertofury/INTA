"""Generate image fixups for pointers into statically translated Dogz modules."""

from pathlib import Path
from struct import unpack_from
import sys

sys.path.insert(0, str(Path(sys.argv[1]) / "tools" / "ne"))
from gen_image import chain_offsets, renumber_all
from ne_parse import parse_ne


def translated_imports(modules):
    by_name = {module.module_name.upper(): module for module in modules}
    ordinals = {
        name: {entry.ordinal: entry for entry in module.entries if module.seg(entry.segment)}
        for name, module in by_name.items()
    }
    named = {
        name: {entry.name: entry for entry in entries.values() if entry.name}
        for name, entries in ordinals.items()
    }
    for module in modules:
        for segment in module.segments:
            for relocation in segment.relocations:
                kind = relocation.flags & 3
                if kind not in (1, 2) or not 1 <= relocation.module_idx <= len(module.module_names):
                    continue
                if relocation.src_type not in (2, 3, 5):
                    continue
                dependency = module.module_names[relocation.module_idx - 1].upper()
                if dependency not in by_name:
                    continue
                entry = (ordinals[dependency].get(relocation.ordinal) if kind == 1 else
                         named[dependency].get(relocation.name))
                if not entry:
                    raise ValueError(f"Unresolved lifted import {dependency} {relocation}")
                for offset in chain_offsets(segment, relocation):
                    target_offset = entry.offset
                    if relocation.additive and relocation.src_type in (3, 5):
                        target_offset = (target_offset + unpack_from("<H", segment.data, offset)[0]) & 0xFFFF
                    yield (segment.index, offset, entry.segment, target_offset, relocation.src_type)


module_files = ("DOGZDLL.DLL", "THINK.DLL", "NEURON.DLL", "DOGZ.WAD")
modules = renumber_all([parse_ne(str(Path("game") / file)) for file in module_files])
rows = sorted(set(translated_imports(modules)))
with Path("work/wasm/dogz-import-fixups.h").open("w", encoding="utf-8", newline="\n") as output:
    output.write("/* Generated from local original NE import records. */\n")
    output.write("static const struct { uint16_t source, offset, target, entry, type; } dogz_imports[] = {\n")
    for row in rows:
        output.write("    {" + ", ".join(f"0x{value:04X}" for value in row) + "},\n")
    output.write("};\n")
print(f"Prepared {len(rows)} translated-module import fixups")
