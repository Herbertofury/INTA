"""Compile the SHA-qualified Petz 3 or Petz 4 lift for a strict browser host."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shlex
import subprocess
import sys

import pefile


def prepare_dispatch(stage, evidence):
    source = stage / 'aot-c'
    dispatch_source = (source / 'recomp_part.c').read_text(encoding='utf-8').split('__declspec(dllexport)', 1)[0]
    names = re.findall(r'^    \{ 0x[0-9A-F]+u, (sub_[0-9A-F]+) \},$', dispatch_source, re.M)
    if len(set(names)) != evidence['dispatch_entries']:
        raise SystemExit('The translated address table does not match the qualified lift.')
    write_if_changed(stage / 'recomp_funcs.h', '#pragma once\n' + ''.join(f'void {name}(void);\n' for name in names))
    dispatch = stage / 'hle-dispatch.c'
    write_if_changed(dispatch, dispatch_source.replace('static const recomp_dispatch_entry_t part[]',
                                                       'const recomp_dispatch_entry_t recomp_dispatch_table[]')
                     + f'const uint32_t recomp_dispatch_count = {len(names)};\n')
    return dispatch


def write_if_changed(target, content):
    if not target.is_file() or target.read_text(encoding='utf-8') != content:
        target.write_text(content, encoding='utf-8')


def compile_units(stage, runtime, emcc, evidence, jobs):
    temporary = {**os.environ, 'TEMP': str(stage), 'TMP': str(stage), 'TMPDIR': str(stage)}
    flags = [*emcc, '-std=gnu11', '-O1', '-pthread', '-fno-strict-aliasing', '-DRECOMP_FLAT_MEMORY',
             '-fwasm-exceptions', '-sSUPPORT_LONGJMP=wasm', f'-I{runtime / "recomp32"}', f'-I{stage}']
    dispatch = prepare_dispatch(stage, evidence)
    objects = stage / 'wasm-objects'
    objects.mkdir(exist_ok=True)
    sources = [stage / 'aot-c' / f'recomp_{index:04}.c' for index in range(evidence['translation']['files'])]

    def compile_one(source):
        target = objects / f'{source.stem}.o'
        header = stage / 'recomp_funcs.h'
        if not target.is_file() or target.stat().st_mtime_ns < max(source.stat().st_mtime_ns, header.stat().st_mtime_ns):
            subprocess.run([*flags, '-c', str(source), '-o', str(target)], check=True, env=temporary)
            print(f'{target.name} {target.stat().st_size:,} bytes', flush=True)
        return target

    with ThreadPoolExecutor(max_workers=jobs) as compiler:
        return flags, temporary, dispatch, list(compiler.map(compile_one, sources))


def build(stage, executable, pcrecomp, emsdk, jobs, native_content):
    evidence = json.loads((stage / 'lift-evidence.json').read_text(encoding='utf-8'))
    if hashlib.sha256(executable.read_bytes()).hexdigest() != evidence['executable_sha256']:
        raise SystemExit('The supplied executable differs from the qualified translation.')
    emcc_path = emsdk / 'upstream/emscripten/emcc'
    emcc = [sys.executable, '-B', str(emcc_path.with_suffix('.py'))] if os.name == 'nt' else [str(emcc_path)]
    runtime = pcrecomp / 'runtime'
    flags, temporary, dispatch, objects = compile_units(stage, runtime, emcc, evidence, jobs)
    prepare_image_header(stage, executable, evidence)
    host = runtime / 'win32hle'
    sources = sorted(path for path in host.glob('*.c')
                     if not path.name.endswith('_selftest.c') and path.name not in {'gdidc.c', 'module.c', 'user32.c'})
    startup = Path(__file__).with_name('petz34-startup.c')
    helpers = runpy.run_path(str(Path(__file__).with_name('lift-petz2.py')))
    exceptions = helpers['prepare_exception_host'](pcrecomp, stage)
    user = helpers['prepare_popup_host'](helpers['prepare_user_host'](host, stage), stage)
    gdi = helpers['prepare_gdi_host'](host, stage, 'petz34-gdidc.c')
    petz4 = int(evidence['entry'], 16) == 0x005852c6
    if petz4:
        prepare_catz4_popup_labels(user)
        prepare_catz4_draw_state(gdi)
    module = prepare_module_host(host, stage, 512 if petz4 and native_content else 256)
    content, content_metadata = [], []
    if native_content:
        adapters = runpy.run_path(str(Path(__file__).with_name('prepare-petz34-content.py')))
        addresses = {int(address, 16) for address in re.findall(r'\{ 0x([\dA-F]+)u, sub_',
                     dispatch.read_text(encoding='utf-8'))}
        content_objects, addresses, content_metadata = adapters['compile_stock_content'](
            executable, stage, pcrecomp / 'tools', flags, temporary, addresses, jobs, petz4,
        )
        dispatch = helpers['write_dispatch'](stage, addresses)
        objects.extend(content_objects)
        content = [
            '-DPETZ_NATIVE_CONTENT=1', '-DPETZ_NATIVE_AUDIO=1', '-DPETZ34_NATIVE_FILES=1',
            str(Path(__file__).with_name('petz2-content.c')), str(Path(__file__).with_name('petz2-audio.c')),
        ]
        if petz4:
            content.append('-DPETZ4_NATIVE_RUNTIME=1')
    global_base, memory = (0x01000000, 128)
    if native_content:
        global_base, memory = (0x0b000000, 512) if petz4 else (0x05000000, 320)
    wasm_loader = stage / 'petz34-browser.js'
    command = [
        *flags, f'-I{host}', *content, str(startup), str(exceptions), str(user), str(gdi), str(module), str(dispatch),
        *map(str, sources), *map(str, objects),
        '-sUSE_SDL=2', '-sUSE_SDL_TTF=2', f'-sGLOBAL_BASE={global_base}', f'-DHLE_FIXED_END={global_base}',
        '-sSTACK_SIZE=4MB', '-sPTHREAD_POOL_SIZE=4', '-sPROXY_TO_PTHREAD=1',
        f'-sINITIAL_MEMORY={memory}MB', f'-sMAXIMUM_MEMORY={memory}MB',
        '-sMODULARIZE=1', '-sEXPORT_ES6=1', '-sEXPORTED_RUNTIME_METHODS=FS,HEAP32,IDBFS,callMain',
        '-sFS_DEBUG=1', '-lidbfs.js', '-Wl,--threads=1', '--profiling-funcs',
        '-Wl,--wrap=hle_path_changed',
        '-o', str(wasm_loader),
    ]
    if os.name == 'nt' and len(subprocess.list2cmdline(command)) >= 30000:
        response = stage / 'petz34-link.rsp.utf-8'
        write_if_changed(response, shlex.join(command[len(emcc):]))
        command = [*emcc, f'@{response}']
    subprocess.run(command, check=True, env=temporary)
    (stage / 'startup-evidence.json').write_text(json.dumps({
        'executable_sha256': evidence['executable_sha256'], 'entry': evidence['entry'],
        'linked_wasm_sha256': hashlib.sha256(wasm_loader.with_suffix('.wasm').read_bytes()).hexdigest(),
        'content': content_metadata,
    }, indent=2) + '\n', encoding='utf-8')
    print(wasm_loader, flush=True)


def prepare_menu_host(user_host, stage):
    source = user_host.read_text(encoding='utf-8')
    start = source.index('static uint32_t parse_menu(')
    end = source.index('static void u_CreateMenu(', start)
    parser = Path(__file__).with_name('petz34-menu.inc').read_text(encoding='utf-8')
    source = source[:start] + parser + '\n' + source[end:]
    start = source.index('    uint32_t data = hle_resource_data', source.index('static void u_LoadMenuA('))
    end = source.index('\n}', start)
    loader = '''    uint32_t bytes = 0;
    uint32_t data = hle_resource_data(A32(0), hr, &bytes);
    if (!data || bytes < 4) RET(0, 2);
    const uint8_t *p = hle_ptr(data), *end = p + bytes;
    const uint16_t version = p[0] | (p[1] << 8), offset = p[2] | (p[3] << 8);
    if (version || offset > bytes - 4) RET(0, 2);
    p += 4 + offset;
    RET(parse_menu(&p, end, 0), 2);'''
    source = source[:start] + loader + source[end:]
    item_layout = 'uint32_t id, flags, sub; char text[64];'
    new_item = 'mitem *it = &m->it[m->n++];'
    item_registry = '{ "GetMenuItemCount", u_GetMenuItemCount },'
    if any(source.count(marker) != 1 for marker in (item_layout, new_item, item_registry)):
        raise SystemExit('The pinned Win32 menu model has changed.')
    source = source.replace(item_layout, 'uint32_t id, flags, sub, data, bitmap, checked, unchecked; char text[128];')
    source = source.replace(new_item, new_item + '\n    *it = (mitem){0};')
    source = source.replace(item_registry, item_registry +
                            ' { "GetMenuItemInfoA", u_GetMenuItemInfoA }, { "SetMenuItemInfoA", u_SetMenuItemInfoA },'
                            ' { "InsertMenuItemA", u_InsertMenuItemA },')
    target = stage / 'petz34-user32.c'
    write_if_changed(target, source)
    return target


def prepare_module_host(host, stage, limit):
    source = (host / 'module.c').read_text(encoding='utf-8')
    source, matches = re.subn(r'^#define MAX_MODULES 32$', f'#define MAX_MODULES {limit}', source, flags=re.M)
    if matches != 1:
        raise SystemExit('The pinned Win32 module table has changed.')
    target = stage / 'petz34-module.c'
    write_if_changed(target, source)
    return target


def prepare_catz4_popup_labels(user_host):
    source = user_host.read_text(encoding='utf-8')
    item_layout = 'char text[128]; } mitem;'
    parsed_item = '        menu_add(menu, flags, id, label);'
    set_info = 'static void u_SetMenuItemInfoA(void) {'
    apply_info = '    RET(item && menu_update_info(item, info), 4);'
    insert_info = '    if (!menu_update_info(&item, info)) RET(0, 4);'
    copy_label = '''        for (size_t j = 0; j < sizeof item->text - 1 && item->text[j]; j++) {
            const unsigned char character = item->text[j];'''
    if any(source.count(marker) != 1 for marker in (item_layout, parsed_item, set_info, apply_info, insert_info, copy_label)):
        raise SystemExit('The pinned Win32 menu and popup implementation has changed.')
    # Owner-drawn commands replace guest-visible text with opaque dwItemData.
    # Keep text from the PE resource and the original owner-draw name table for the browser menu.
    source = source.replace(item_layout, 'char text[128], popup_label[128]; } mitem;')
    source = source.replace(parsed_item, parsed_item + '''
        mitem *parsed = &menu->it[menu->n - 1];
        memcpy(parsed->popup_label, label, length + 1);''')
    names = Path(__file__).with_name('petz4-menu-labels.inc').read_text(encoding='utf-8')
    source = source.replace(set_info, names + '\n' + set_info)
    source = source.replace(apply_info, '''    if (!item || !menu_update_info(item, info)) RET(0, 4);
    catz4_copy_owner_label(item);
    RET(1, 4);''')
    source = source.replace(insert_info, insert_info + '\n    catz4_copy_owner_label(&item);')
    source = source.replace(copy_label, '''        const char *text = (item->flags & menu_type_owner_draw) && item->popup_label[0]
            ? item->popup_label : item->text;
        for (size_t j = 0; j < sizeof item->text - 1 && text[j]; j++) {
            const unsigned char character = text[j];''')
    write_if_changed(user_host, source)


def prepare_catz4_draw_state(gdi):
    source = gdi.read_text(encoding='utf-8')
    registry = 'const win32hle_shim win32hle_gdidc[] = {'
    if source.count(registry) != 1:
        raise SystemExit('The pinned Win32 GDI registration table has changed.')
    draw_state = Path(__file__).with_name('petz4-draw-state.inc').read_text(encoding='utf-8')
    write_if_changed(gdi, source.replace(registry, draw_state + '\n' + registry + '\n    { "DrawStateA", g_DrawStateA },'))


def prepare_image_header(stage, executable, evidence):
    with pefile.PE(str(executable)) as image:
        base = image.OPTIONAL_HEADER.ImageBase
        if base + image.OPTIONAL_HEADER.AddressOfEntryPoint != int(evidence['entry'], 16):
            raise SystemExit('The supplied executable differs from the translated entry point.')
        imports = {entry.name: entry.address for library in image.DIRECTORY_ENTRY_IMPORT
                   if library.dll.lower() == b'msvcrt.dll' for entry in library.imports}
        defines = {
            'PETZ_IMAGE_BASE': hex(base),
            'PETZ_IMAGE_SIZE': hex(image.OPTIONAL_HEADER.SizeOfImage),
            'PETZ_ADJUST_FDIV_IAT': hex(imports[b'_adjust_fdiv']),
            'PETZ_ACMDLN_IAT': hex(imports[b'_acmdln']),
            'PETZ_FILENAME': json.dumps(executable.name),
            'PETZ_TITLE': json.dumps(executable.stem),
            'PETZ_EDITION': json.dumps(executable.stem[-1]),
        }
    write_if_changed(stage / 'petz34-image.h', ''.join(f'#define {key} {value}\n' for key, value in defines.items()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('stage', 'executable', 'pcrecomp', 'emsdk'):
        parser.add_argument(f'--{name}', type=Path, required=True)
    parser.add_argument('--jobs', type=int, default=4)
    parser.add_argument('--native-content', action='store_true')
    args = parser.parse_args()
    build(args.stage.resolve(strict=True), args.executable.resolve(strict=True),
          args.pcrecomp.resolve(strict=True), args.emsdk.resolve(strict=True), args.jobs, args.native_content)
