"""Map existing Petz 5 assets to their original installer directories."""

import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path, PureWindowsPath
from struct import unpack_from
import tomllib


GROUP_DIRS = {
    "Songz File Group": "Resource/Songz",
    "Templates File Group": "Templates",
    "Toyz File Group": "Resource/Toyz",
    "Catz File Group": "Resource/Catz",
    "Catz Static Resources": "Resource",
    "Dogz File Group": "Resource/Dogz",
    "Dogz Static Resources": "Resource",
    "Area File Group": "Resource/Area",
    "Main Program Files": "",
    "Playscene Editor Files": "Art/Sprites/Area/Editor/Sounds",
    "Shared Static Resources": "Resource",
    "Web Fun Pack Files": "Web Fun Pack",
    "Clothes File Group": "Resource/Clothes",
    "Plugin Files": "PetzPlayer",
    "Skinz File Group": "Skinz",
    "Wallpaper File Group": "Resource/Wallpaper",
}
CODE_SUFFIXES = {".cat", ".clo", ".dog", ".env", ".toy"}
DATA_SUFFIXES = {
    ".bmp", ".pal", ".txt", ".wav", ".dll", ".psd", ".gif", ".jpg", ".jpeg", ".htm",
    ".html", ".css", ".js", ".cnt", ".hlp",
} | CODE_SUFFIXES


def installer_files(header):
    def u32(offset):
        return unpack_from("<I", header, offset)[0]

    def name(offset):
        return header[offset:header.index(b"\0", offset)].decode("cp1252")

    if (u32(0), u32(4)) != (0x28635349, 0x01007000):
        raise SystemExit("Expected the supplied Petz 5 InstallShield v7 header.")
    cab = u32(12)
    table = cab + u32(cab + 0x0c)
    dir_count, file_count = u32(cab + 0x1c), u32(cab + 0x28)
    files = table + u32(cab + 0x2c)
    if files + file_count * 0x57 > len(header):
        raise SystemExit("The installer file table is truncated.")
    directories = [PureWindowsPath(name(table + u32(table + 4 * i))) for i in range(dir_count)]
    group_by_index = {}
    visited = set()
    for slot in range(71):
        offset = u32(cab + 0x3e + slot * 4)
        while offset and offset not in visited:
            visited.add(offset)
            _, descriptor, offset = unpack_from("<III", header, cab + offset)
            title = name(cab + u32(cab + descriptor))
            first, last = unpack_from("<ii", header, cab + descriptor + 0x16)
            if title in GROUP_DIRS and 0 <= first <= last < file_count:
                for i in range(first, last + 1):
                    group_by_index[i] = title

    for i, group in group_by_index.items():
        info = files + i * 0x57
        name_offset, dir_index = unpack_from("<IH", header, info + 58)
        if not name_offset or dir_index >= dir_count:
            continue
        basename = name(table + name_offset)
        suffix = PureWindowsPath(basename).suffix.lower()
        if suffix not in DATA_SUFFIXES:
            continue
        directory = directories[dir_index]
        if directory.anchor or ".." in directory.parts or PureWindowsPath(basename).name != basename:
            raise SystemExit("An installer path escaped the game directory.")
        size = unpack_from("<Q", header, info + 2)[0]
        yield group, directory, basename, suffix, size, header[info + 26:info + 42]


def rebased_modules(path, upstream):
    fragment = tomllib.loads(path.read_text(encoding="utf-8"))
    modules = {}
    for module in fragment["modules"]["aux"].values():
        rebased = (upstream / module["path"]).resolve()
        if hashlib.sha256(rebased.read_bytes()).hexdigest() != module["sha256"]:
            raise SystemExit(f"Rebased module digest failed: {rebased.name}.")
        modules[module["name"].lower()] = rebased
    return modules


def map_assets(header, extracted, rebased):
    by_name_and_size = defaultdict(list)
    for file in extracted.rglob("*"):
        if file.is_file() and file.resolve().is_relative_to(extracted):
            by_name_and_size[(file.name.lower(), file.stat().st_size)].append(file)
    hashes = {}
    matched, missing = {}, []
    for group, directory, basename, suffix, size, expected in installer_files(header):
        options = by_name_and_size[(basename.lower(), size)]
        for file in options:
            if file not in hashes:
                hashes[file] = hashlib.md5(file.read_bytes(), usedforsecurity=False).digest()
            if hashes[file] == expected:
                break
        else:
            missing.append({"group": group, "file": basename})
            continue
        destination = "/".join(part for part in (GROUP_DIRS[group], *directory.parts, basename) if part)
        code = suffix in CODE_SUFFIXES
        module = rebased.get(basename.lower()) if code and group != "Plugin Files" else None
        source = module or file
        matched[destination.lower()] = {
            "path": destination, "source": source.as_posix(), "size": source.stat().st_size,
            "group": group, "code": code, "translated": module is not None,
        }
    return list(matched.values()), missing


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--header", required=True, type=Path)
    parser.add_argument("--extracted", required=True, type=Path)
    parser.add_argument("--modules", required=True, type=Path)
    parser.add_argument("--upstream", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()

    compiled = rebased_modules(args.modules, args.upstream.resolve())
    files, missing = map_assets(args.header.read_bytes(), args.extracted.resolve(), compiled)
    args.out.write_text(json.dumps({"files": files, "missing": missing}, indent=2) + "\n",
                        encoding="utf-8")
    print(f"Mapped {len(files)} exact installer files; {len(missing)} unavailable from this extraction.")


if __name__ == "__main__":
    main()
