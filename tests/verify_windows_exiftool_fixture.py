"""Qualify a pinned Windows vendor ZIP and optionally the extracted INTA adapter."""
import base64
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import stat
import struct
import subprocess
import sys
import tempfile
import zipfile
import zlib

VERSION = "13.64"
PACKAGE_SHA = "72c29c44d1e860eebcaefa71692d979af9858fe9a6d7d791a5e7f1dac77804af"
ROOT = "exiftool-13.64_64"
OWNER = "SYNTHETIC_PRIVATE_OWNER"
SERIAL = "SYNTHETIC_PRIVATE_SERIAL"
# Authored 16x16 solid-color JPEG; no external media or case information.
CLEAN_JPEG = base64.b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIs"
    "IxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy"
    "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAA"
    "AAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAk"
    "M2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKT"
    "lJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QA"
    "HwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdh"
    "cRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hp"
    "anN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk"
    "5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDgaKKK+hPnz//Z"
)

OPTIONS = ("-config", "", "-j", "-n", "-a", "-G1:4", "-s")
SUMMARY_TAGS = ("-FileType", "-ImageWidth", "-ImageHeight", "-Orientation", "-Error", "-Warning")
PRIVACY_TAGS = ("-Artist", "-GPSLatitude", "-GPSLongitude", "-SerialNumber")


def need(condition, message):
    if not condition:
        raise ValueError(message)


def unique_keys(pairs):
    result = {}
    for k, v in pairs:
        need(k not in result, "Duplicate qualified JSON field")
        result[k] = v
    return result


def tagged_jpeg():
    """Author EXIF and XMP segments directly; no metadata-writing command is called."""
    def marker(payload):
        return b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload

    artist = OWNER.encode("ascii") + b"\0"
    ifd = (struct.pack("<H", 2)
           + struct.pack("<HHI", 0x0112, 3, 1) + struct.pack("<HH", 1, 0)
           + struct.pack("<HHII", 0x013B, 2, len(artist), 38)
           + struct.pack("<I", 0))
    exif = b"Exif\0\0II" + struct.pack("<HI", 42, 8) + ifd + artist
    xmp = f'''<x:xmpmeta xmlns:x="adobe:ns:meta/">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about=""
 xmlns:tiff="http://ns.adobe.com/tiff/1.0/"
 xmlns:exif="http://ns.adobe.com/exif/1.0/"
 xmlns:aux="http://ns.adobe.com/exif/1.0/aux/"
 tiff:Orientation="6" exif:GPSLatitude="42,7.8N"
 exif:GPSLongitude="108,27.6W" aux:SerialNumber="{SERIAL}"/>
</rdf:RDF></x:xmpmeta>'''.encode("ascii")
    return CLEAN_JPEG[:2] + marker(exif) + marker(b"http://ns.adobe.com/xap/1.0/\0" + xmp) + CLEAN_JPEG[2:]


def backend_run(tool, env, cwd, arguments, payload=None):
    # The approved file, version, and arguments are fixed by the test, not a user tool.
    process = subprocess.run(
        [str(tool), *arguments], cwd=cwd, env=env, input=payload,
        capture_output=True, timeout=20, check=False,
    )
    need(process.returncode == 0 and not process.stderr and len(process.stdout) <= 16384,
         "The fixed ExifTool fixture command did not complete cleanly")
    return process.stdout


def projection(data):
    rows = json.loads(data, object_pairs_hook=unique_keys)
    need(isinstance(rows, list) and len(rows) == 1 and isinstance(rows[0], dict), "Expected one fixture report")
    row = rows[0]
    need(row.get("SourceFile") == "-", "Fixture must be received on stdin")
    need(not any(k.rsplit(":", 1)[-1] in {"Error", "Warning"} for k in row), "Image warning or error")
    return row


def check_fixture(tool, env, run_directory):
    case = run_directory / "synthetic intake - 雪"
    case.mkdir()
    source = case / "sample image - café.jpg"
    payload = tagged_jpeg()
    source.write_bytes(payload)
    original = source.stat()
    # A normal config search would violate the test. Never pass this config to the child.
    (run_directory / ".ExifTool_config").write_text('die "AMBIENT_CONFIG_LOADED";\n', encoding="ascii")

    # Read the original once in the harness. The vendor receives only these bytes
    # and never the original path. This does NOT qualify ExifTool's path argument handling.
    actual_payload = source.read_bytes()
    need(hashlib.sha256(actual_payload).digest() == hashlib.sha256(payload).digest(), "Fixture bytes changed before probe")
    private_raw = projection(backend_run(tool, env, run_directory, (*OPTIONS, *PRIVACY_TAGS, "-"), actual_payload))
    need(OWNER in private_raw.values() and SERIAL in private_raw.values(), "Private marker fixture did not load")
    gps = {key.rsplit(":", 1)[-1]: value for key, value in private_raw.items()}
    need(abs(gps.get("GPSLatitude", 0) - 42.13) < 1e-6 and abs(gps.get("GPSLongitude", 0) + 108.46) < 1e-6,
         "GPS marker fixture did not load")

    shareable_raw = projection(backend_run(tool, env, run_directory, (*OPTIONS, *SUMMARY_TAGS, "-"), actual_payload))
    need((shareable_raw.get("File:FileType"), shareable_raw.get("File:ImageWidth"), shareable_raw.get("File:ImageHeight"))
         == ("JPEG", 16, 16), "Wrong image structure")
    need(len(shareable_raw) == 6, "Unexpected fields in fixed image summary")
    need(shareable_raw.get("IFD0:Orientation") == 1 and shareable_raw.get("XMP-tiff:Copy1:Orientation") == 6,
         "Grouped duplicate orientation tags were lost")
    need(not any(k.rsplit(":", 1)[-1] in {"Artist", "GPSLatitude", "GPSLongitude", "SerialNumber", "FileName", "Directory"}
                 for k in shareable_raw), "Fixed probe returned a private tag")
    need(OWNER not in shareable_raw.values() and SERIAL not in shareable_raw.values(), "Private marker escaped filtering")
    after = source.stat()
    need(after.st_size == original.st_size and after.st_mtime_ns == original.st_mtime_ns
         and source.read_bytes() == payload, "Read-only fixture bytes or modification time changed")
    need(list(case.iterdir()) == [source], "The fixed probe created an unexpected sidecar")
    return {
        "unicode_spaced_case_path_read_by_harness": True,
        "vendor_received_bytes_not_source_path": True,
        "grouped_duplicate_orientation": True,
        "sensitive_fields_omitted": True,
        "source_bytes_and_modification_time_unchanged": True,
    }


def stage_vendor(archive, output):
    need(archive.is_file() and 0 < archive.stat().st_size <= 16 * 1024 * 1024, "Unexpected vendor ZIP size")
    with archive.open("rb") as stream:
        need(hashlib.file_digest(stream, "sha256").hexdigest() == PACKAGE_SHA, "Vendor ZIP SHA-256 mismatch")
        stream.seek(0)
        with zipfile.ZipFile(stream) as saved:
            files = saved.infolist()
            need(len(files) <= 4096 and sum(row.file_size for row in files) <= 96 * 1024 * 1024,
                 "Unexpected vendor ZIP expansion")
            windows_paths = set()
            for row in files:
                name = row.filename
                path = PurePosixPath(name)
                need(path.parts and path.parts[0] == ROOT and not path.is_absolute()
                     and not any(p in (".", "..") or ":" in p or "\\" in p for p in name.split("/"))
                     and not stat.S_ISLNK(row.external_attr >> 16), "Unexpected vendor ZIP path")
                folded = tuple(part.rstrip(" .").casefold() for part in path.parts)
                need(all(folded) and folded not in windows_paths,
                     "Vendor ZIP contains destinations that alias on Windows")
                windows_paths.add(folded)
            saved.extractall(output)
    folder = output / ROOT
    launcher = folder / "exiftool(-k).exe"
    need(launcher.is_file() and (folder / "exiftool_files").is_dir(), "Vendor executable and adjacent runtime are required")
    # Confirm a 64-bit Windows executable before running any local process.
    with launcher.open("rb") as stream:
        header = stream.read(64)
        need(len(header) == 64 and header[:2] == b"MZ", "Invalid Win32 DOS header")
        offset = int.from_bytes(header[60:64], "little")
        need(64 <= offset <= 1024 * 1024, "Invalid Win32 PE pointer")
        stream.seek(offset)
        need(stream.read(6) == b"PE\0\0\x64\x86", "Vendor entry is not AMD64 PE")
    tool = launcher.rename(folder / "exiftool.exe")
    return tool


def synthetic_png():
    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data
                + struct.pack(">I", zlib.crc32(tag + data)))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", 3, 1, 8, 2, 0, 0, 0))
            + chunk(b"tEXt", b"Comment\0" + OWNER.encode())
            + chunk(b"IDAT", zlib.compress(b"\0" + b"\x01\x02\x03" * 3))
            + chunk(b"IEND", b""))


def check_adapter(adapter, tool, env, root):
    work = root / "adapter-work"
    work.mkdir()
    pin = hashlib.sha256(tool.read_bytes()).hexdigest()
    payload = tagged_jpeg()

    def invoke(digest, data):
        return subprocess.run(
            [str(adapter), "read-image-stdin", str(tool), digest, str(work)],
            env=env, cwd=root, input=data, capture_output=True, timeout=24,
        )

    actual = invoke(pin, payload)
    need(actual.returncode == 0 and not actual.stderr, "Native Windows adapter declined the reviewed fixture")
    report = json.loads(actual.stdout, object_pairs_hook=unique_keys)
    need(report.keys() == {"schema", "scope", "imageType", "tags"}
         and report["schema"] == 1 and report["scope"] == "shareable-image-structure"
         and report["imageType"] == "JPEG", "Unexpected native report envelope")
    tags = {(row["group"], row["copy"], row["tag"]): row["value"] for row in report["tags"]}
    need(tags[("File", None, "ImageWidth")] == tags[("File", None, "ImageHeight")] == 16
         and tags[("IFD0", None, "Orientation")] == 1
         and tags[("XMP-tiff", 1, "Orientation")] == 6,
         "Native image facts or duplicate orientations were lost")
    need(not any(value.encode() in actual.stdout for value in (OWNER, SERIAL, "GPS", "SourceFile", str(root))),
         "Native projection disclosed a private value")
    png = invoke(pin, synthetic_png())
    need(png.returncode == 0 and not png.stderr, "Native Windows adapter declined a PNG fixture")
    png_report = json.loads(png.stdout, object_pairs_hook=unique_keys)
    png_tags = {(row["group"], row["copy"], row["tag"]): row["value"] for row in png_report["tags"]}
    need(png_report["imageType"] == "PNG" and png_tags[("PNG", None, "ImageWidth")] == 3
         and png_tags[("PNG", None, "ImageHeight")] == 1 and png_tags[("PNG", None, "BitDepth")] == 8
         and OWNER.encode() not in png.stdout and b"Comment" not in png.stdout, "Native PNG scope mismatch")
    for rejected in [invoke("0" * 64, payload), invoke(pin, b"not an image")]:
        need(rejected.returncode == 2 and not rejected.stdout, "Rejected input returned native report bytes")
    cli = Path(__file__).resolve().parents[1] / "scripts/cli-anything-inta.py"
    adapter_pin = hashlib.sha256(adapter.read_bytes()).hexdigest()
    source = root / "sample image - café.jpg"
    source.write_bytes(payload)
    original = source.stat()
    wrapper_base = [
        sys.executable, "-B", str(cli), "forensics-image-structure",
        "--adapter-binary", str(adapter), "--exiftool-binary", str(tool),
        "--exiftool-sha256", pin, "--work-dir", str(work), "--file", str(source),
        "--adapter-sha256",
    ]
    wrapped = subprocess.run([*wrapper_base, adapter_pin], env=env, cwd=root,
                             capture_output=True, timeout=35)
    need(wrapped.returncode == 0 and not wrapped.stderr, "CLI bridge failed")
    through_cli = json.loads(wrapped.stdout, object_pairs_hook=unique_keys)
    need(through_cli == {**report, "operation": "forensics-image-structure", "status": "ready", "readOnly": True},
         "CLI bridge changed native numeric report")
    unloaded = subprocess.run([*wrapper_base, "0" * 64], env=env, cwd=root,
                                capture_output=True, timeout=10)
    need(unloaded.returncode == 2 and not unloaded.stderr
         and json.loads(unloaded.stdout) == {"operation": "forensics-image-structure", "status": "refused"},
         "CLI bridge accepted the wrong binary pin")
    need(source.stat().st_size == original.st_size and source.stat().st_mtime_ns == original.st_mtime_ns
         and source.read_bytes() == payload and str(source).encode() not in wrapped.stdout,
         "CLI bridge modified the selected input or disclosed its path")
    return {"native_windows_x64_adapter_exercised": True, "exact_native_image_projection": True,
            "native_windows_png_projection": True, "native_cli_anything_bridge_exercised": True}


def qualify(archive, adapter=None):
    need(sys.platform == "win32" and struct.calcsize("P") == 8, "An x64 Windows runner is required")
    with tempfile.TemporaryDirectory(prefix="inta-exiftool-win-fixture-") as temporary:
        directory = Path(temporary)
        tool = stage_vendor(archive, directory / "vendor")
        local_temp = directory / "process-temp"
        local_temp.mkdir()
        run_directory = directory / "probe"
        run_directory.mkdir()
        system = Path(os.environ["SystemRoot"]).resolve(strict=True)
        env = {"SystemRoot": str(system), "WINDIR": str(system),
               "PATH": str(system / "System32"), "TMP": str(local_temp), "TEMP": str(local_temp)}
        need(backend_run(tool, env, run_directory, ("-config", "", "-ver")).strip() == VERSION.encode("ascii"),
             "Unexpected Win32 vendor version")
        return {
            "evidence": "vendor-win32-x64-synthetic-jpeg-fixture",
            "expected_vendor_zip_sha256_verified": PACKAGE_SHA,
            "exiftool_version": VERSION,
            **check_fixture(tool, env, run_directory),
            **(check_adapter(adapter.resolve(strict=True), tool, env, directory) if adapter else {}),
            "device_or_rescue_or_catalog_acceptance": False,
        }


if __name__ == "__main__":
    try:
        need(len(sys.argv) in (2, 3), "Usage: verify_windows_exiftool_fixture.py VENDOR_ZIP [INTA_EXE]")
        adapter = Path(sys.argv[2]) if len(sys.argv) == 3 else None
        print(json.dumps(qualify(Path(sys.argv[1]), adapter), sort_keys=True))
    except (ValueError, OSError, KeyError, subprocess.SubprocessError, zipfile.BadZipFile) as error:
        # Unknown platform/process errors may contain a local path; never echo them.
        print(str(error) if type(error) is ValueError else "Win32 fixture failed", file=sys.stderr)
        sys.exit(1)
