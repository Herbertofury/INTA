"""Lift a verified original Oddballz 1.0 disc with the existing pcrecomp toolchain."""

import argparse
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import subprocess
import sys
from types import SimpleNamespace


# The host WAD must be last. The two intro DLLs have the same internal NE name
# but different resource contents and filenames.
MODULES = {
    "WAVEMIX.DLL": "dce03a552f45de42cc8f92dd4cf043d027ee185e88c29a02641f9046a3ce3280",
    "ODDZREZ.DLL": "adddb25abb42020b4ca6fb93e783028a87ce61ab92bc6e8542a5f10370beb642",
    "ODDZREZX.DLL": "2eadcbd03cb8240491987fcbdc548669090b68e1b6e858e6ba4ca21b8065420b",
    "ODDZSND.DLL": "dacf388f41e2db1c78a7a9b3b2faf61655c0bf121e8614ca278d887359b70c39",
    "ODDZSNDX.DLL": "e6a9b9170419e2da082c00d6af0b9aa3686920f1d4398ee192f0159eb1d57ce8",
    "ODDZITRO.DLL": "a8166396f61b0b3b04ae5812e165f6fb40fd82287f65b0a2e154bdd776250eef",
    "ODDZITRX.DLL": "723d73330e502fa5478efc236c0f21f1f3755e7373b9a79a1a1cde3efcf7161e",
    "ODDBALLZ.WAD": "650b0159e0c7717fefa97e0a84f008373d4d6b657678086f7ee2a44d9fb12b16",
}
ARCHIVES = {
    ("ODDLINGZ.1", "ODDLINGZ.2"): {"ODDBALLZ.WAD", "ODDZREZ.DLL", "ODDZSND.DLL"},
    ("ODDBALLZ.Z",): {"ODDZREZX.DLL", "ODDZSNDX.DLL"},
    ("SYSTEM.Z",): {"WAVEMIX.DLL"},
}
STOCK_MEDIA = {
    "art": {".bmp"},
    "eggz": {".odd", ".odx"},
    "songs": {".mid", ".wav"},
}
COMBINED_DISC_WAD_SHA256 = "5d69858dfd8a81cb559bcc3403ee6f5ef89e6588f0e3a928386debafd9bf8ccf"

# The existing Catz map omits these imports. Ordinals and signatures come from
# Wine's corresponding Win16 .spec files. The host's implementations keep their
# existing names and calling conventions.
ORDINALS = {
    "COMMDLG": {1: "GetOpenFileName"},
    "GDI": {13: "SetViewportOrg", 56: "CreateFont", 76: "GetBkMode", 93: "GetTextMetrics"},
    "KERNEL": {
        1: "FatalExit", 10: "LocalSize", 64: "AccessResource", 102: "DOS3Call",
        107: "SetErrorMode", 114: "__AHINCR", 131: "GetDOSEnvironment",
        137: "FatalAppExit", 178: "__WINFLAGS",
        203: "DebugBreak", 348: "hmemcpy", 350: "_hwrite",
    },
    "MMSYSTEM": {
        401: "waveOutGetNumDevs", 402: "waveOutGetDevCaps", 404: "waveOutOpen",
        405: "waveOutClose", 406: "waveOutPrepareHeader", 407: "waveOutUnprepareHeader",
        408: "waveOutWrite", 409: "waveOutPause", 410: "waveOutRestart",
        411: "waveOutReset", 412: "waveOutGetPosition",
        1210: "mmioOpen", 1211: "mmioClose", 1212: "mmioRead", 1223: "mmioDescend",
        1224: "mmioAscend",
    },
    "SHELL": {2: "RegCreateKey", 5: "RegSetValue"},
    "USER": {
        22: "SetFocus", 29: "ScreenToClient", 36: "GetWindowText", 50: "FindWindow",
        59: "SetActiveWindow", 63: "GetScrollPos", 71: "ShowCursor", 72: "SetRect",
        96: "CheckRadioButton", 122: "CallWindowProc", 150: "LoadMenu", 152: "DestroyMenu",
        272: "IsZoomed", 277: "GetDlgCtrlID", 373: "SubtractRect",
        403: "UnregisterClass", 482: "EnableScrollBar",
    },
}

# 16-bit PASCAL stack arguments occupy two bytes per WORD and four per
# DWORD or far pointer. pcrecomp already defines the other listed imports.
MMSYSTEM_STACK_BYTES = {
    "MMIOOPEN": 12,
    "MMIOCLOSE": 4,
    "MMIOREAD": 10,
    "MMIODESCEND": 12,
    "MMIOASCEND": 8,
    "WAVEOUTPAUSE": 2,
    "WAVEOUTRESTART": 2,
}


def build_area(toolkit, disc):
    area = toolkit / "build" / "oddballz-1996"
    if area == disc or area.is_relative_to(disc):
        raise ValueError("The build output must be outside the supplied original disc directory")
    for folder in (area, area / "game", area / "work", area / "work" / "src", area / "work" / "runtime"):
        if folder.resolve() != folder:
            raise ValueError(f"Unexpected redirected build directory: {folder}")
    for target in (area / "game" / "ODDBALLZ.WAD", area / "work" / "src" / "seg001.c"):
        subprocess.run(
            ["git", "check-ignore", "--quiet", "--no-index", "--", str(target.relative_to(toolkit))],
            cwd=toolkit, check=True,
        )
    return area


def stage_modules(disc, area):
    from is3extract import explode, packed_bytes, read_toc

    modules = {name: (disc / name).read_bytes() for name in ("ODDZITRO.DLL", "ODDZITRX.DLL")}
    for archive_names, targets in ARCHIVES.items():
        volumes = {i: (disc / name).read_bytes() for i, name in enumerate(archive_names, 1)}
        for volume in volumes.values():
            for record in read_toc(volume):
                name = PureWindowsPath(record["path"]).name.upper()
                if name in targets:
                    modules[name] = explode(packed_bytes(record, volumes))

    for name, sha256 in MODULES.items():
        if name not in modules or hashlib.sha256(modules[name]).hexdigest() != sha256:
            raise ValueError(f"The original disc does not match the supported build of {name}")
    game = area / "game"
    game.mkdir(parents=True, exist_ok=True)
    paths = [game / name for name in MODULES]
    for path in paths:
        data = modules[path.name]
        if path.is_symlink():
            raise ValueError(f"Unexpected redirected game module: {path}")
        if path.exists():
            if path.read_bytes() != data:
                raise ValueError(f"A different game module already exists at {path}")
            continue
        with path.open("xb") as output:
            output.write(data)
    return paths


def stage_media(disc, game):
    from is3extract import explode, packed_bytes, read_toc

    staged = set()
    for archive_names in (("ODDLINGZ.1", "ODDLINGZ.2"), ("ODDBALLZ.Z",)):
        volumes = {i: (disc / name).read_bytes() for i, name in enumerate(archive_names, 1)}
        for volume in volumes.values():
            for record in read_toc(volume):
                relative = PureWindowsPath(record["path"])
                category = relative.parts[0].lower() if relative.parts else ""
                if relative.suffix.lower() not in STOCK_MEDIA.get(category, ()):
                    continue
                path = game.joinpath(*relative.parts)
                if relative.anchor or ".." in relative.parts or path.resolve() != path:
                    raise ValueError(f"Unexpected redirected stock media path: {relative}")
                data = explode(packed_bytes(record, volumes))
                if len(data) != record["size"]:
                    raise ValueError(f"Unexpected size of original stock media: {relative}")
                path.parent.mkdir(parents=True, exist_ok=True)
                if path.exists():
                    if path.read_bytes() != data:
                        raise ValueError(f"A different stock media file already exists at {path}")
                else:
                    with path.open("xb") as output:
                        output.write(data)
                staged.add(str(relative).lower())
    print(f"Verified {len(staged)} original art, egg and music files in {game}")


def stage_older_state_table(disc, game):
    from iso_peek import walk
    from is3extract import explode, packed_bytes, read_toc

    with disc.open("rb") as image:
        # This original MDF uses 2,448-byte Mode 1 records. Reuse the ISO
        # directory reader with only the 2,048-byte user data from each sector.
        class Reader:
            def read(self, offset, size):
                output = bytearray()
                while size:
                    sector, start = divmod(offset, 2048)
                    count = min(size, 2048 - start)
                    image.seek(sector * 2448 + 16 + start)
                    chunk = image.read(count)
                    if len(chunk) != count:
                        raise ValueError("The original combined Petz disc is truncated")
                    output.extend(chunk)
                    offset += count
                    size -= count
                return bytes(output)

        reader = Reader()
        files = {path.upper(): (offset, size) for path, offset, size in walk(reader)}
        volumes = {}
        for index, size in ((1, 893498), (2, 1430632)):
            entry = files.get(f"ODDZDEMO/ODDLINGZ.{index}")
            if not entry or entry[1] != size:
                raise ValueError("The combined disc is missing the original Oddballz demo volumes")
            volumes[index] = reader.read(*entry)

    record = next(
        (record for volume in volumes.values() for record in read_toc(volume)
         if record["path"].upper() == "ODDBALLZ.WAD"),
        None,
    )
    if record is None:
        raise ValueError("The original demo WAD was absent from the installer")
    medium = explode(packed_bytes(record, volumes))
    if hashlib.sha256(medium).hexdigest() != COMBINED_DISC_WAD_SHA256:
        raise ValueError("The combined disc does not match the supported Oddballz supplemental resource bank")
    target = game / "ODDZDEMO.WAD"
    if target.is_symlink():
        raise ValueError(f"Unexpected redirected resource bank: {target}")
    if target.exists():
        if target.read_bytes() != medium:
            raise ValueError(f"A different resource bank already exists at {target}")
    else:
        with target.open("xb") as output:
            output.write(medium)
    print("Verified the earlier original resource bank for STBL 1000")


def extend_imports(base_map):
    import win16

    names = json.loads(base_map.read_text(encoding="utf-8"))
    for module, ordinals in ORDINALS.items():
        current = names.setdefault(module, {})
        for ordinal, name in ordinals.items():
            known = current.setdefault(str(ordinal), name)
            # The older Catz map mislabeled this ordinal. WaveMix calls it
            # without arguments and expects the far DOS environment pointer.
            if (module, ordinal, known.upper()) == ("KERNEL", 131, "GETPROFILESTRING"):
                current[str(ordinal)] = name
                continue
            if known.upper() != name.upper():
                raise ValueError(f"Conflicting Win16 ordinal {module}.{ordinal}: {known}")
    win16.IMPORTS_JSON = str(base_map)
    win16._loaded_map = {
        name.upper(): {int(ordinal): api for ordinal, api in entries.items()}
        for name, entries in names.items()
    }
    for name, size in MMSYSTEM_STACK_BYTES.items():
        known = win16.PURGE.setdefault(("MMSYSTEM", name), size)
        if known != size:
            raise ValueError(f"Conflicting Win16 stack size for MMSYSTEM.{name}")


def tool_main(main, argv):
    previous = sys.argv
    try:
        sys.argv = argv
        return main()
    finally:
        sys.argv = previous


def lift(toolkit, area, inputs):
    import gen_win16_stubs
    import ne_link
    import patch_borland_eh

    def run_lift_tool(argv, **options):
        # Keep the original generators. Only the Win16 stub generator needs
        # this process so it can use the same ordinal and stack metadata.
        if Path(argv[1]).name == "gen_win16_stubs.py":
            return subprocess.CompletedProcess(argv, tool_main(gen_win16_stubs.main, argv[1:]))
        return subprocess.run(argv, **options)

    work = str(area / "work")
    modules = [str(path) for path in inputs]
    ne_link.subprocess = SimpleNamespace(run=run_lift_tool)
    status = tool_main(
        ne_link.main,
        ["ne_link.py", "--work", work, "--shims", str(toolkit / "runtime/win16/host"), *modules],
    )
    if status:
        return status
    tool_main(patch_borland_eh.main, ["patch_borland_eh.py", "--work", work, *modules])
    print(f"Oddballz C sources and relocated memory image: {work}")
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--disc", type=Path, required=True, help="read-only original Oddballz 1.0 disc directory")
    parser.add_argument("--pcrecomp", type=Path, required=True, help="existing pcrecomp checkout")
    parser.add_argument("--win16-imports", type=Path, required=True, help="existing Catz Win16 ordinal map")
    parser.add_argument("--stage-media", action="store_true", help="stage original art, eggs and music in the private game directory")
    parser.add_argument("--combined-disc", type=Path, help="original 1997 combined Petz MDF for the supplemental state table")
    args = parser.parse_args()

    sys.dont_write_bytecode = True
    os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
    toolkit = args.pcrecomp.resolve(strict=True)
    disc = args.disc.resolve(strict=True)
    area = build_area(toolkit, disc)
    sys.path[:0] = [str(toolkit / "tools" / folder) for folder in ("assets", "ne", "lift")]
    extend_imports(args.win16_imports.resolve(strict=True))
    inputs = stage_modules(disc, area)
    if args.stage_media:
        stage_media(disc, area / "game")
    if args.combined_disc:
        stage_older_state_table(args.combined_disc.resolve(strict=True), area / "game")
    return lift(toolkit, area, inputs)


if __name__ == "__main__":
    sys.exit(main())
