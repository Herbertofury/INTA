#!/usr/bin/env python3
"""Check a candidate image's packaged report action from the ordinary live account."""
import hashlib
import json
import os
import pwd
import stat
import subprocess
import tempfile
from pathlib import Path

SEED = Path("/run/inta-image-fixture")
ADAPTER = Path("/usr/lib/inta/inta-forensics")
CLI = Path("/usr/share/inta/cli-anything-inta.py")
EXIF = Path("/usr/bin/exiftool")
# These names and dimensions belong exclusively to the deterministic smoke seed.
IMAGES = (
    ("seed.jpg", "JPEG", "File", {"BitsPerSample": 8, "ColorComponents": 3, "ImageHeight": 16, "ImageWidth": 16}),
    ("seed.png", "PNG", "PNG", {"BitDepth": 8, "ColorType": 2, "ImageHeight": 2, "ImageWidth": 3}),
)
FIELDS = {"operation", "status", "readOnly", "schema", "scope", "imageType", "tags"}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def identity(path):
    info = path.stat()
    return info.st_uid, info.st_ino, info.st_size, info.st_atime_ns, info.st_mtime_ns, info.st_ctime_ns, info.st_mode


def read_json(raw):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, "Duplicate JSON property")
            result[key] = value
        return result
    return json.loads(raw, object_pairs_hook=unique)


def main():
    uid = os.geteuid()
    require(uid != 0 and pwd.getpwuid(uid).pw_name == "inta", "Run as the ordinary INTA live user")
    require(SEED.is_mount() and os.statvfs(SEED).f_flag & os.ST_RDONLY, "Fixture mount must be read-only")
    for path in ADAPTER, CLI, EXIF:
        metadata = path.lstat()
        require(stat.S_ISREG(metadata.st_mode) and metadata.st_uid == 0 and not metadata.st_mode & 0o022,
                "The candidate must supply an immutable packaged entry point")
    pins = sha(ADAPTER), sha(EXIF)
    version = subprocess.check_output(["/usr/bin/dpkg-query", "-W", "-f=${Version}", "libimage-exiftool-perl"],
                                      env={"LC_ALL": "C"}, text=True, timeout=5).strip()
    require(version and len(version) <= 64, "Missing Debian package provenance")
    with tempfile.TemporaryDirectory(prefix="inta-image-case-") as work:
        case = Path(work)
        require(case.stat().st_uid == uid, "Case is not owned by the live user")
        for name, kind, group, facts in IMAGES:
            source = SEED / name
            source_key, source_sha = identity(source), sha(source)
            selected = case / name
            selected.write_bytes(source.read_bytes())
            os.chmod(selected, 0o600)
            require(selected.stat().st_uid == uid, "Case copy is not owned by the live user")
            # Hashing can change access time; capture the baseline after the setup reads.
            require(sha(selected) == source_sha, "Case copy differs from the synthetic source")
            before = identity(selected)
            args = ["/usr/bin/python3", "-B", str(CLI), "forensics-image-structure", "--adapter-binary",
                    str(ADAPTER), "--adapter-sha256", pins[0], "--exiftool-binary", str(EXIF),
                    "--exiftool-sha256", pins[1], "--case-dir", str(case), "--file", name]
            result = subprocess.run(args, capture_output=True, shell=False, env={"LC_ALL": "C"}, timeout=35)
            require(result.returncode == 0 and not result.stderr and len(result.stdout) <= 17000,
                    "Packaged CLI failed or emitted diagnostics")
            report = read_json(result.stdout)
            require(set(report) == FIELDS and report["imageType"] == kind and report["readOnly"] is True and
                    report["operation"] == "forensics-image-structure" and report["status"] == "ready" and
                    type(report["schema"]) is int and report["schema"] == 1 and
                    report["scope"] == "shareable-image-structure", "Report envelope differs")
            expected = [{"group": group, "copy": None, "tag": key, "value": value}
                        for key, value in facts.items()]
            require(report["tags"] == expected and all(type(t["value"]) is int for t in report["tags"]),
                    "Report contains missing or unexpected numeric facts")
            require(identity(selected) == before and sha(selected) == source_sha, "CLI changed the case copy")
            require(identity(source) == source_key and sha(source) == source_sha, "Read-only fixture changed")
            linked = case / "outside"
            linked.symlink_to(source)
            try:
                require(source.stat().st_uid != uid, "Negative fixture must not belong to the live account")
                for extra in (["--file", str(source)], ["--file", linked.name], ["--case-dir", str(SEED)]):
                    refused = subprocess.run(args + extra, capture_output=True, shell=False,
                                             env={"LC_ALL": "C"}, timeout=35)
                    require(refused.returncode == 2 and not refused.stderr and
                            read_json(refused.stdout) == {"operation": "forensics-image-structure", "status": "refused"},
                            "Case boundary or ownership was not enforced")
            finally:
                linked.unlink()
    print("INTA_IMAGE_GUEST_PASS " + json.dumps({"packageVersion": version, "adapterSha256": pins[0],
          "exifToolSha256": pins[1], "liveUser": "inta", "reports": ["JPEG", "PNG"], "unchanged": True}), flush=True)


if __name__ == "__main__":
    main()
