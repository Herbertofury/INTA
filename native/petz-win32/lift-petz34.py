"""Recover the qualified retail Petz 3 and Petz 4 entry points as C."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

import pefile


EDITIONS = {
    'petz3': ('6ed4edf4ffca2c73a7969a20268ca790afe2094e94429cf612b22f17d4291c0f', 0x00574250),
    'petz4': ('6f11d4ffd630694096fe95b31d988a1c7a0c1a0c1a921e78577278a4408d3b79', 0x005852c6),
}


def remove_petz3_table_entry(executable, catalogue, reviewed):
    table, false_entry = 0x004CCF28, 0x004CCF45
    with pefile.PE(str(executable)) as image:
        base = image.OPTIONAL_HEADER.ImageBase
        relocated = {entry.rva for block in image.DIRECTORY_ENTRY_BASERELOC
                     for entry in block.entries if entry.type == 3}
        if any(address - base not in relocated for address in range(table, table + 56, 4)):
            raise SystemExit('Unexpected encoding of the original Petz 3 jump table.')

    data = json.loads(catalogue.read_text(encoding='utf-8'))
    entries = data['functions']
    # The original jump at 0x004CCBF7 indexes these relocated dwords. 0x004CCF45
    # is inside one pointer and cannot be a separate executable entry point.
    data['functions'] = [entry for entry in entries if entry['address'] != false_entry]
    if len(data['functions']) != len(entries) - 1:
        raise SystemExit('Unexpected Petz 3 catalogue entry for the jump table.')
    reviewed.write_text(json.dumps(data), encoding='utf-8')
    return reviewed


def lift(edition, executable, pcrecomp, output, catalogue):
    digest, entry = EDITIONS[edition]
    if hashlib.sha256(executable.read_bytes()).hexdigest() != digest:
        raise SystemExit(f'The executable does not match the inspected {edition} retail image.')
    tools = pcrecomp / 'tools'
    output.mkdir(parents=True, exist_ok=True)
    if catalogue is None:
        catalogue = output / 'functions.json'
        subprocess.run([
            sys.executable, '-B', str(tools / 'disasm' / 'disasm32.py'), str(executable),
            '--tail-jumps', '--output', str(catalogue),
        ], check=True)
    if edition == 'petz3':
        catalogue = remove_petz3_table_entry(executable, catalogue, output / 'functions-reviewed.json')

    for directory in ('lift', 'pe', 'disasm', 'cpp'):
        sys.path.insert(0, str(tools / directory))
    from drive32 import lift_image

    source = output / 'aot-c'
    if source.exists() and (source.resolve() != source or any(
            not item.is_file() or item.is_symlink() or not re.fullmatch(r'recomp_(?:\d{4}\.c|part\.c|funcs\.h)', item.name)
            for item in source.iterdir())):
        raise SystemExit(f'The generated source directory contains unexpected files: {source}')
    stats, entries = lift_image(str(executable), str(catalogue), str(source), seeds=[entry])
    if stats['errors'] or stats['unimplemented'] or entry not in entries:
        raise SystemExit(f'Translation produced errors: {stats}')
    evidence = {
        'executable_sha256': digest, 'entry': f'0x{entry:08x}',
        'dispatch_entries': len(entries), 'translation': stats,
    }
    (output / 'lift-evidence.json').write_text(json.dumps(evidence, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--edition', choices=EDITIONS, required=True)
    parser.add_argument('--executable', type=Path, required=True)
    parser.add_argument('--pcrecomp', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--reuse-catalogue', type=Path)
    args = parser.parse_args()
    lift(args.edition, args.executable.resolve(), args.pcrecomp.resolve(), args.out.resolve(), args.reuse_catalogue)
