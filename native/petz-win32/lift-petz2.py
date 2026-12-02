"""Build a strict browser startup probe for the SHA-qualified retail Petz II image."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

import pefile


SHA256 = '152bacbe3151bae162d827beb34fd95f235d586d3929b8bac27360ef18461b15'
ENTRY = 0x004C54D0
EH_PROLOG = 0x004C52C0


def qualify(executable):
    if hashlib.sha256(executable.read_bytes()).hexdigest() != SHA256:
        raise SystemExit('Expected the original retail Petz II v1.0.1 executable.')
    with pefile.PE(str(executable)) as image:
        header = image.OPTIONAL_HEADER
        layout = (header.ImageBase, header.SizeOfImage, header.ImageBase + header.AddressOfEntryPoint)
        if layout != (0x00400000, 0x001EA000, ENTRY):
            raise SystemExit('The Petz II image has an unexpected memory layout.')
        if sum(len(group.imports) for group in image.DIRECTORY_ENTRY_IMPORT) != 360:
            raise SystemExit('Expected 360 original Petz II imports.')


def prepare_exception_host(pcrecomp, output):
    source = (pcrecomp / 'runtime' / 'native32' / 'eh32.c').read_text(encoding='utf-8')
    original = '#define WIN32_LEAN_AND_MEAN\n#include <windows.h>'
    browser = '''#include <emscripten/heap.h>
#include <stddef.h>
#include <stdint.h>

static int invalid_guest_read(const void *address, size_t bytes) {
    uintptr_t start = (uintptr_t)address;
    size_t limit = emscripten_get_heap_size();
    return start < 0x10000u || start > limit || bytes > limit - start;
}
'''
    if source.count(original) != 1:
        raise SystemExit('The pinned pcrecomp exception host has changed.')
    source = source.replace(original, browser).replace('IsBadReadPtr(', 'invalid_guest_read(')
    source = source.replace('__declspec(thread)', '_Thread_local')
    start = source.index('typedef void (__stdcall *cxx_throw_t)(void*, void*);')
    end = source.index('#ifndef EH32_STANDALONE', start)
    source = source[:start] + '''void petz2_dispatch_cxx_throw(void) {
    uint32_t object = MEM32(g_esp + 4), info = MEM32(g_esp + 8);
    if (eh_trace < 0) eh_trace = getenv("NATIVE32_TRACE_EH") != NULL;
    if (!info) object = t_cur_obj, info = t_cur_info;
    g_esp += 4;
    if (info) dispatch(object, info);
    fprintf(stderr, "Uncaught original Petz II exception: %s\\n", throw_type(info));
    abort();
}

''' + source[end:]
    target = output / 'petz2-eh32.c'
    target.write_text('#define EH32_STANDALONE 1\n' + source, encoding='utf-8')
    return target


def prepare_user_host(host, output):
    source = (host / 'user32.c').read_text(encoding='utf-8')
    cursor = 'static uint32_t g_current_cursor;'
    source = source.replace(cursor, '')
    source = source.replace('static int g_cursor_x', cursor + '\nstatic int g_cursor_x')
    source = source.replace('case WM_SETCURSOR: return 0;', '''case WM_SETCURSOR:
        if (!g_cls[x->cls].cursor) return 0;
        g_current_cursor = g_cls[x->cls].cursor;
        return 1;''')
    for function, offset in (('u_RegisterClassA', 24), ('u_RegisterClassExA', 28)):
        start = source.index(f'static void {function}(void)')
        index = source.index('    RET(i < 0', start)
        source = source[:index] + f'    if (i >= 0) g_cls[i].cursor = MEM32(wc + {offset});\n' + source[index:]
    index = source.index('static void u_GetClassInfoA')
    source = source[:index] + '''static void u_SetClassLongA(void) {
    win_t *window = W(A32(0));
    if (!window) { hle_set_last_error(1400); RET(0, 3); }
    if ((int32_t)A32(1) != -12) { hle_set_last_error(1413); RET(0, 3); }
    uint32_t previous = g_cls[window->cls].cursor;
    g_cls[window->cls].cursor = A32(2);
    RET(previous, 3);
}
''' + source[index:]
    symbol = '{ "GetClassInfoA", u_GetClassInfoA },'
    if source.count(symbol) != 1:
        raise SystemExit('The pinned Win32 class registry has changed.')
    source = source.replace(symbol, symbol + ' { "SetClassLongA", u_SetClassLongA },')
    target = output / 'petz2-user32.c'
    target.write_text(source, encoding='utf-8')
    return target


def use_retail_exception_prolog(driver, eh):
    original = driver.eh_frame

    def frame(disassembler, read, instructions):
        if len(instructions) >= 2:
            address, transfer = instructions[:2]
            if (address.mnemonic == 'mov' and address.op_str.startswith('eax, 0x') and
                    transfer.mnemonic == 'call' and transfer.op_str == hex(EH_PROLOG)):
                info = eh.funcinfo(read, int(address.op_str[5:], 16))
                if info is not None:
                    resumes = set()
                    for funclet in eh.catch_funclets(read, info):
                        resumes.update(eh.funclet_returns(disassembler, read, funclet))
                    return resumes, 4  # _EH_prolog saves EBP in the helper's return slot.
        return original(disassembler, read, instructions)

    driver.eh_frame = frame


def build(executable, pcrecomp, emsdk, output):
    qualify(executable)

    output.mkdir(parents=True, exist_ok=True)
    catalogue = output / 'functions.json'
    tools = pcrecomp / 'tools'
    subprocess.run([
        sys.executable, str(tools / 'disasm' / 'disasm32.py'), str(executable),
        '--tail-jumps', '--output', str(catalogue),
    ], check=True)

    for directory in ('lift', 'pe', 'disasm', 'cpp'):
        sys.path.insert(0, str(tools / directory))
    import drive32
    import eh32

    source = output / 'aot-c'
    if source.exists() and (source.resolve() != source or any(
            not item.is_file() or item.is_symlink() or not re.fullmatch(r'recomp_(?:\d{4}\.c|part\.c|funcs\.h)', item.name)
            for item in source.iterdir())):
        raise SystemExit(f'The generated source directory contains unexpected files: {source}')
    use_retail_exception_prolog(drive32, eh32)
    stats, entries = drive32.lift_image(str(executable), str(catalogue), str(source), seeds=[ENTRY])
    if stats['errors'] or stats['unimplemented'] or ENTRY not in entries:
        raise SystemExit('Petz II did not produce a complete set of expected translation units.')

    units = [source / f'recomp_{index:04}.c' for index in range(stats['files'])]
    names = sorted({name for path in units for name in re.findall(
        r'^void (sub_[A-F0-9]+)\(void\) \{', path.read_text(encoding='utf-8'), re.M,
    )})
    if set(names) != {f'sub_{address:08X}' for address in entries}:
        raise SystemExit('The generated Petz II declarations do not match the recovered addresses.')
    (source / 'recomp_funcs.h').write_text(
        '#pragma once\n' + ''.join(f'void {name}(void);\n' for name in names), encoding='utf-8',
    )

    objects = output / 'wasm-objects'
    objects.mkdir(exist_ok=True)
    upstream = emsdk / 'upstream'
    emcc = upstream / 'emscripten' / ('emcc.exe' if sys.platform == 'win32' else 'emcc')
    temporary = {**os.environ, 'TEMP': str(output), 'TMP': str(output), 'TMPDIR': str(output)}
    runtime = pcrecomp / 'runtime' / 'recomp32'
    flags = [str(emcc), '-std=gnu11', '-O1', '-pthread', '-fno-strict-aliasing', '-DRECOMP_FLAT_MEMORY',
             '-fwasm-exceptions', '-sSUPPORT_LONGJMP=wasm', f'-I{runtime}', f'-I{source}']
    compiled = []
    for path in units:
        target = objects / f'{path.stem}.o'
        subprocess.run([*flags, '-c', str(path), '-o', str(target)], check=True, env=temporary)
        compiled.append(target)
        print(f'{target.name} {target.stat().st_size:,} bytes', flush=True)

    table = output / 'hle-dispatch.c'
    part = (source / 'recomp_part.c').read_text(encoding='utf-8').split('__declspec(dllexport)', 1)[0]
    if part.count('static const recomp_dispatch_entry_t part[]') != 1:
        raise SystemExit('Unexpected pcrecomp dispatch table format.')
    table.write_text(
        part.replace('static const recomp_dispatch_entry_t part[]',
                     'const recomp_dispatch_entry_t recomp_dispatch_table[]')
        + f'const uint32_t recomp_dispatch_count = {len(entries)};\n', encoding='utf-8',
    )
    adapter = Path(__file__).with_name('petz2-boot.c').resolve()
    exceptions = prepare_exception_host(pcrecomp, output)
    host = runtime.parent / 'win32hle'
    user_host = prepare_user_host(host, output)
    host_sources = sorted(path for path in host.glob('*.c')
                          if not path.name.endswith('_selftest.c') and path.name != 'user32.c')
    subprocess.run([
        *flags, f'-I{host}', '-sUSE_SDL=2', '-sUSE_SDL_TTF=2',
        str(adapter), str(exceptions), str(user_host), str(table), *map(str, host_sources), *map(str, compiled),
        '-sGLOBAL_BASE=16777216', '-sSTACK_SIZE=4MB', '-sPTHREAD_POOL_SIZE=6', '-sPROXY_TO_PTHREAD=1',
        '-sINITIAL_MEMORY=128MB', '-sMAXIMUM_MEMORY=128MB', '-sMODULARIZE=1', '-sEXPORT_ES6=1',
        '-sEXPORTED_RUNTIME_METHODS=FS', '-Wl,--wrap=hle_path_changed', '-o', str(output / 'hle-browser.js'),
    ], check=True, env=temporary)
    shutil.copyfile(Path(__file__).with_name('petz2-probe.html'), output / 'probe.html')
    evidence = {
        'executable_sha256': SHA256, 'entry': f'0x{ENTRY:08x}', 'dispatch_entries': len(entries),
        'translation': stats, 'wasm_objects': len(units),
        'linked_wasm_sha256': hashlib.sha256((output / 'hle-browser.wasm').read_bytes()).hexdigest(),
    }
    (output / 'lift-evidence.json').write_text(json.dumps(evidence, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--executable', required=True, type=Path)
    parser.add_argument('--pcrecomp', required=True, type=Path)
    parser.add_argument('--emsdk', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    build(args.executable.resolve(), args.pcrecomp.resolve(), args.emsdk.resolve(), args.out.resolve())
