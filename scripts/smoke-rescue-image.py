#!/usr/bin/env python3
"""Boot a pinned Rescue candidate with no network and check its packaged image report."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
LABEL = "INTAIMAGE"
MARKER = "INTA_IMAGE_GUEST_PASS "
PINS = {
    "seed.jpg": "768c3bda56aca9ad21e406132608c55191185de96887496f4ed1bffe4f82281e",
    "seed.png": "ac8231bb7714f43bfd2d41743d4cd5c8883d00cfd9b4ea867aed32e66799093d",
}
# Same authored fixtures as the native forensics qualification.
SEEDS = {
    "seed.jpg": (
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
    ),
    "seed.png": (
        "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP4b6AAQQxwFgBT0gfbXJpGNgAAAABJ"
        "RU5ErkJggg=="
    ),
}
START = """#!/bin/bash
set -euo pipefail
exec >/dev/ttyS0 2>&1
echo INTA_IMAGE_FIXTURE_START
systemctl start live-config.service
echo INTA_IMAGE_FIXTURE_LIVE_CONFIG_READY
runuser -u inta -- /usr/bin/python3 -B /run/inta-image-fixture/test.py
"""


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def receipt(serial):
    records = [row[len(MARKER):] for row in serial.splitlines() if row.startswith(MARKER)]
    if len(records) != 1:
        raise ValueError("Expected exactly one guest receipt")
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("Duplicate guest receipt field")
            result[key] = value
        return result
    r = json.loads(records[0], object_pairs_hook=unique)
    if type(r) is not dict:
        raise ValueError("Expected a guest receipt object")
    if (set(r) != {"packageVersion", "adapterSha256", "exifToolSha256", "liveUser", "reports", "unchanged"}
            or not isinstance(r["packageVersion"], str) or not re.fullmatch(r"[0-9][A-Za-z0-9.+:~\-]{0,63}", r["packageVersion"])
            or not all(isinstance(r[k], str) and re.fullmatch(r"[a-f0-9]{64}", r[k]) for k in ("adapterSha256", "exifToolSha256"))
            or r["liveUser"] != "inta" or r["reports"] != ["JPEG", "PNG"] or r["unchanged"] is not True):
        raise ValueError("Guest receipt scope or provenance is invalid")
    return r


def host(image, expected, out):
    image = image.resolve(strict=True)
    if not image.is_file() or not re.fullmatch(r"[a-f0-9]{64}", expected) or digest(image) != expected:
        raise ValueError("Select the exact pinned candidate ISO")
    out.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="inta-rescue-image-") as w:
        work = Path(w)
        if any(c in str(p) for p in (image, work, out) for c in ',\n\r"'):
            raise ValueError("Unsupported QEMU path")
        # Load only the existing source checkout harness to extract the ISO's kernel/initrd.
        boot_files = runpy.run_path(str(ROOT / "scripts/smoke-rescue-optics.py"))["boot_files"]
        boot_files(image, work)
        seed = work / "seed"
        seed.mkdir()
        shutil.copyfile(ROOT / "scripts/rescue-image-guest.py", seed / "test.py")
        for name, sha in PINS.items():
            source = base64.b64decode(SEEDS[name], validate=True)
            if hashlib.sha256(source).hexdigest() != sha:
                raise ValueError("Unexpected synthetic fixture")
            (seed / name).write_bytes(source)
        (seed / "start.sh").write_text(START, encoding="ascii")
        control = work / "case-fixture.iso"
        subprocess.run(["xorriso", "-as", "mkisofs", "-quiet", "-R", "-uid", "0", "-gid", "0", "-V", LABEL, "-o", control, seed],
                       check=True, timeout=30)
        control_sha = digest(control)
        serial = out / "guest-serial.log"
        cmdline = ("boot=live components username=inta hostname=inta quiet console=ttyS0 live-media=/dev/vda "
                   "systemd.mask=serial-getty@ttyS0.service "
                   "systemd.mount-extra=LABEL=INTAIMAGE:/run/inta-image-fixture:iso9660:ro "
                   'systemd.run="/bin/bash /run/inta-image-fixture/start.sh" systemd.run_success_action=poweroff '
                   "systemd.run_failure_action=poweroff")
        kvm = os.access("/dev/kvm", os.R_OK | os.W_OK)
        subprocess.run(["qemu-system-x86_64", "-machine", "q35,accel=" + ("kvm" if kvm else "tcg"),
                        "-cpu", "host" if kvm else "max", "-smp", "2", "-m", "3072", "-nic", "none",
                        "-display", "none", "-monitor", "none", "-no-reboot", "-serial", f"file:{serial}",
                        "-kernel", work / "kernel", "-initrd", work / "initrd", "-append", cmdline,
                        "-drive", f"if=virtio,format=raw,readonly=on,file={image}",
                        "-drive", f"if=virtio,format=raw,readonly=on,file={control}"],
                       check=True, timeout=300 if kvm else 650)
        if digest(image) != expected or digest(control) != control_sha:
            raise ValueError("Guest fixture or candidate image changed")
        if not serial.is_file() or serial.stat().st_size > 2 * 1024 * 1024:
            raise ValueError("Missing or excessive guest serial log")
        console = serial.read_text(errors="replace")
        try:
            evidence = receipt(console)
        except (ValueError, TypeError):
            # Only a disposable test guest and synthetic files are attached.
            # Escape terminal control bytes while retaining the exact failure.
            tail = "\n".join(console.splitlines()[-60:])
            print("Synthetic guest serial tail: " + json.dumps(tail[-8192:], ensure_ascii=True), flush=True)
            raise
        evidence.update(isoSha256=expected, fixtureIsoSha256=control_sha, fixtureFiles=PINS,
                        scope="direct-kernel-feature-only", networkDevices=0, writableGuestDisks=0)
        (out / "evidence.json").write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(evidence))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("iso", type=Path)
    p.add_argument("sha256")
    p.add_argument("new_output_directory", type=Path)
    a = p.parse_args()
    host(a.iso, a.sha256, a.new_output_directory.resolve())
