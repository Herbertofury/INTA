"""Build a strict browser startup probe for the SHA-qualified retail Petz II image."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import sys

import pefile


SHA256 = '152bacbe3151bae162d827beb34fd95f235d586d3929b8bac27360ef18461b15'
ENTRY = 0x004C54D0
EH_PROLOG = 0x004C52C0
RETAIL_CONTENT = {
    'catz': (('dir_12', 'Toyz', '.toy', 20), ('dir_13', 'Catz', '.cat', 10)),
    'dogz': (('dir_13', 'Toyz', '.toy', 21), ('dir_12', 'Dogz', '.dog', 10)),
}
ADOPTION_KIT_CONTENT = (('Resource/Toyz', 'Toyz', '.toy', 3), ('Resource/Catz', 'Catz', '.cat', 5))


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


def prepare_popup_host(user_host, output):
    shared_menu = runpy.run_path(str(Path(__file__).with_name('build-petz34-startup.py')))
    target = shared_menu['prepare_menu_host'](user_host, output)
    source = target.read_text(encoding='utf-8')
    original = 'static void u_TrackPopupMenu(void)  { RET(0, 7); }       /* no selection (not drawn yet) */'
    registry = '{ "TrackPopupMenu", u_TrackPopupMenu },'
    if source.count(original) != 1 or source.count(registry) != 1:
        raise SystemExit('The pinned Win32 popup stub has changed.')
    popup = Path(__file__).with_name('petz2-popup.inc').read_text(encoding='utf-8')
    source = source.replace(original, popup).replace(
        registry, registry + ' { "GetMenuStringA", u_GetMenuStringA },'
        ' { "SetMenuItemBitmaps", u_SetMenuItemBitmaps },',
    )
    paint = 'uint32_t dc = hle_gdi_window_dc();                   /* the window surface\'s, if the host set one */'
    if source.count(paint) != 1:
        raise SystemExit('The pinned Win32 BeginPaint implementation has changed.')
    source = source.replace(paint, 'uint32_t dc = petz2_window_dc(A32(0));').replace(
        'static void u_BeginPaint(void)',
        'uint32_t petz2_window_dc(uint32_t hwnd);\n\nstatic void u_BeginPaint(void)',
    )
    text_stub = source.index('static void u_DrawTextA(void)')
    text_end = source.index('\n}', text_stub) + 2
    source = source[:text_stub] + 'void petz2_draw_text(void);\nstatic void u_DrawTextA(void) { petz2_draw_text(); }' + source[text_end:]
    class_add = 'if (i < 0) { if (g_ncls >= MAX_CLASSES) return -1; i = g_ncls++; }'
    atom_lookup = 'a - 0xC000u < (uint32_t)g_ncls ?'
    class_registry = '{ "RegisterClassA", u_RegisterClassA },'
    if any(source.count(marker) != 1 for marker in (class_add, atom_lookup, class_registry)):
        raise SystemExit('The pinned Win32 class registry has changed.')
    source = source.replace(class_add, '''if (i < 0) {
        for (i = 0; i < g_ncls && g_cls[i].name[0]; i++) {}
        if (i == g_ncls) {
            if (g_ncls >= MAX_CLASSES) return -1;
            g_ncls++;
        }
    }''').replace(atom_lookup, 'a - 0xC000u < (uint32_t)g_ncls && g_cls[a - 0xC000u].name[0] ?')
    class_info = source.index('static void u_GetClassInfoA(void)')
    source = source[:class_info] + '''static void u_UnregisterClassA(void) {
    const int i = find_class(STR_OR_ATOM(0));
    if (i < 0 || g_cls[i].kind != K_GUEST || (A32(1) && g_cls[i].hinst != A32(1))) {
        hle_set_last_error(1411); /* ERROR_CLASS_DOES_NOT_EXIST */
        RET(0, 2);
    }
    for (int window = 0; window < MAX_WIN; window++) {
        if (g_win[window].used && g_win[window].cls == i) {
            hle_set_last_error(1412); /* ERROR_CLASS_HAS_WINDOWS */
            RET(0, 2);
        }
    }
    memset(&g_cls[i], 0, sizeof g_cls[i]);
    while (g_ncls > 0 && !g_cls[g_ncls - 1].name[0]) g_ncls--;
    RET(1, 2);
}

''' + source[class_info:]
    source = source.replace(class_registry, class_registry + ' { "UnregisterClassA", u_UnregisterClassA },')
    target.write_text(source, encoding='utf-8')
    return target


def prepare_module_host(host, output):
    source = (host / 'module.c').read_text(encoding='utf-8')
    limit = '#define MAX_MODULES 32\n'
    if source.count(limit) != 1:
        raise SystemExit('The pinned Win32 module registry has changed.')
    target = output / 'petz2-module.c'
    target.write_text(source.replace(limit, '#define MAX_MODULES 128\n'), encoding='utf-8')
    return target


def prepare_gdi_host(host, output, name='petz2-gdidc.c'):
    source = (host / 'gdidc.c').read_text(encoding='utf-8')
    resolver = 'const char *hle_font_file(const char *face, int bold, int italic) {'
    if source.count(resolver) != 1:
        raise SystemExit('The pinned Win32 font resolver has changed.')
    mounted = '''
    const char *mounted_font = NULL;
    if (!strcasecmp(face, "MS Sans Serif") || !strcasecmp(face, "Microsoft Sans Serif") || !strcasecmp(face, "System"))
        mounted_font = "/Fonts/micross.ttf";
    if (!strncasecmp(face, "Times", 5)) mounted_font = "/Fonts/times.ttf";
    if (mounted_font && access(mounted_font, R_OK) == 0) return mounted_font;'''
    display_dc = 'static void g_GetDC(void)     { RET(hle_gdi_window_dc(), 1); }'
    frame_rect = 'static void g_FrameRect(void)'
    rect_registry = '{ "FillRect", g_FillRect },'
    if any(source.count(marker) != 1 for marker in (display_dc, frame_rect, rect_registry)):
        raise SystemExit('The pinned Win32 window drawing implementation has changed.')
    popup_dc = '''/* The stock dynaSize menu paints in its own client coordinates. */
uint32_t petz2_window_dc(uint32_t hwnd) {
    if (strcmp(hle_window_class(hwnd), "PF. Magic dynaSize menu")) return hle_gdi_window_dc();
    int left, top, right, bottom;
    if (!g_win_px || !hle_window_screen_rect(hwnd, &left, &top, &right, &bottom) ||
        left < 0 || top < 0 || left >= g_win_w || top >= g_win_h ||
        right <= left || bottom <= top) return new_dc();
    if (right > g_win_w) right = g_win_w;
    if (bottom > g_win_h) bottom = g_win_h;
    uint8_t *surface = g_win_px + (size_t)top * g_win_pitch + (size_t)left * (g_win_bpp / 8);
    uint32_t handle = hle_gdi_surface_dc(surface, right - left, bottom - top, g_win_pitch, g_win_bpp);
    dc_t *dc = DC(handle);
    if (dc) dc->win = 1;
    return handle;
}

static void g_GetDC(void)     { RET(petz2_window_dc(A32(0)), 1); }'''
    invert_rect = '''static void g_InvertRect(void) {
    dc_t *dc = DC(A32(0));
    const uint32_t rect = A32(1);
    if (!dc || !dc->px || !rect) RET(0, 2);
    const int64_t x = (int64_t)dc->vox - dc->wox, y = (int64_t)dc->voy - dc->woy;
    const int64_t left = (int32_t)MEM32(rect) + x, top = (int32_t)MEM32(rect + 4) + y;
    const int64_t right = (int32_t)MEM32(rect + 8) + x, bottom = (int32_t)MEM32(rect + 12) + y;
    const uint32_t mask = dc->bpp == 32 ? 0x00ffffffu : dc->bpp == 16 ? 0xffffu : 0xffu;
    for (int64_t row = top < 0 ? 0 : top; row < bottom && row < dc->h; row++)
        for (int64_t column = left < 0 ? 0 : left; column < right && column < dc->w; column++)
            put(dc, (int)column, (int)row, get(dc, (int)column, (int)row) ^ mask);
    if (dc->win) hle_gdi_window_touched();
    RET(1, 2);
}
'''
    target = output / name
    source = source.replace(resolver, resolver + mounted).replace(display_dc, popup_dc)
    source = source.replace(frame_rect, invert_rect + frame_rect).replace(
        rect_registry, rect_registry + ' { "InvertRect", g_InvertRect },',
    )
    text = Path(__file__).with_name('petz2-draw-text.inc').read_text(encoding='utf-8')
    source = source.replace('/* ---- drawing ---- */', text + '\n/* ---- drawing ---- */')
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


def lift_code(executable, tools, driver, source, catalogue, seeds):
    source.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        sys.executable, '-B', str(tools / 'disasm' / 'disasm32.py'), str(executable),
        '--tail-jumps', '--output', str(catalogue),
    ], check=True)
    if source.exists() and (source.resolve() != source or any(
            not item.is_file() or item.is_symlink() or not re.fullmatch(r'recomp_(?:\d{4}\.c|part\.c|funcs\.h)', item.name)
            for item in source.iterdir())):
        raise SystemExit(f'The generated source directory contains unexpected files: {source}')
    stats, entries = driver.lift_image(str(executable), str(catalogue), str(source), seeds=seeds)
    if stats['errors'] or stats['unimplemented'] or not set(seeds).issubset(entries):
        raise SystemExit(f'{executable.name} has incomplete native translation: {stats}')

    units = [source / f'recomp_{index:04}.c' for index in range(stats['files'])]
    names = sorted({name for path in units for name in re.findall(
        r'^void (sub_[A-F0-9]+)\(void\) \{', path.read_text(encoding='utf-8'), re.M,
    )})
    if set(names) != {f'sub_{address:08X}' for address in entries}:
        raise SystemExit('The generated Petz II declarations do not match the recovered addresses.')
    (source / 'recomp_funcs.h').write_text(
        '#pragma once\n' + ''.join(f'void {name}(void);\n' for name in names), encoding='utf-8',
    )
    return units, entries, stats

def compile_code(units, flags, temporary, objects):
    objects.mkdir(parents=True, exist_ok=True)
    compiled = []
    for path in units:
        target = objects / f'{path.stem}.o'
        subprocess.run([*flags, '-c', str(path), '-o', str(target)], check=True, env=temporary)
        compiled.append(target)
        print(f'{target.name} {target.stat().st_size:,} bytes', flush=True)
    return compiled


def prepare_website_retail(units, output):
    """Use the original shared retail continuation in the website edition."""
    entry = 'void sub_004829F2(void) {'
    resume = 'L_00482C4F:'
    clear = '    MEM32(0x5008E0) = ecx; /* 0x00482A48: mov dword ptr [0x5008e0], ecx */\n'
    for index, unit in enumerate(units):
        source = unit.read_text(encoding='utf-8')
        if entry not in source:
            continue
        start = source.index(entry)
        finish = source.index('\n}\n', start)
        routine = source[start:finish]
        if routine.count(clear) != 1 or routine.count(resume) != 1:
            raise SystemExit('The qualified Petz II retail startup layout has changed.')
        # The original retail startup has already set its active-work counter.
        # The shared continuation still initializes its stage and clears it.
        routine = routine.replace(clear, clear + '    goto L_00482C4F;\n')
        target = output / f'{unit.stem}-website-retail.c'
        target.write_text(source[:start] + routine + source[finish:], encoding='utf-8')
        return [*units[:index], target, *units[index + 1:]]
    raise SystemExit('The qualified Petz II retail startup routine was not lifted.')


def write_dispatch(output, entries):
    entries = sorted(entries)
    table = output / 'hle-dispatch.c'
    table.write_text(
        '#include "recomp_types.h"\n\n'
        + ''.join(f'void sub_{address:08X}(void);\n' for address in entries)
        + '\nconst recomp_dispatch_entry_t recomp_dispatch_table[] = {\n'
        + ''.join(f'    {{0x{address:08x}u, sub_{address:08X}}},\n' for address in entries)
        + f'}};\nconst uint32_t recomp_dispatch_count = {len(entries)};\n', encoding='utf-8',
    )
    return table


def installer_inputs(installer, edition):
    kit = edition == 'catz-kit'
    runtime_folder = installer if kit else installer / 'dir_0'
    iostream = runtime_folder / 'Msvcirt.dll'
    if hashlib.sha256(iostream.read_bytes()).hexdigest() != '3725b42c608a578685d2dc87b769abf77920e904bfa31f094e01de59649d2205':
        raise SystemExit('Expected the original Petz II installer MSVCIRT binary.')
    layout = ADOPTION_KIT_CONTENT if kit else RETAIL_CONTENT[edition]
    for cabinet, directory, extension, expected in layout:
        items = sorted((installer / cabinet).glob(f'*{extension}'), key=lambda path: path.name.casefold())
        if len(items) != expected:
            raise SystemExit(f'Expected {expected} original {edition} files in {cabinet}.')
        for original in items:
            yield original, f'/Resource/{directory}/{original.name}'
    yield iostream, '/Msvcirt.dll'


def build_content(executable, installer, edition, output, tools, driver, flags, temporary, main_entries):
    modules, compiled, addresses, game_imports = [], [], [], {}
    exports_source, runtime_imports = [], {}
    base = 0x00800000
    if installer is not None:
        from rebase import rebase

        with pefile.PE(str(executable)) as game:
            game_symbols = {symbol.name: symbol.address for symbol in game.DIRECTORY_ENTRY_EXPORT.symbols}
            for original, path in installer_inputs(installer, edition):
                stage = output / 'stock-toy' / path.removeprefix('/').removeprefix('Resource/')
                stage.parent.mkdir(parents=True, exist_ok=True)
                raw, span, _ = rebase(original, base)
                stage.write_bytes(raw)
                index = len(modules)
                with pefile.PE(data=raw) as image:
                    if image.OPTIONAL_HEADER.DATA_DIRECTORY[9].Size:
                        raise SystemExit(f'{original.name} requires static TLS.')
                    exports = [symbol for symbol in image.DIRECTORY_ENTRY_EXPORT.symbols if symbol.name]
                    if any(symbol.forwarder for symbol in exports):
                        raise SystemExit(f'{original.name} uses forwarded exports.')
                    seeds = [base + symbol.address for symbol in exports
                             if image.get_section_by_rva(symbol.address).IMAGE_SCN_MEM_EXECUTE]
                    if image.OPTIONAL_HEADER.AddressOfEntryPoint:
                        seeds.append(base + image.OPTIONAL_HEADER.AddressOfEntryPoint)
                    for group in getattr(image, 'DIRECTORY_ENTRY_IMPORT', []):
                        if group.dll.lower() not in (b'*invalid*', b'petz ii.exe'):
                            continue
                        for item in group.imports:
                            offset = game_symbols.get(item.name)
                            if offset is None:
                                raise SystemExit(f'Missing game export {item.name!r} for {original.name}.')
                            section = game.get_section_by_rva(offset)
                            address = game.OPTIONAL_HEADER.ImageBase + offset
                            if section is None or (section.IMAGE_SCN_MEM_EXECUTE and address not in main_entries):
                                raise SystemExit(f'Untranslated game export {item.name!r} for {original.name}.')
                            game_imports[item.name.decode('ascii')] = address
                    exports_source.append(f'static const struct content_export exports_{index}[] = {{\n'
                        + ''.join(f'    {{{json.dumps(e.name.decode("ascii"))}, {base + e.address}u, {e.ordinal}u}},\n'
                                  for e in exports) + '    {0}\n};\n')
                    if path == '/Msvcirt.dll':
                        lookup = {symbol.name: base + symbol.address for symbol in exports}
                        group = next(group for group in game.DIRECTORY_ENTRY_IMPORT if group.dll.lower() == b'msvcirt.dll')
                        runtime_imports = {item.address: lookup[item.name] for item in group.imports}
                units, entries, stats = lift_code(stage, tools, driver, stage.with_name(stage.name + '-aot'),
                                                  stage.with_name(stage.name + '.functions.json'), seeds)
                compiled.extend(compile_code(units, flags, temporary, stage.with_name(stage.name + '-objects')))
                addresses.extend(entries)
                modules.append({
                    'name': original.name, 'path': path,
                    'file': stage.relative_to(output).as_posix(), 'base': base, 'span': span,
                    'source_sha256': hashlib.sha256(original.read_bytes()).hexdigest(),
                    'mapped_sha256': hashlib.sha256(raw).hexdigest(),
                    'dispatch_entries': len(entries), 'translation': stats,
                })
                base = (base + span + 65535) & ~65535
                if base > 0x02000000:
                    raise SystemExit('Original content exceeds the reserved WebAssembly image range.')

    registry = output / 'petz2-content-registry.inc'
    registry.write_text(
        ''.join(exports_source)
        + 'static const struct game_import game_imports[] = {\n'
        + ''.join(f'    {{{json.dumps(name)}, {value}u}},\n' for name, value in sorted(game_imports.items()))
        + '    {0}\n};\nstatic const struct runtime_import runtime_imports[] = {\n'
        + ''.join(f'    {{{address}u, {value}u}},\n' for address, value in sorted(runtime_imports.items()))
        + '    {0}\n};\nstatic struct content_module content_modules[] = {\n'
        + ''.join(f'    {{{json.dumps(m["name"])}, {json.dumps(m["path"])}, exports_{i}, {m["base"]}u, {m["span"]}u, false}},\n'
                  for i, m in enumerate(modules)) + '    {0}\n};\n', encoding='utf-8',
    )
    return modules, compiled, addresses


def build(executable, pcrecomp, emsdk, output, installer=None, edition=None, website_retail=False):
    qualify(executable)
    tools = pcrecomp / 'tools'
    for directory in ('lift', 'pe', 'disasm', 'cpp'):
        sys.path.insert(0, str(tools / directory))
    import drive32
    import eh32

    use_retail_exception_prolog(drive32, eh32)
    units, entries, stats = lift_code(executable, tools, drive32, output / 'aot-c', output / 'functions.json', [ENTRY])
    if website_retail:
        units = prepare_website_retail(units, output)
    upstream = emsdk / 'upstream'
    emcc = upstream / 'emscripten' / ('emcc.exe' if sys.platform == 'win32' else 'emcc')
    temporary = {**os.environ, 'TEMP': str(output), 'TMP': str(output), 'TMPDIR': str(output)}
    runtime = pcrecomp / 'runtime' / 'recomp32'
    flags = [str(emcc), '-std=gnu11', '-O1', '-pthread', '-fno-strict-aliasing', '-DRECOMP_FLAT_MEMORY',
             '-fwasm-exceptions', '-sSUPPORT_LONGJMP=wasm', f'-I{runtime}']
    compiled = compile_code(units, flags, temporary, output / 'wasm-objects')
    modules, content_objects, content_entries = build_content(
        executable, installer, edition, output, tools, drive32, flags, temporary, set(entries),
    )
    table = write_dispatch(output, [*entries, *content_entries])
    adapter = Path(__file__).with_name('petz2-boot.c').resolve()
    exceptions = prepare_exception_host(pcrecomp, output)
    host = runtime.parent / 'win32hle'
    user_host = prepare_popup_host(prepare_user_host(host, output), output)
    module_host = prepare_module_host(host, output)
    gdi_host = prepare_gdi_host(host, output)
    host_sources = sorted(path for path in host.glob('*.c')
                          if not path.name.endswith('_selftest.c') and path.name not in {'module.c', 'user32.c', 'gdidc.c'})
    fixed_end = 0x02000000 if modules else 0x01000000
    memory = (['-sINITIAL_MEMORY=320MB', '-sMAXIMUM_MEMORY=512MB', '-sALLOW_MEMORY_GROWTH=1']
              if modules else ['-sINITIAL_MEMORY=128MB', '-sMAXIMUM_MEMORY=128MB'])
    subprocess.run([
        *flags, f'-I{host}', f'-I{output}', f'-DHLE_FIXED_END={fixed_end}', '-sUSE_SDL=2', '-sUSE_SDL_TTF=2',
        str(adapter), str(adapter.with_name('petz2-content.c')), str(adapter.with_name('petz2-audio.c')),
        str(exceptions), str(user_host), str(module_host), str(gdi_host), str(table),
        *map(str, host_sources), *map(str, compiled), *map(str, content_objects),
        f'-sGLOBAL_BASE={fixed_end}', '-sSTACK_SIZE=4MB', '-sPTHREAD_POOL_SIZE=6', '-sPROXY_TO_PTHREAD=1',
        *memory, '-sMODULARIZE=1', '-sEXPORT_ES6=1', '-sEXIT_RUNTIME=1', '-sFS_DEBUG=1', '-lidbfs.js',
        '-sEXPORTED_RUNTIME_METHODS=FS,HEAP32,IDBFS,callMain', '-Wl,--threads=1', '-Wl,--wrap=hle_path_changed',
        '-o', str(output / 'hle-browser.js'),
    ], check=True, env=temporary)
    shutil.copyfile(Path(__file__).with_name('petz2-probe.html'), output / 'probe.html')
    evidence = {
        'executable_sha256': SHA256, 'entry': f'0x{ENTRY:08x}', 'dispatch_entries': len(entries),
        'edition': edition, 'website_retail': website_retail,
        'translation': stats, 'wasm_objects': len(units),
        'content': modules,
        'linked_wasm_sha256': hashlib.sha256((output / 'hle-browser.wasm').read_bytes()).hexdigest(),
    }
    (output / 'lift-evidence.json').write_text(json.dumps(evidence, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--executable', required=True, type=Path)
    parser.add_argument('--pcrecomp', required=True, type=Path)
    parser.add_argument('--emsdk', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--installer', type=Path, help='extracted original installer directory')
    parser.add_argument('--edition', choices=(*RETAIL_CONTENT, 'catz-kit'))
    parser.add_argument('--website-retail', action='store_true',
                        help='build the authorized Catz II retail website edition without collecting original serial data')
    args = parser.parse_args()
    if bool(args.installer) != bool(args.edition):
        parser.error('--installer and --edition are used together')
    if args.website_retail and args.edition != 'catz':
        parser.error('--website-retail requires the complete original Catz II retail installer')
    build(args.executable.resolve(), args.pcrecomp.resolve(), args.emsdk.resolve(), args.out.resolve(),
          args.installer.resolve() if args.installer else None, args.edition, args.website_retail)
