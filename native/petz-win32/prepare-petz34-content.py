"""Qualify and lift original Petz 3 and retail Catz 4 content."""

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import runpy
import subprocess
import sys

from capstone import CS_ARCH_X86, CS_MODE_32, Cs
import pefile


PETZ3_GROUPS = {'Toyz': ('.toy', 64), 'Clothes': ('.clo', 30), 'Catz': ('.cat', 10),
                'Dogz': ('.dog', 10), 'Area': ('.env', 7)}
CATZ4_GROUPS = {'Toyz': ('.toy', 130), 'Clothes': ('.clo', 168), 'Catz': ('.cat', 11), 'Area': ('.env', 18)}


def qualify_content(executable, petz4):
    root = executable.parent / 'Resource'
    if petz4 and not root.is_dir():
        root = executable.parent
    groups = CATZ4_GROUPS if petz4 else PETZ3_GROUPS
    manifest_name = 'catz4-content.sha256' if petz4 else 'petz3-content.sha256'
    title = 'Catz 4' if petz4 else 'Petz 3'
    manifest = Path(__file__).with_name(manifest_name).read_text(encoding='utf-8').splitlines()
    modules, seen = [], set()
    counts = Counter()
    for line in manifest:
        match = re.fullmatch(r'([0-9a-f]{64})  ([A-Za-z]+)/([^/\\]+)', line)
        if not match:
            raise SystemExit('Invalid stock content checksum entry.')
        digest, group, name = match.groups()
        if (group not in groups or Path(name).suffix.lower() != groups[group][0]
                or name.casefold() in seen):
            raise SystemExit(f'Unexpected original content name: {group}/{name}.')
        seen.add(name.casefold())
        counts[group] += 1
        source = root / group / name
        if source.is_symlink() or source.parent.is_symlink() or hashlib.sha256(source.read_bytes()).hexdigest() != digest:
            raise SystemExit(f'Original {title} content checksum mismatch: {group}/{name}.')
        modules.append((source, digest, f'/Resource/{group}/{name}'))
    if counts != {group: count for group, (_, count) in groups.items()}:
        raise SystemExit(f'The original {title} stock catalogue is incomplete.')
    return modules


def qualify_runtime(executable, petz4):
    if petz4:
        inventory = (
            ('verbassert.dll', '/verbassert.dll', '4b3f243d44486c6952a2aaf335da77d2334e029a8c0d32ae90635e35e35f30ee'),
            ('MSVCIRT.DLL', '/Msvcirt.dll', '647f7534aaaedffa93534e4cb9b24bfcf91524828ff0364d88973be58139e255'),
            ('smapi.dll', '/smapi.dll', '61e6e93809282c0b743ac19e1d05fd7661079390c209ab89faf5662c7d30e1d2'),
        )
    else:
        inventory = (
            ('MSVCIRT.DLL', '/Msvcirt.dll', '9717c95654d34a8e78d712f9c5a3aa82351ec04c6318e7b4aca9e6a4ad701a34'),
        )
    modules = []
    for name, guest, digest in inventory:
        source = executable.with_name(name)
        if source.is_symlink() or hashlib.sha256(source.read_bytes()).hexdigest() != digest:
            raise SystemExit(f'Original {executable.stem} library checksum mismatch: {name}.')
        modules.append((source, digest, guest))
    return modules


def stage_content(executable, stage, tools, main_addresses, petz4):
    sys.path.insert(0, str(tools / 'pe'))
    from rebase import rebase

    address = 0x00a00000
    stock = qualify_content(executable, petz4)
    runtime = qualify_runtime(executable, petz4)
    # Preserve the tested guest addresses of the stock modules and startup libraries.
    originals = [*runtime[:2], *stock, runtime[2]] if petz4 else stock + runtime
    game_imports, runtime_imports = {}, {}
    module_specs = []
    game_library = executable.name.lower()
    with pefile.PE(str(executable)) as game:
        symbols = {symbol.name: symbol.address for symbol in game.DIRECTORY_ENTRY_EXPORT.symbols}
        ordinals = {symbol.ordinal: symbol.address for symbol in game.DIRECTORY_ENTRY_EXPORT.symbols}
        for original, digest, guest in originals:
            group = original.parent.name
            runtime_library = not guest.startswith('/Resource/')
            # Reuse the first toy's qualified prototype directory and its already lifted artifacts.
            prepared = stage / 'stock-content' / group / original.stem
            if group == 'Toyz':
                prepared = stage / 'stock-toys' / original.stem
            if original.name == 'Auto-Rolling Ball.toy':
                prepared = stage / 'auto-rolling-ball'
            if runtime_library:
                prepared = stage / original.stem.lower()
            prepared.mkdir(parents=True, exist_ok=True)
            binary = prepared / Path(guest).name
            raw, span, _ = rebase(original, address)
            if not binary.is_file() or binary.read_bytes() != raw:
                binary.write_bytes(raw)
            with pefile.PE(data=raw) as image:
                if image.OPTIONAL_HEADER.DATA_DIRECTORY[9].Size:
                    raise SystemExit(f'{original.name} requires static TLS.')
                exports = [symbol for symbol in image.DIRECTORY_ENTRY_EXPORT.symbols if symbol.name]
                if any(symbol.forwarder for symbol in exports):
                    raise SystemExit(f'{original.name} uses forwarded exports.')
                for library in image.DIRECTORY_ENTRY_IMPORT:
                    library_name = library.dll.decode('ascii').lower()
                    if library_name not in ('*invalid*', game_library):
                        continue
                    for item in library.imports:
                        identifier = item.name if item.name is not None else item.ordinal
                        offset = symbols.get(item.name) if item.name is not None else ordinals.get(item.ordinal)
                        if offset is None:
                            raise SystemExit(f'{original.name} imports unknown game symbol {identifier!r}.')
                        target = game.OPTIONAL_HEADER.ImageBase + offset
                        if game.get_section_by_rva(offset).IMAGE_SCN_MEM_EXECUTE and target not in main_addresses:
                            raise SystemExit(f'{original.name} imports untranslated game symbol {identifier!r}.')
                        if item.name is not None:
                            game_imports[item.name.decode('ascii')] = target
                        else:
                            game_imports[f'{library_name}#{item.ordinal}'] = target
                            # Petz 4 replaces its on-disk placeholder with its own name in the private filesystem.
                            game_imports[f'{game_library}#{item.ordinal}'] = target
                if runtime_library:
                    exported = {entry.name: entry for entry in exports}
                    exported_ordinals = {entry.ordinal: entry for entry in exports}
                    for library in game.DIRECTORY_ENTRY_IMPORT:
                        if library.dll.lower() != original.name.lower().encode('ascii'):
                            continue
                        for item in library.imports:
                            entry = exported.get(item.name) if item.name is not None else exported_ordinals.get(item.ordinal)
                            if entry is None:
                                identifier = item.name if item.name is not None else item.ordinal
                                raise SystemExit(f'Missing original runtime import {identifier!r} in {original.name}.')
                            runtime_imports[item.address] = address + entry.address
                module_specs.append({
                    'path': guest, 'file': binary.relative_to(stage).as_posix(),
                    'input_path': original.relative_to(executable.parent).as_posix(),
                    'base': address, 'span': span, 'source_sha256': digest,
                    'rebased_sha256': hashlib.sha256(raw).hexdigest(),
                    'exports': [{ 'name': entry.name.decode('ascii'), 'address': address + entry.address,
                                  'ordinal': entry.ordinal } for entry in exports],
                })
            address = (address + span + 65535) & ~65535
    expected_imports = 76 if petz4 else 56
    if len(runtime_imports) != expected_imports:
        raise SystemExit(f'Expected all {expected_imports} exact {executable.stem} startup-library imports.')
    if address > (0x0b000000 if petz4 else 0x05000000):
        raise SystemExit('The original content images exceed their reserved guest range.')
    return module_specs, game_imports, runtime_imports


def write_registry(stage, modules, game_imports, runtime_imports):
    definitions, records = [], []
    for index, module in enumerate(modules):
        definitions.append(f'static const struct content_export toy_exports_{index}[] = {{\n'
            + ''.join(f'    {{{json.dumps(item["name"])}, {item["address"]}u, {item["ordinal"]}u}},\n'
                      for item in module['exports']) + '    {0}\n};\n')
        path = module['path']
        records.append(f'    {{{json.dumps(Path(path).name)}, {json.dumps(path)}, toy_exports_{index}, '
                       f'{module["base"]}u, {module["span"]}u, 0}},\n')
    registry = stage / 'petz2-content-registry.inc'
    registry.write_text(
        ''.join(definitions) + 'static const struct game_import game_imports[] = {\n'
        + ''.join(f'    {{{json.dumps(name)}, {address}u}},\n' for name, address in sorted(game_imports.items()))
        + '    {0}\n};\nstatic const struct runtime_import runtime_imports[] = {\n'
        + ''.join(f'    {{{slot}u, {address}u}},\n' for slot, address in sorted(runtime_imports.items()))
        + '    {0}\n};\n'
        + 'static struct content_module content_modules[] = {\n' + ''.join(records) + '    {0}\n};\n',
        encoding='utf-8',
    )


def clothes_closet_callbacks(binary, digest):
    if binary.name.casefold() != 'clothes closet.env':
        return []
    if digest != '7be605ea3f50983c7854872ab6913f7442dad0150ec7546ca03d3357233d7d22':
        raise SystemExit('The rebased Petz 3 Clothes Closet does not match the qualified callback image.')
    callbacks = (
        (0x1bc6, 0x34f4, 0x3120, b'?InitFillOnce@Host@@UAEXXZ'),
        (0x1bd8, 0x34e8, 0x312c, b'?LoadToyz@Host@@UAEXXZ'),
        (0x1d22, 0x3820, 0x3224, b'?ClipToPlaypen@AlpoSprite@@UAEXXZ'),
        (0x1d34, 0x3814, 0x3230, b'?AddInHostExtraCode@AlpoSprite@@UAEXAAVHost@@@Z'),
    )
    with pefile.PE(str(binary)) as image:
        base = image.OPTIONAL_HEADER.ImageBase
        relocated = {entry.rva for block in image.DIRECTORY_ENTRY_BASERELOC
                     for entry in block.entries if entry.type == 3}
        imports = {entry.address: (library.dll.lower(), entry.name) for library in image.DIRECTORY_ENTRY_IMPORT
                   for entry in library.imports}
        for code, vtable, slot, symbol in callbacks:
            section = image.get_section_by_rva(code)
            instruction = b'\xff\x25' + (base + slot).to_bytes(4, 'little')
            if (section is None or not section.IMAGE_SCN_MEM_EXECUTE or code + 2 not in relocated
                    or vtable not in relocated or image.get_data(code, 6) != instruction
                    or image.get_dword_at_rva(vtable) != base + code or imports.get(base + slot) != (b'*invalid*', symbol)):
                raise SystemExit(f'The original Clothes Closet callback at RVA {code:#x} differs from the qualified thunk.')

        # The stock linker emitted a contiguous table and a few isolated imports/tail calls.
        # Decode from their real boundaries, including the two enclosing destructor bodies.
        ranges = ((0x1870, 0x1876), (0x1a00, 0x1a0c), (0x1a40, 0x202e), (0x2030, 0x2039), (0x207b, 0x2098))
        decoder = Cs(CS_ARCH_X86, CS_MODE_32)
        aligned = {
            address - base
            for start, end in ranges
            for address, size, mnemonic, _ in decoder.disasm_lite(image.get_data(start, end - start), base + start)
            if size == 6 and mnemonic == 'jmp'
        }
        entries = []
        for operand in sorted(relocated):
            code = operand - 2
            section = image.get_section_by_rva(code)
            if section is None or not section.IMAGE_SCN_MEM_EXECUTE:
                continue
            instruction = image.get_data(code, 6)
            if not instruction.startswith(b'\xff\x25') or int.from_bytes(instruction[2:], 'little') not in imports:
                continue
            if code not in aligned:
                raise SystemExit(f'Unexpected original Clothes Closet import jump at RVA {code:#x}.')
            entries.append(base + code)
        if len(entries) != 258:
            raise SystemExit('Expected all 258 original Clothes Closet import jumps.')
    return entries


def catz4_scene_callbacks(binary, digest):
    tables = {
        'adoption center.env': ('8a5ac2cf207294c8128ac7e6292500402e75bf2e6dd8ac408ff1d5d433d68a38', 0x251c, 0x2c0c),
        'gypsy circustrn.env': ('faf07781bd9bb41e948dad9d26f85a53793e2a501d6a0b2af8194e3b1433fcc5', 0x16a6, 0x18f2),
        'kitchen.env': ('26d03dd0b87593544d5de0c14c32b21e364685525621d2538f4b60c6de402535', 0x367c, 0x3e3e),
        'snow scenetrn.env': ('094b484d4030b637700ad47e0a72606a976e4b929539a5b066b1a5d100508c00', 0x16a6, 0x18f2),
    }
    table = tables.get(binary.name.casefold())
    if table is None:
        return []
    expected, start, end = table
    if digest != expected:
        raise SystemExit(f'The rebased original Catz 4 scene differs from its qualified callback image: {binary.name}.')
    with pefile.PE(str(binary)) as image:
        base = image.OPTIONAL_HEADER.ImageBase
        relocations = {item.rva for block in image.DIRECTORY_ENTRY_BASERELOC for item in block.entries if item.type == 3}
        imports = {item.address for library in image.DIRECTORY_ENTRY_IMPORT for item in library.imports}
        entries = []
        for position in range(start, end, 6):
            instruction = image.get_data(position, 6)
            if (not instruction.startswith(b'\xff\x25') or position + 2 not in relocations
                    or int.from_bytes(instruction[2:], 'little') not in imports):
                raise SystemExit(f'Unexpected original import jump at RVA {position:#x} in {binary.name}.')
            entries.append(base + position)
        return entries


def qualified_callbacks(binary, digest, petz4):
    return catz4_scene_callbacks(binary, digest) if petz4 else clothes_closet_callbacks(binary, digest)


def lift_module(binary, tools, petz4):
    for directory in ('lift', 'pe', 'disasm', 'cpp'):
        sys.path.insert(0, str(tools / directory))
    import drive32

    lift_code = runpy.run_path(str(Path(__file__).with_name('lift-petz2.py')))['lift_code']
    digest = hashlib.sha256(binary.read_bytes()).hexdigest()
    extra_entries = qualified_callbacks(binary, digest, petz4)
    with pefile.PE(str(binary)) as image:
        base = image.OPTIONAL_HEADER.ImageBase
        seeds = {base + symbol.address for symbol in image.DIRECTORY_ENTRY_EXPORT.symbols
                 if image.get_section_by_rva(symbol.address).IMAGE_SCN_MEM_EXECUTE}
        if image.OPTIONAL_HEADER.AddressOfEntryPoint:
            seeds.add(base + image.OPTIONAL_HEADER.AddressOfEntryPoint)
    seeds.update(extra_entries)
    directory = binary.parent
    units, addresses, stats = lift_code(binary, tools, drive32, directory / 'aot-c', directory / 'functions.json', seeds)
    (directory / 'translation.json').write_text(json.dumps({
        'rebased_sha256': digest, 'extra_entries': extra_entries,
        'units': [file.name for file in units], 'addresses': sorted(addresses), 'stats': stats,
    }), encoding='utf-8')


def compile_stock_content(executable, stage, tools, flags, temporary, main_addresses, jobs, petz4):
    modules, game_imports, runtime_imports = stage_content(executable, stage, tools, main_addresses, petz4)

    def compile_one(module):
        binary = stage / module['file']
        directory = binary.parent
        evidence = directory / 'translation.json'
        translation = json.loads(evidence.read_text(encoding='utf-8')) if evidence.is_file() else {}
        extra_entries = qualified_callbacks(binary, module['rebased_sha256'], petz4)
        if (translation.get('rebased_sha256') != module['rebased_sha256']
                or translation.get('extra_entries', []) != extra_entries):
            command = [sys.executable, '-B', __file__, str(binary), str(tools)]
            if petz4:
                command.append('--petz4')
            subprocess.run(command, check=True, env=temporary)
            translation = json.loads(evidence.read_text(encoding='utf-8'))
        objects = directory / 'wasm-objects'
        if directory.name != 'verbassert':
            objects.mkdir(exist_ok=True)
        compiled = []
        for name in translation['units']:
            source = directory / 'aot-c' / name
            target = directory / 'verbassert.o' if directory.name == 'verbassert' else objects / (source.stem + '.o')
            if not target.is_file() or target.stat().st_mtime_ns < source.stat().st_mtime_ns:
                subprocess.run([*flags, '-c', str(source), '-o', str(target)], check=True, env=temporary)
            compiled.append(target)
        module['translation'] = translation['stats']
        if extra_entries:
            module['extra_entries'] = extra_entries
        return compiled, translation['addresses']

    compiled, addresses = [], set(main_addresses)
    with ThreadPoolExecutor(max_workers=jobs) as compiler:
        for objects, module_addresses in compiler.map(compile_one, modules):
            if addresses.intersection(module_addresses):
                raise SystemExit('The original content addresses overlap another translated module.')
            addresses.update(module_addresses)
            compiled.extend(objects)
    write_registry(stage, modules, game_imports, runtime_imports)
    return compiled, addresses, modules


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('binary', type=Path)
    parser.add_argument('tools', type=Path)
    parser.add_argument('--petz4', action='store_true')
    args = parser.parse_args()
    lift_module(args.binary, args.tools, args.petz4)
