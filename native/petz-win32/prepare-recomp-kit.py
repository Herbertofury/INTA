"""Prepare the inspected Petz 5 image and content for the pinned recomp-kit."""

import argparse
import hashlib
import json
from pathlib import Path
import sys
import tomllib

from qualified_petz5 import SHA256, verify_executable


# Reviewed against the pinned PE's instruction boundaries and relocations.
NON_ENTRY_CANDIDATES = {
    0x498D00: "Second byte of the MOV at 0x498cff in the function at 0x498bf0.",
    0x498DC3: "Inside the relocated operand of the MOV at 0x498dc0.",
    0x4A9282: "Inside the relocated switch table based at 0x4a9280.",
    0x52F800: "Repeated 0x07 table bytes with no call, export, or relocation entry.",
    0x557602: "Inside the relocated switch table based at 0x557600.",
}
CORRECTED_ENDS = {0x498BF0: 0x498D70, 0x498DB0: 0x498DC7}
AUXILIARY_CODE_REVIEW = {
    "1756bbe4955a2a33cd550a6398c2d950657e5c070926c6deb891533746fb0598": {
        "entry_points": [0x1F907D5E],
        "non_entries": {
            0x1F907D61: "Inside the relocated IAT operand of the JMP thunk at 0x1f907d5e in Wild West.env.",
        },
    },
}


def prepare_config(executable, upstream, stage, listings, auxiliary):
    replacements = {
        'sha256 = "305a73d10205f11028b5554bf76eb2eb1be6e33b80ba1923fd1316fcd4cf4bdc"':
            f'sha256 = "{SHA256}"',
        'developer_exe = "original/pcgame/Petz 5.exe"':
            f'developer_exe = {json.dumps(executable.as_posix())}',
        'listings = "analysis/decompiled/Petz 5.exe"':
            f'listings = {json.dumps(listings.as_posix())}',
        'globals = "globals.toml"': f'globals = {json.dumps((upstream / "globals.toml").as_posix())}',
        'aux_file = "build/content/modules.toml"': 'aux_file = "auxiliary.toml"' if auxiliary else '',
        'native = { header = "native/catz5_overrides.h", sources = ["native/catz5_overrides.cpp"] }': '',
    }
    config = (upstream / "game.toml").read_text(encoding="utf-8")
    for original, replacement in replacements.items():
        if config.count(original) != 1:
            raise SystemExit(f"The pinned catz5-mac configuration changed: {original}")
        config = config.replace(original, replacement)
    (stage / "game.toml").write_text(config, encoding="utf-8")


def emit_listings(image, executable, catalog_path, listings, source_hash, non_entries, bounds):
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    if catalog["image_base"] != image.base or catalog["exe"] != executable.name:
        raise SystemExit(f"The function catalog does not describe {executable.name}.")
    catalog_entries = [row for row in catalog["functions"]
                       if row["entry_kind"] == "start" and row["address"] not in non_entries]
    starts = {entry["address"] for entry in catalog_entries}
    for address, name in image.iat_names.items():
        if name in {"exit", "_exit", "RaiseException"}:
            image.noreturn_callees.add(address)
    folder = listings / "functions"
    folder.mkdir(parents=True, exist_ok=True)
    index = ["address\tname\tbytes\tstatus\tmessage"]
    omitted = []
    for entry in catalog_entries:
        address = entry["address"]
        end = bounds.get(address, entry["end"])
        starts.remove(address)
        instructions = image.recover(address, starts, bounds=(address, end))
        starts.add(address)
        if not instructions:
            omitted.append(address)
            continue
        name = entry["name"]
        (folder / f"{address:08x}.asm").write_text(
            "\n".join(insn.raw for insn in instructions) + "\n", encoding="utf-8")
        index.append(f"{address:08x}\t{name}\t{end - address}\tstatic\t")
    (listings / "functions.tsv").write_text("\n".join(index) + "\n", encoding="utf-8")
    (listings / "listing-evidence.json").write_text(json.dumps({
        "executable_sha256": source_hash,
        "catalog_statistics": catalog["stats"],
        "listings_emitted": len(index) - 1,
        "omitted_addresses": [f"{address:08x}" for address in omitted],
        "rejected_non_entries": {f"{key:08x}": reason for key, reason in non_entries.items()},
        "bytes_from_original_pe": True,
    }, indent=2) + "\n", encoding="utf-8")
    print(f"{executable.name}: {len(index) - 1} listings, {len(omitted)} omitted by bounded decoding.")


def prepare_auxiliary(fragment, upstream, stage, image_class):
    layout = tomllib.loads(fragment.read_text(encoding="utf-8"))
    modules = layout["modules"]["aux"]
    limit = layout["game"]["guest_size"]
    if limit < max(0x10000000, *(module["base"] + module["size"] for module in modules.values())):
        raise SystemExit("The auxiliary module range exceeds the original edition arena.")
    index = ["[game]", f"guest_size = 0x{limit:x}", ""]
    for key, module in modules.items():
        path = upstream / module["path"]
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != module["sha256"]:
            raise SystemExit(f"Rebased content digest failed: {path.name}.")
        image = image_class(str(path))
        if (image.base, image.size) != (module["base"], module["size"]):
            raise SystemExit(f"Rebased content image range failed: {path.name}.")
        listings = stage / "aux-listings" / key
        review = AUXILIARY_CODE_REVIEW.get(digest, {})
        emit_listings(image, path, path.with_name(path.name + ".functions.json"),
                      listings, digest, review.get("non_entries", {}), {})
        index.append(f"[modules.aux.{key}]")
        values = {**module, "path": path.as_posix(), "listings": listings.as_posix()}
        if review:
            values["entry_points"] = [*module.get("entry_points", []), *review["entry_points"]]
        for field, value in values.items():
            index.append(f"{field} = {json.dumps(value)}")
        index.append("")
    (stage / "auxiliary.toml").write_text("\n".join(index) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--executable", required=True, type=Path)
    parser.add_argument("--upstream", required=True, type=Path)
    main_source = parser.add_mutually_exclusive_group(required=True)
    main_source.add_argument("--catalog", type=Path)
    main_source.add_argument("--reuse-listings", type=Path)
    parser.add_argument("--aux-fragment", type=Path)
    parser.add_argument("--stage", required=True, type=Path)
    args = parser.parse_args()
    executable, upstream = args.executable.resolve(), args.upstream.resolve()
    verify_executable(executable)
    sys.path.insert(0, str(upstream / "kit" / "tools" / "recomp"))
    from translate import Image

    stage = args.stage.resolve()
    stage.mkdir(parents=True, exist_ok=True)
    listings = args.reuse_listings.resolve() if args.reuse_listings else stage / "listings"
    if args.catalog:
        emit_listings(Image(str(executable)), executable, args.catalog, listings,
                      SHA256, NON_ENTRY_CANDIDATES, CORRECTED_ENDS)
    elif not (listings / "functions.tsv").is_file():
        raise SystemExit("The reused main-image listings are missing.")
    if args.aux_fragment:
        prepare_auxiliary(args.aux_fragment, upstream, stage, Image)
    prepare_config(executable, upstream, stage, listings, bool(args.aux_fragment))


if __name__ == "__main__":
    main()
