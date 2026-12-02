"""Stage the pinned recomp-kit dispatch without runtime guest decoding."""

import argparse
import re
from pathlib import Path


def replace_exact(source, old, new):
    if source.count(old) != 1:
        raise SystemExit(f"The pinned source changed at {old.splitlines()[0]!r}.")
    return source.replace(old, new)


def write_overlay(path, source):
    if not path.is_file() or path.read_text(encoding="utf-8") != source:
        path.write_text(source, encoding="utf-8")


def strict_cpu(source):
    for header in ('#include "interp.h"\n', '#include "thunks.h"\n'):
        source = replace_exact(source, header, "")
    start = """// An indirect call to an address that is neither a translated function nor a"""
    end = """// DIV/IDIV with a zero divisor or an out-of-range quotient."""
    first, last = source.index(start), source.index(end)
    body = """// The original target has no statically translated function or API shim.
void recomp_unknown_call(X86 *c, uint32_t target) {
    if (target == GUEST_RETURN_SENTINEL) {
        recomp_callback_return(c);
        return_as_if_ret(c);
        return;
    }
    const uint32_t ret = rd32(c->r[R_ESP]);
    if (target < GUEST_NULL_LIMIT) {
        uint32_t info;
        if (exception_info_block(c, &info)) {
            wr32(info, 8);
            wr32(info + 4, target);
            recomp_seh_raise(c, 0xc0000005u, 0, 2, info);
        }
    }
    if (unknown_calls().size() < 256)
        unknown_calls().push_back(UnknownCall{target, ret});
    discovery_note("call", target, ret);
    discovery_write();
    fprintf(stderr, "recomp: no static entry for indirect call to 0x%08x from 0x%08x\\n",
            target, ret);
    abort();
}

"""
    return source[:first] + body + source[last:]


def strict_table(source):
    for header in ('#include "interp.h"\n', '#include "thunks.h"\n'):
        source = replace_exact(source, header, "")
    first = source.index("    if (recomp_run_thunk(c, target)) return;")
    last = source.index("    discovery_write();", first)
    return source[:first] + '    discovery_note("jump", target, c->eip);\n' + source[last:]


def browser_platform(source):
    first = source.index("// A CPU-time interval timer (ITIMER_PROF)")
    last = source.index("// --- System dialogs", first)
    return (
        source[:first]
        + "#if defined(__EMSCRIPTEN__)\n"
        + "int os_sample_start(void) { return 0; }\n"
        + "void os_sample_dump(void *) {}\n"
        + "#else\n"
        + source[first:last]
        + "#endif\n\n"
        + source[last:]
    )


def browser_dialogs(source):
    source = replace_exact(source, '#include "../platform/os.h"\n', '#include "platform/os.h"\n')
    # A hidden template control can tell its parent where and what to paint.
    # Keep its metadata available to the guest without painting over that art.
    return replace_exact(
        source,
        "    w.visible = true;\n"
        "    w.shown = true;\n"
        "    w.update_pending = true; // a new control has to be painted\n",
        "    w.visible = (it.style & WS_VISIBLE) != 0;\n"
        "    w.shown = w.visible;\n"
        "    w.update_pending = w.visible;\n",
    )


def browser_loader(source):
    source = replace_exact(source, '#include "../platform/os.h"\n', '#include "platform/os.h"\n')
    return replace_exact(
        source,
        "        bool found = false;\n"
        "        if (configured.compare(0, root.size(), root) == 0) {\n",
        """        // Browser installs follow the stock installer paths even when the
        // exact same PE files were staged in a flat directory at build time.
        const std::string name = spec.name;
        const size_t dot = name.rfind('.');
        const std::string extension = dot == std::string::npos ? "" : name.substr(dot);
        const char *folder = nullptr;
        if (extension == ".cat") folder = "Catz";
        else if (extension == ".dog") folder = "Dogz";
        else if (extension == ".clo") folder = "Clothes";
        else if (extension == ".toy") folder = "Toyz";
        else if (extension == ".env") folder = "Area";

        bool found = false;
        if (folder) {
            m.path = dirname_of(g_exe_path) + "/Resource/" + folder + "/" + name;
            found = read_file(m.path.c_str(), file);
        }
        if (!found && configured.compare(0, root.size(), root) == 0) {
""",
    )


def browser_host_ui(source):
    source = replace_exact(source, '#include "../game_path.h"\n', '#include "host/game_path.h"\n')
    source = replace_exact(
        source,
        "int platform_ui_default_overlay() {\n#ifdef __ANDROID__\n",
        "int platform_ui_default_overlay() {\n#if defined(__ANDROID__) || defined(__EMSCRIPTEN__)\n",
    )
    source = replace_exact(source, '#include "platform_ui.h"\n',
                           '#include "platform_ui.h"\n#include <emscripten.h>\n')
    return replace_exact(
        source,
        "void platform_ui_process_exit(int code) {\n#ifdef __ANDROID__\n",
        """extern "C" EMSCRIPTEN_KEEPALIVE int inta_petz5_request_quit() {
    SDL_Event event{};
    event.type = SDL_EVENT_QUIT;
    return SDL_PushEvent(&event) ? 1 : 0;
}

void platform_ui_process_exit(int code) {
#if defined(__EMSCRIPTEN__)
    MAIN_THREAD_EM_ASM({ Module['intaPetz5Closed']?.($0); }, code);
#elif defined(__ANDROID__)
""",
    )


def browser_host_main(source):
    source = re.sub(r'^#include "\.\./\.\./([^"\n]+)"$', r'#include "\1"', source, flags=re.M)
    source = re.sub(r'^#include "\.\./([^"\n]+)"$', r'#include "host/\1"', source, flags=re.M)
    source = replace_exact(
        source,
        "std::atomic<bool> g_web_guest_done{false};\n",
        "std::atomic<bool> g_web_guest_done{false};\n"
        "int g_web_guest_exit_code = 0; // Published with g_web_guest_done.\n",
    )
    source = replace_exact(
        source,
        "    if (g_web_guest_done.load())\n        emscripten_cancel_main_loop();\n",
        "    if (g_web_guest_done.load()) {\n"
        "        emscripten_cancel_main_loop();\n"
        "        platform_ui_process_exit(g_web_guest_exit_code);\n"
        "    }\n",
    )
    source = replace_exact(
        source,
        "        g_web_guest_done.store(true);\n        return;\n",
        "        g_web_guest_exit_code = 2;\n"
        "        g_web_guest_done.store(true);\n"
        "        return;\n",
    )
    return replace_exact(
        source,
        "    boot_run();\n    g_web_guest_done.store(true);\n",
        "    boot_run();\n"
        "    if (process_exited())\n"
        "        g_web_guest_exit_code = static_cast<int>(process_exit_code());\n"
        "    if (boot_forced_stop() || !sched_guest_threads_stopped())\n"
        "        g_web_guest_exit_code = 4;\n"
        "    g_web_guest_done.store(true);\n",
    )


def browser_input(source):
    return replace_exact(
        source,
        "    // GetCursorPos and MSG.pt are screen coordinates. DirectInput and the\n"
        "    // mouse messages' lParam stay in client pixels, even for a moved window.\n"
        "    host_set_client_cursor_pos(host_main_window(), x, y);\n",
        "    // The Web SDL presenter already supplies guest screen coordinates.\n"
        "    // Petz 5's first window is an off-screen helper at (-100, -100).\n"
        "    host_set_cursor_pos(x, y);\n",
    )


def keep_browser_desktop_capture(generated):
    original = "    {   /* 0048df32 CALL 0x43e970 */\n"
    adapted = "    if (!inta_petz5_capture_browser_desktop(c)) {   /* 0048df32 CALL 0x43e970 */\n"
    for chunk in generated.glob("chunk_*.c"):
        source = chunk.read_text(encoding="utf-8")
        if adapted in source:
            return
        if original in source:
            source = replace_exact(source, original, adapted)
            source = replace_exact(source, '#include "funcs.h"\n',
                                   '#include "funcs.h"\n#include "petz5-desktop-capture.h"\n')
            chunk.write_text(source, encoding="utf-8")
            return
    raise SystemExit("The pinned Petz 5 desktop capture instruction was not found.")


def browser_present(source):
    source = replace_exact(source, '#include "present.h"\n',
                           '#include "present.h"\n#include "petz5-desktop-present.h"\n')
    return replace_exact(
        source,
        "    for (size_t i = 0; i < n; ++i) {\n"
        "        const uint32_t v = src[i];\n"
        "        const uint32_t out = 0xff000000u | (v & 0xffu) << 16 | (v & 0xff00u) | (v >> 16 & 0xffu);\n"
        "        memcpy(dst + 4 * i, &out, 4);\n"
        "    }\n",
        "    const bool desktop = inta_petz5_browser_desktop_active() != 0;\n"
        "    const uint32_t matte = desktop ? inta_petz5_desktop_matte(src, n) : 0;\n"
        "    static bool was_desktop = false;\n"
        "    for (size_t i = 0; i < n; ++i) {\n"
        "        const uint32_t v = src[i];\n"
        "        const uint32_t encoded = 0xff000000u | (v & 0xffu) << 16 | (v & 0xff00u) | (v >> 16 & 0xffu);\n"
        "        const uint32_t out = matte && (v & 0xffffffu) == matte ? 0u : encoded;\n"
        "        memcpy(dst + 4 * i, &out, 4);\n"
        "    }\n"
        "    if (desktop || was_desktop) inta_petz5_present_desktop(rgba.data(), w, h, desktop);\n"
        "    was_desktop = desktop;\n",
    )


def keep_terminal_transfers(generated):
    terminal = re.compile(r"\bCALL_FN\(([0-9a-f]{8})\); return;")
    rewritten = 0
    for stage in [generated, *generated.glob("aux-*")]:
        for chunk in stage.glob("chunk_*.c"):
            original = chunk.read_text(encoding="utf-8")
            if not original.startswith("/* generated by tools/recomp/translate.py"):
                raise SystemExit(f"Expected a generated translation unit: {chunk.name}.")
            translated, changes = terminal.subn(r"TAIL_FN(\1);", original)
            if changes:
                include = '#include "inta-petz-static-tail.h"\n'
                if include not in translated:
                    translated = replace_exact(translated, '#include "funcs.h"\n',
                                               '#include "funcs.h"\n' + include)
                chunk.write_text(translated, encoding="utf-8")
                rewritten += changes
    return rewritten



def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--kit", type=Path, required=True)
    parser.add_argument("--generated", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    cpu = strict_cpu((args.kit / "runtime" / "cpu.cpp").read_text(encoding="utf-8"))
    table = strict_table((args.generated / "table.c").read_text(encoding="utf-8"))
    if any(symbol in cpu or symbol in table for symbol in ("interp_call(", "recomp_run_thunk(")):
        raise SystemExit("A dynamic x86 decoding call remains in the strict dispatch.")
    args.out.mkdir(parents=True, exist_ok=True)
    write_overlay(args.out / "cpu.cpp", cpu)
    write_overlay(args.out / "table.c", table)
    platform = browser_platform((args.kit / "platform" / "os_posix.cpp").read_text(encoding="utf-8"))
    write_overlay(args.out / "os_posix.cpp", platform)
    loader = browser_loader((args.kit / "runtime" / "loader.cpp").read_text(encoding="utf-8"))
    write_overlay(args.out / "loader.cpp", loader)
    dialogs = browser_dialogs((args.kit / "runtime" / "user32.cpp").read_text(encoding="utf-8"))
    write_overlay(args.out / "user32.cpp", dialogs)
    host_ui = browser_host_ui((args.kit / "host" / "sdl" / "platform_ui_desktop.cpp").read_text(encoding="utf-8"))
    write_overlay(args.out / "platform-ui.cpp", host_ui)
    host_main = browser_host_main((args.kit / "host" / "sdl" / "main.cpp").read_text(encoding="utf-8"))
    write_overlay(args.out / "sdl-main.cpp", host_main)
    input_source = browser_input((args.kit / "host" / "input.cpp").read_text(encoding="utf-8"))
    write_overlay(args.out / "input.cpp", input_source)
    present = browser_present((args.kit / "host" / "present.cpp").read_text(encoding="utf-8"))
    write_overlay(args.out / "desktop-present.cpp", present)
    keep_browser_desktop_capture(args.generated)
    count = keep_terminal_transfers(args.generated)
    print(f"Prepared strict runtime sources in {args.out} and {count} terminal transfers.")


if __name__ == "__main__":
    main()
