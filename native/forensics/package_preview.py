"""Build one unsigned portable Windows CLI preview and verify its exact contents."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
EXE = "inta-forensics.exe"
TARGET = "x86_64-pc-windows-msvc"


def need(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def command(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True, timeout=120).strip()


def notices():
    dependencies = json.loads(command("cargo", "+1.99.1", "metadata",
                                      "--locked", "--offline", "--format-version", "1",
                                      "--filter-platform", TARGET))
    assets, registry = {}, {}
    for entry in dependencies["packages"]:
        if entry["source"] is None:
            continue
        name = entry["name"] + "-" + entry["version"]
        need(entry["source"].startswith("registry+") and entry["license"]
             and re.fullmatch(r"[0-9A-Za-z_.+\-]+", name), "Unexpected dependency metadata")
        root = Path(entry["manifest_path"]).parent
        licenses = sorted(p for p in root.iterdir() if p.is_file()
                          and p.name.upper().startswith(("LICENSE", "COPYING", "NOTICE")))
        need(licenses, f"Missing license texts for {name}")
        registry[name] = {"license": entry["license"], "files": [p.name for p in licenses]}
        for path in licenses:
            assets[f"notices/crates/{name}/{path.name}"] = path.read_bytes()
    assets["notices/registry.json"] = (json.dumps(registry, sort_keys=True, indent=2) + "\n").encode()
    rust = Path(command("rustc", "+1.99.1", "--print", "sysroot")) / "share/doc/rust"
    assets["notices/rust/COPYRIGHT-library.html"] = (rust / "COPYRIGHT-library.html").read_bytes()
    texts = sorted((rust / "licenses").glob("*.txt"))
    need(texts, "Rust standard library license documentation is missing")
    for path in texts:
        assets[f"notices/rust/{path.name}"] = path.read_bytes()
    return assets


def bundle(binary, docs, dependency_notices, revision):
    need(re.fullmatch(r"[0-9a-f]{40}", revision), "Expected exact Git revision")
    need(len(binary) >= 64 and binary[:2] == b"MZ", "Expected a Windows executable")
    offset = int.from_bytes(binary[60:64], "little")
    need(64 <= offset and binary[offset:offset + 6] == b"PE\0\0\x64\x86"
         and binary[offset + 24:offset + 26] == b"\x0b\x02", "Expected a Windows x64 executable")
    files = {EXE: binary, "README.md": docs, **dependency_notices}
    manifest = {
        "schema": 1, "target": TARGET, "source_revision": revision,
        "status": "unsigned-ci-preview", "vendor_exiftool_bundled": False,
        "files": {p: {"sha256": sha(body), "bytes": len(body)} for p, body in files.items()},
    }
    files["manifest.json"] = (json.dumps(manifest, sort_keys=True, indent=2) + "\n").encode()
    content = io.BytesIO()
    with zipfile.ZipFile(content, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as saved:
        for path, body in sorted(files.items()):
            info = zipfile.ZipInfo(path, (1980, 1, 1, 0, 0, 0))
            saved.writestr(info, body, compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
    return content.getvalue(), files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exe", type=Path)
    parser.add_argument("vendor_zip", type=Path)
    parser.add_argument("output_dir", type=Path)
    args = parser.parse_args()
    need(sys.platform == "win32" and struct.calcsize("P") == 8, "An x64 Windows runner is required")
    revision = command("git", "rev-parse", "HEAD")
    need(not command("git", "status", "--porcelain", "--untracked-files=no"), "Tracked source differs from checkout")
    data, files = bundle(args.exe.read_bytes(), (ROOT / "README.md").read_bytes(), notices(), revision)
    fixture = ROOT.parents[1] / "tests/verify_windows_exiftool_fixture.py"
    with tempfile.TemporaryDirectory(prefix="inta-forensics-extracted-") as scratch:
        with zipfile.ZipFile(io.BytesIO(data)) as saved:
            need(len(saved.namelist()) == len(files) and set(saved.namelist()) == set(files),
                 "Package entries are inconsistent")
            for name, expected in files.items():
                need(saved.read(name) == expected, "Package entry bytes differ")
            saved.extract(EXE, scratch)
        evidence = subprocess.check_output(
            [sys.executable, "-B", str(fixture), str(args.vendor_zip.resolve(strict=True)),
             str(Path(scratch) / EXE)], text=True, timeout=150,
        )
    result = json.loads(evidence)
    need(result.get("native_windows_x64_adapter_exercised") is True
         and result.get("exact_native_image_projection") is True
         and result.get("native_windows_png_projection") is True, "Extracted CLI was not exercised")
    result.update(source_revision=revision, archive_sha256=sha(data), archive_entries=len(files),
                  unsigned=True, vendor_exiftool_bundled=False)
    stage_parent = Path(tempfile.mkdtemp(prefix=".inta-forensics-", dir=args.output_dir.parent))
    try:
        stage = stage_parent / "complete"
        stage.mkdir()
        archive = stage / "INTA-Forensics-Windows-x64.zip"
        archive.write_bytes(data)
        (stage / "SHA256SUMS").write_text(f"{sha(data)}  {archive.name}\n", encoding="ascii")
        (stage / "evidence.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        # On Windows rename fails if the requested destination already exists.
        stage.rename(args.output_dir)
    finally:
        try:
            shutil.rmtree(stage_parent)
        except OSError:
            print("Could not clean up the temporary preview staging directory.", file=sys.stderr)
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
