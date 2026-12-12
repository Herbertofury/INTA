#!/usr/bin/env python3
"""Download a verified INTA release and copy it onto an existing Ventoy volume."""
import argparse
import hashlib
import json
import os
import queue
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import urllib.parse
import urllib.request
import webbrowser
from contextlib import closing
from importlib.resources import files
from pathlib import Path

if __name__ == "__main__" and not __package__:
    from rescue_devices import candidates, selected_volume, writable_root
    from rescue_iso import verify_iso
else:
    from media.rescue_devices import candidates, selected_volume, writable_root
    from media.rescue_iso import verify_iso

REPO = "Herbertofury/INTA"
RELEASE_API = f"https://api.github.com/repos/{REPO}/releases/tags/"
ASSET_ROOT = f"https://github.com/{REPO}/releases/download/"
ISO = "inta-rescue-amd64.iso"
SUMS = "SHA256SUMS"
PARTS = ISO + ".parts.json"
CHANNEL_FILE = "rescue-download-channel.json"
HIREN_ISO = "HBCD_PE_x64_v2.0.0.iso"
HIREN_URL = "https://www.hirensbootcd.org/files/HBCD_PE_x64.iso"
HIREN_BYTES = 4_146_921_472
HIREN_SHA256 = "16403cdecbb4450452fca4eb6e3aecd3ca5299a430bbac0c31df2e68a990e07c"
WINPE_X64_ISO = "inta-winpe-amd64.iso"
BOOT_IMAGES = {
    "inta": (WINPE_X64_ISO,),
    "hiren": (HIREN_ISO,),
    "combined": (WINPE_X64_ISO, HIREN_ISO),
}
BOOT_ALIASES = {WINPE_X64_ISO: "INTA Rescue (Windows 11 PE)", HIREN_ISO: "Hiren's BootCD PE 2.0.0"}
MAX_MANIFEST = 1024 * 1024
MAX_PART = 1024 ** 3
MAX_IMAGE = 32 * 1024 ** 3


def expected_digest(data, filename=ISO):
    pattern = rf"([0-9a-f]{{64}}) [ *]{re.escape(filename)}"
    matches = [match.group(1) for line in data.splitlines()
               if (match := re.fullmatch(pattern, line))]
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one checksum for {filename}.")
    return matches[0]


def stream_verified(source, target, expected, expected_size=None, before_replace=None, progress=None):
    digest = hashlib.sha256()
    total = 0
    with tempfile.NamedTemporaryFile(dir=target.parent, prefix=".inta-", delete=False) as output:
        partial = Path(output.name)
        try:
            while chunk := source.read(1024 * 1024):
                total += len(chunk)
                if expected_size is not None and total > expected_size:
                    raise ValueError("The download exceeds the release asset size.")
                digest.update(chunk)
                output.write(chunk)
                if progress:
                    progress(total, expected_size)
            if digest.hexdigest() != expected or (expected_size is not None and total != expected_size):
                raise ValueError("Verification failed. Any previous ISO is intact.")
            output.flush()
            os.fsync(output.fileno())
            output.close()
            if before_replace:
                before_replace(partial)
            partial.replace(target)
        finally:
            if partial.exists():
                output.close()
                partial.unlink()


class ReleaseRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urllib.parse.urlsplit(newurl)
        hosts = {"github.com", "api.github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"}
        if url.scheme != "https" or url.hostname not in hosts or url.username or url.password or url.port not in (443, None):
            raise ValueError("Unexpected release download redirect.")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class HirenRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urllib.parse.urlsplit(newurl)
        hosts = {"www.hirensbootcd.org", "archive.hirensbootcd.org", "cdn.removed.us"}
        if (url.scheme != "https" or url.hostname not in hosts or url.username or url.password
                or url.port not in (443, None) or url.path.rsplit("/", 1)[-1] not in (HIREN_ISO, "HBCD_PE_x64.iso")):
            raise ValueError("The official Hiren download selected an unrecognized mirror. Import the ISO from the publisher's Download page.")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def unique_fields(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError(f"Duplicate JSON field {key}.")
        result[key] = value
    return result


def download_channel():
    media = Path(__file__).resolve().parent
    path = media / CHANNEL_FILE
    if not path.exists() and media.parts[-3:] == ("native", "workbench", "media"):
        path = media.parents[2] / "data" / CHANNEL_FILE
    with path.open("rb") as stream:
        content = stream.read(8193)
    if len(content) > 8192:
        raise ValueError("Rescue download channel exceeds 8 KiB.")
    channel = json.loads(content, object_pairs_hook=unique_fields)
    if (not isinstance(channel, dict) or type(channel.get("schemaVersion")) is not int
            or channel["schemaVersion"] != 1
            or not re.fullmatch(r"rescue-[0-9]{1,24}\.[0-9]{1,8}", str(channel.get("tag", "")))
            or not re.fullmatch(r"[a-f0-9]{64}", str(channel.get("sha256", "")))
            or channel.get("qualification") not in ("qualified", "historical-recovery")):
        raise ValueError("Invalid pinned Rescue download channel.")
    if channel["qualification"] == "historical-recovery" and (
        not isinstance(channel.get("scannerWarning"), str) or not channel["scannerWarning"].strip()
    ):
        raise ValueError("Historical recovery requires a scanner warning.")
    return channel


def release_asset(assets, name, tag, limit):
    asset = assets.get(name)
    if not isinstance(asset, dict):
        raise ValueError(f"The release is missing {name}.")
    size = asset.get("size")
    if (asset.get("browser_download_url") != f"{ASSET_ROOT}{tag}/{name}"
            or type(size) is not int or not 0 < size <= limit):
        raise ValueError(f"Unexpected URL or size for {name}.")
    return asset["browser_download_url"], size


def metadata(opener, assets, name, tag, limit):
    url, size = release_asset(assets, name, tag, limit)
    with opener.open(url, timeout=30) as reply:
        content = reply.read(size + 1)
    if len(content) != size:
        raise ValueError(f"Incomplete or oversized {name}.")
    check_asset_digest(assets[name], hashlib.sha256(content).hexdigest())
    return content


def check_asset_digest(asset, expected):
    provided = asset.get("digest")
    if provided is not None and provided != "sha256:" + expected:
        raise ValueError(f"The release asset digest disagrees for {asset['name']}.")


def verified_parts(manifest, assets, tag, expected):
    if (not isinstance(manifest, dict) or set(manifest) != {"schemaVersion", "filename", "size", "sha256", "parts"}
            or type(manifest["schemaVersion"]) is not int or manifest["schemaVersion"] != 1
            or manifest["filename"] != ISO or type(manifest["size"]) is not int
            or not 0 < manifest["size"] <= MAX_IMAGE or manifest["sha256"] != expected
            or not isinstance(manifest["parts"], list) or not 1 <= len(manifest["parts"]) <= 999):
        raise ValueError("Invalid ISO parts manifest or pinned checksum mismatch.")
    parts = []
    for index, part in enumerate(manifest["parts"], 1):
        name = f"{ISO}.part{index:03d}"
        if (not isinstance(part, dict) or set(part) != {"name", "size", "sha256"}
                or part["name"] != name or type(part["size"]) is not int
                or not isinstance(part["sha256"], str) or not re.fullmatch(r"[0-9a-f]{64}", part["sha256"])):
            raise ValueError(f"Invalid manifest entry for {name}.")
        url, size = release_asset(assets, name, tag, MAX_PART)
        if size != part["size"]:
            raise ValueError(f"The manifest and release sizes differ for {name}.")
        check_asset_digest(assets[name], part["sha256"])
        parts.append((name, url, size, part["sha256"]))
    if sum(p[2] for p in parts) != manifest["size"]:
        raise ValueError("The ordered parts do not add up to the declared ISO size.")
    return manifest["size"], parts


class VerifiedPartsReader:
    """Provide one bounded stream while independently checking each part."""

    def __init__(self, opener, parts):
        self.opener = opener
        self.parts = iter(parts)
        self.reply = None

    def close(self):
        if self.reply is not None:
            self.reply.close()
            self.reply = None

    def read(self, size):
        while True:
            if self.reply is None:
                part = next(self.parts, None)
                if part is None:
                    return b""
                self.name, url, self.remaining, self.expected = part
                self.digest = hashlib.sha256()
                self.reply = self.opener.open(url, timeout=45)
            chunk = self.reply.read(min(size, self.remaining + 1))
            if chunk:
                self.remaining -= len(chunk)
                if self.remaining < 0:
                    raise ValueError(f"Oversized part {self.name}.")
                self.digest.update(chunk)
                return chunk
            self.close()
            if self.remaining or self.digest.hexdigest() != self.expected:
                raise ValueError(f"ISO part {self.name} failed verification.")


def download_release(folder, reviewed_channel=None):
    channel = download_channel()
    if channel["qualification"] == "historical-recovery" and channel != reviewed_channel:
        raise ValueError("Review the historical scanner warning before downloading.")
    tag, expected = channel["tag"], channel["sha256"]
    product = folder / f"{tag}-{expected[:12]}"
    if product.exists():
        if image_digest(product / ISO) != expected:
            raise ValueError("The existing release directory has a different checksum manifest.")
        verify_iso(product / ISO, expected)
        return f"Verified ISO ready at {product / ISO}"
    opener = urllib.request.build_opener(ReleaseRedirect)
    with opener.open(RELEASE_API + tag, timeout=30) as reply:
        body = reply.read(MAX_MANIFEST + 1)
    if len(body) > MAX_MANIFEST:
        raise ValueError("Release metadata exceeds 1 MiB.")
    release = json.loads(body, object_pairs_hook=unique_fields)
    if (not isinstance(release, dict) or release.get("tag_name") != tag
            or release.get("draft") is not False or release.get("prerelease") is not False
            or not isinstance(release.get("assets"), list)):
        raise ValueError("The published release differs from the pinned Rescue channel.")
    assets = {}
    for asset in release["assets"]:
        if not isinstance(asset, dict) or not isinstance(asset.get("name"), str) or asset["name"] in assets:
            raise ValueError("Invalid or duplicate release asset.")
        assets[asset["name"]] = asset
    checksums = metadata(opener, assets, SUMS, tag, 65536)
    if expected_digest(checksums.decode("ascii")) != expected:
        raise ValueError("The release checksum differs from the pinned Rescue channel.")
    parts = None
    if ISO in assets:
        image_url, image_size = release_asset(assets, ISO, tag, MAX_IMAGE)
        check_asset_digest(assets[ISO], expected)
    else:
        manifest = json.loads(metadata(opener, assets, PARTS, tag, MAX_MANIFEST), object_pairs_hook=unique_fields)
        image_size, parts = verified_parts(manifest, assets, tag, expected)
    if shutil.disk_usage(folder).free < image_size:
        raise ValueError("The destination has insufficient free space for a safe replacement.")
    with tempfile.TemporaryDirectory(dir=folder, prefix=".inta-release-") as temp:
        staging = Path(temp) / "image"
        staging.mkdir()
        with (closing(VerifiedPartsReader(opener, parts)) if parts else opener.open(image_url, timeout=45)) as reply:
            stream_verified(reply, staging / ISO, expected, image_size)
        verify_iso(staging / ISO, expected)
        (staging / SUMS).write_bytes(checksums)
        staging.rename(product)
    return f"Verified ISO ready at {product / ISO}"


def choose_download(parent, messagebox, filedialog, run):
    try:
        channel = download_channel()
    except (ValueError, OSError) as error:
        messagebox.showerror("Rescue download channel", str(error), parent=parent)
        return
    if channel["qualification"] == "historical-recovery" and not messagebox.askokcancel(
        "Historical rescue image",
        f"{channel['tag']}\n\n{channel['scannerWarning']}\n\nContinue to choose a download folder?",
        icon="warning", default="cancel", parent=parent
    ):
        return
    folder = filedialog.askdirectory(title="Choose where to save the verified ISO", parent=parent)
    if folder:
        run("Downloading and verifying the pinned release", download_release, Path(folder), channel)


def image_digest(source):
    if source.name not in (ISO, "inta-winpe-amd64.iso", "inta-winpe-arm64.iso"):
        raise ValueError("Choose a supported INTA rescue ISO with its original filename.")
    checksums = source.parent / SUMS
    if not source.is_file() or not checksums.is_file():
        raise ValueError("Select a regular ISO file alongside its SHA256SUMS file.")
    with checksums.open("rb") as manifest:
        data = manifest.read(65_537)
    if len(data) > 65_536:
        raise ValueError("Checksum manifest exceeds 64 KiB.")
    return expected_digest(data.decode("ascii"), source.name)


def boot_image_pin(name):
    if name == HIREN_ISO:
        size, digest = HIREN_BYTES, HIREN_SHA256
    elif name == WINPE_X64_ISO:
        catalog = files(__package__) / "windows-rescue-releases.json" if __package__ else Path(__file__).with_name("windows-rescue-releases.json")
        records = json.loads(catalog.read_bytes(), object_pairs_hook=unique_fields)
        if records["schemaVersion"] != 1:
            raise ValueError("Unsupported private Windows PE release catalog.")
        matches = [entry for entry in records["images"] if entry["architecture"] == "amd64"]
        if len(matches) != 1:
            raise ValueError("The pinned x64 INTA Windows PE release is unavailable.")
        size, digest = matches[0]["bytes"], matches[0]["sha256"]
    else:
        raise ValueError("Select the original pinned INTA WinPE or Hiren ISO filename.")
    return size, digest


def boot_profiles():
    images = {}
    for name, label in BOOT_ALIASES.items():
        size, digest = boot_image_pin(name)
        images[name] = {'title':label, 'bytes':size, 'sha256':digest, 'architecture':'x64'}
    return {'schemaVersion':1, 'recommended':'combined', 'profiles':BOOT_IMAGES, 'images':images}


def pinned_boot_image(source):
    size, digest = boot_image_pin(source.name)
    if not source.is_file() or source.stat().st_size != size:
        raise ValueError(f"The size of {source.name} does not match its pinned release.")
    return size, digest


def verify_boot_image(source):
    size, digest = pinned_boot_image(source)
    info = verify_iso(source, digest)
    if info['bytes'] != size or set(info['bootEntries']) != {'bios', 'uefi'}:
        raise ValueError("The boot image does not match the pinned BIOS and UEFI release.")
    return info


def download_hiren(folder, progress=None):
    target = folder / HIREN_ISO
    if target.exists():
        verify_boot_image(target)
        return f"Verified ISO ready at {target}"
    if shutil.disk_usage(folder).free < HIREN_BYTES:
        raise ValueError("This folder has insufficient space for the original Hiren ISO.")
    opener = urllib.request.build_opener(HirenRedirect())
    with opener.open(HIREN_URL, timeout=90) as response:
        def verify_download(partial):
            info = verify_iso(partial, HIREN_SHA256)
            if set(info['bootEntries']) != {'bios', 'uefi'}:
                raise ValueError("The downloaded Hiren ISO has an unexpected boot catalog.")
            if target.exists():
                raise ValueError("A file appeared at the destination during the download.")
        stream_verified(response, target, HIREN_SHA256, HIREN_BYTES, verify_download, progress)
    return f"Verified ISO ready at {target}"


def assert_safe_path(path, *, directory=False):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return
    expected = stat.S_ISDIR if directory else stat.S_ISREG
    if not expected(info.st_mode) or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError(f"Refusing non-regular Ventoy path {path.name}.")


def boot_profile_sources(profile, sources):
    expected = BOOT_IMAGES[profile]
    if len(sources) != len(expected) or {path.name for path in sources} != set(expected):
        raise ValueError("Select exactly the original ISO files for the requested boot profile.")
    return {path.name: path for path in sources}


def ventoy_menu(config, names):
    original = read_ventoy_config(config)
    if original is not None and len(original) > MAX_MANIFEST:
        raise ValueError("The existing Ventoy configuration exceeds 1 MiB. It was preserved.")
    settings = json.loads(original, object_pairs_hook=unique_fields) if original is not None else {}
    if not isinstance(settings, dict) or not isinstance(settings.get("menu_alias", []), list):
        raise ValueError("The existing Ventoy configuration could not be preserved.")
    aliases = {f"/{name}": BOOT_ALIASES[name] for name in names}
    rows = settings.setdefault('menu_alias', [])
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("The existing Ventoy aliases could not be preserved.")
        image = row.get('image')
        if isinstance(image, str) and image in aliases:
            if image in seen:
                raise ValueError("The Ventoy configuration contains duplicate aliases for the same ISO.")
            row['alias'] = aliases[image]
            seen.add(image)
    rows.extend({'image':image,'alias':label} for image,label in aliases.items() if image not in seen)
    return original, (json.dumps(settings, indent=2, ensure_ascii=False) + '\n').encode('utf-8')


def read_ventoy_config(config):
    if config.exists():
        with config.open('rb') as stream:
            return stream.read(MAX_MANIFEST + 1)
    return None


def install_boot_profile(profile, sources, volume, expected_id, progress=None):
    images = boot_profile_sources(profile, sources)
    device = selected_volume(volume, expected_id)
    pinned = {name: pinned_boot_image(image) for name, image in images.items()}
    with writable_root(volume, device) as destination:
        for name, source in images.items():
            target = destination / name
            assert_safe_path(target)
            if target.exists() and source.samefile(target):
                raise ValueError("Source and destination refer to the same ISO.")
        if device['filesystem'].lower() in ('fat32', 'vfat') and any(size >= 2**32 for size, _ in pinned.values()):
            raise ValueError("A selected ISO exceeds the FAT32 file size limit.")
        if shutil.disk_usage(destination).free < sum(size for size, _ in pinned.values()):
            raise ValueError("The Ventoy volume has insufficient space to stage all selected ISOs safely.")
        menu_dir = destination / 'ventoy'
        assert_safe_path(menu_dir, directory=True)
        config = menu_dir / 'ventoy.json'
        assert_safe_path(config)
        original, menu = ventoy_menu(config, images)
        stage = destination / '.inta-boot-profile'
        try:
            stage.mkdir()
        except FileExistsError as error:
            raise ValueError("A boot-profile transfer is running or was interrupted. Preserve .inta-boot-profile for recovery.") from error
        installed = []
        try:
            for name, source in images.items():
                size, digest = pinned[name]
                with source.open('rb') as reader:
                    stream_verified(reader, stage / name, digest, size, lambda partial: verify_iso(partial, digest), progress)
            if progress:
                progress(size, size)
            with (stage / 'ventoy.json').open('xb') as output:
                output.write(menu)
                output.flush()
                os.fsync(output.fileno())
            selected_volume(volume, expected_id)
            assert_safe_path(menu_dir, directory=True)
            assert_safe_path(config)
            if read_ventoy_config(config) != original:
                raise ValueError("Ventoy settings changed during staging. No existing files were replaced.")
            menu_dir.mkdir(exist_ok=True)
            targets = {name: destination / name for name in images}
            targets['ventoy.json'] = config
            for name, target in targets.items():
                selected_volume(volume, expected_id)
                assert_safe_path(target)
                backup = stage / (name + '.previous') if target.exists() else None
                if backup is not None:
                    target.replace(backup)
                installed.append((target, backup))
                (stage / name).replace(target)
        except BaseException:
            if installed:
                selected_volume(volume, expected_id)
                for target, backup in reversed(installed):
                    if backup is not None:
                        backup.replace(target)
                    elif target.exists():
                        target.unlink()
            for item in stage.iterdir():
                item.unlink()
            stage.rmdir()
            raise
        for item in stage.iterdir():
            item.unlink()
        stage.rmdir()
    return {'profile':profile, 'images':list(images), 'volumeId':expected_id, 'verified':True}


def copy_to_ventoy(source, volume, expected_id):
    expected = image_digest(source)
    identity = selected_volume(volume, expected_id)
    if source.resolve() == (volume / source.name).resolve():
        raise ValueError("Source and destination are the same ISO.")
    def verify_target(partial):
        # Read back the bytes written to the target before replacing an older image.
        verify_iso(partial, expected)
        selected_volume(volume, identity["id"])
    with writable_root(volume, identity) as destination, source.open("rb") as image:
        size = os.fstat(image.fileno()).st_size
        if identity["filesystem"].lower() in ("fat32", "vfat") and size >= 2**32:
            raise ValueError("This ISO exceeds the FAT32 file size limit.")
        if shutil.disk_usage(destination).free < size:
            raise ValueError("The Ventoy volume has insufficient free space for a safe replacement.")
        stream_verified(image, destination / source.name, expected, size, verify_target)


def launch_rufus(binary):
    if not re.fullmatch(r"rufus(?:-[0-9.]+(?:p|_x86|_arm64)?)?\.exe", binary.name, re.IGNORECASE):
        raise ValueError("Choose the Rufus executable supplied by its publisher.")
    env = dict(os.environ, INTA_SELECTED_RUFUS=str(binary.resolve(strict=True)))
    shell = Path(env["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    script = r"""
$ErrorActionPreference = 'Stop'
$file = $env:INTA_SELECTED_RUFUS
$handle = [IO.File]::Open($file, 'Open', 'Read', 'Read')
try {
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.GetNameInfo('SimpleName',$false) -ne 'Akeo Consulting') { exit 3 }
    Start-Process -FilePath $file -WorkingDirectory "$env:SystemRoot\System32" -ErrorAction Stop
} finally { $handle.Dispose() }
"""
    result = subprocess.run([str(shell), "-NoProfile", "-NonInteractive", "-Command", script],
                            env=env, capture_output=True, timeout=60,
                            creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode:
        raise ValueError("Rufus requires a valid Akeo Consulting signature and permission to launch.")
    return "Signed Rufus opened."


def main():
    import tkinter as tk
    from tkinter import filedialog, messagebox, ttk

    root = tk.Tk()
    root.title("INTA Media Creator")
    root.minsize(630, 420)
    root.configure(background="#21252a")
    status = tk.StringVar(value="Ready")
    panel = ttk.Frame(root, padding=24)
    panel.pack(fill="both", expand=True, padx=16, pady=16)
    try:
        from inta_optics_ui import OpticalHeader
    except ImportError:
        OpticalHeader = None
    if OpticalHeader is not None:
        OpticalHeader(panel).pack(fill="x", pady=(0, 8))
    ttk.Label(panel, text="INTA Media Creator", font=("TkDefaultFont", 22, "bold")).pack(anchor="w")
    ttk.Label(panel, text="Verify a rescue ISO or prepare your boot USB.").pack(anchor="w", pady=(3, 16))
    responses = queue.Queue()
    buttons = []
    busy = False
    cancel_requested = threading.Event()
    transfer_status = queue.SimpleQueue()
    selected_profile = tk.StringVar(value="combined")
    ttk.Label(panel, text="Windows PE boot profile").pack(anchor="w")
    for key, label in [('combined', 'Combined · INTA Rescue and Hiren (recommended)'),
                       ('inta', 'INTA Rescue only'), ('hiren', "Hiren’s BootCD PE 2.0.0 only")]:
        choice = ttk.Radiobutton(panel, text=label, value=key, variable=selected_profile)
        choice.pack(anchor="w", pady=3)
        buttons.append(choice)

    def report_progress(done, total):
        if cancel_requested.is_set():
            raise ValueError("Transfer cancelled. Existing ISO files were preserved.")
        if done == total or done % (32 * 1024 * 1024) == 0:
            transfer_status.put(f"Staging verified transfer · {done // 2**20:,} of {total // 2**20:,} MiB")

    def collect():
        nonlocal busy
        try:
            result, error, completed = responses.get_nowait()
        except queue.Empty:
            while not transfer_status.empty():
                status.set(transfer_status.get_nowait())
            root.after(150, collect)
            return
        busy = False
        cancel_button.state(["disabled"])
        for button in buttons:
            button.state(["!disabled"])
        if error is not None:
            status.set("Action failed")
            messagebox.showerror("INTA Media Creator", error)
        elif completed:
            status.set("USB identified")
            completed(result)
        elif isinstance(result, str):
            status.set(result)
        elif isinstance(result, dict) and result.get('profile'):
            status.set("Selected boot profile installed and verified")
        else:
            status.set("Verified ISO ready")

    def run(label, function, *arguments, completed=None, cancellable=False):
        nonlocal busy
        busy = True
        cancel_requested.clear()
        while not transfer_status.empty():
            transfer_status.get_nowait()
        if cancellable:
            cancel_button.state(["!disabled"])
        status.set(label + "…")
        for button in buttons:
            button.state(["disabled"])

        def worker():
            try:
                result = function(*arguments)
            except Exception as error:
                responses.put((None, str(error), None))
            else:
                responses.put((result, None, completed))

        threading.Thread(target=worker, daemon=True).start()
        root.after(150, collect)

    def prepare_profile():
        profile = selected_profile.get()
        sources = []
        for name in BOOT_IMAGES[profile]:
            path = filedialog.askopenfilename(title=f"Select {name}", filetypes=[("ISO", "*.iso")], parent=root)
            if not path:
                return
            sources.append(Path(path))
        target = filedialog.askdirectory(title="Choose the mounted Ventoy data volume", parent=root)
        if not target:
            return

        def confirm(device):
            summary = f"{device['model']} · {device['capacity'] / 2**30:.1f} GiB · USB\n{device['root']}\n{device['id']}\n\n"
            summary += '\n'.join(BOOT_IMAGES[profile]) + "\n\nInstall or update the selected original images and their menu names?"
            if messagebox.askokcancel("Confirm Ventoy USB", summary, parent=root):
                run("Staging and verifying boot images", install_boot_profile, profile, sources,
                    Path(target), device['id'], report_progress, cancellable=True)
        run("Identifying the USB disk", selected_volume, Path(target), completed=confirm)

    def get_hiren():
        folder = filedialog.askdirectory(title="Choose where to save the original Hiren ISO", parent=root)
        if folder:
            run("Downloading Hiren's BootCD PE 2.0.0", download_hiren, Path(folder), report_progress, cancellable=True)

    def ventoy():
        source = filedialog.askopenfilename(
            title="Select the downloaded INTA ISO next to SHA256SUMS", filetypes=[("ISO", "*.iso")]
        )
        if not source:
            return
        target = filedialog.askdirectory(title="Choose the mounted Ventoy data volume")
        if not target:
            return
        def confirm(device):
            summary = (f"{device['model']}   |   {device['capacity'] / 2**30:.1f} GiB   |   USB\n"
                       f"Disk {device['disk']}, partition 1 at {device['root']}\n{device['id']}\n\n"
                       f"Install or replace {Path(source).name} on this device?")
            if messagebox.askokcancel("Confirm Ventoy USB", summary):
                run("Copying and reading back the ISO", copy_to_ventoy, Path(source), Path(target), device["id"])
        run("Identifying the USB disk", selected_volume, Path(target), completed=confirm)

    def verify():
        source = filedialog.askopenfilename(title="Select an original boot ISO", filetypes=[("ISO", "*.iso")])
        if source:
            def check():
                path = Path(source)
                entry = verify_boot_image(path) if path.name in BOOT_ALIASES else verify_iso(path, image_digest(path))
                return f"SHA-256 matched. Boot entries: {', '.join(entry['bootEntries'])}."
            run("Checking ISO", check)

    def rufus():
        if os.name != "nt":
            webbrowser.open("https://rufus.ie/en/")
            return
        choice = messagebox.askyesnocancel("Rufus", "Yes: open a signed Rufus executable.\nNo: visit the official download page.")
        if choice is None:
            return
        if not choice:
            webbrowser.open("https://rufus.ie/en/")
            return
        selected = filedialog.askopenfilename(title="Select the official signed Rufus executable", filetypes=[("Executable", "*.exe")])
        if selected:
            run("Checking the Rufus publisher", launch_rufus, Path(selected))

    def close():
        if busy:
            messagebox.showinfo("Transfer in progress", "Wait for the verification and transfer to finish.")
        else:
            root.destroy()

    actions = [
        ("Install selected Windows PE profile on Ventoy", prepare_profile),
        ("Download Hiren’s BootCD PE 2.0.0", get_hiren),
        ("Verify a local boot ISO", verify),
        ("Download pinned legacy recovery ISO", lambda: choose_download(root, messagebox, filedialog, run)),
        ("Install an individual INTA ISO on Ventoy", ventoy),
        ("Get Ventoy from its publisher", lambda: webbrowser.open("https://www.ventoy.net/en/download.html")),
        ("Open or download Rufus", rufus),
    ]
    for label, callback in actions:
        button = ttk.Button(panel, text=label, command=callback)
        button.pack(fill="x", pady=5, ipady=4)
        buttons.append(button)
    cancel_button = ttk.Button(panel, text="Cancel transfer", command=cancel_requested.set, state="disabled")
    cancel_button.pack(anchor="w", pady=(8, 0))
    ttk.Label(panel, textvariable=status, wraplength=540).pack(anchor="w", pady=(12, 0))
    root.protocol("WM_DELETE_WINDOW", close)
    root.mainloop()


def cli():
    if len(sys.argv) == 1:
        main()
    else:
        parser = argparse.ArgumentParser(description=__doc__)
        subs = parser.add_subparsers(dest="action", required=True)
        subs.add_parser("verify", help="Match SHA256SUMS and inspect firmware boot entries").add_argument("iso", type=Path)
        subs.add_parser("volumes", help="List eligible mounted Ventoy USB targets")
        subs.add_parser("boot-profiles", help="List Windows PE boot profiles and pinned image identities")
        subs.add_parser("verify-boot-image", help="Verify an original pinned Windows PE image").add_argument("iso", type=Path)
        subs.add_parser("download-hiren", help="Download the official pinned Hiren ISO").add_argument("folder", type=Path)
        install = subs.add_parser("install-boot-profile", help="Install a profile on a previously selected Ventoy volume")
        install.add_argument("--profile", choices=BOOT_IMAGES, default="combined")
        install.add_argument("--volume", required=True, type=Path)
        install.add_argument("--volume-id", required=True)
        install.add_argument("isos", nargs='+', type=Path)
        try:
            args = parser.parse_args()
            if args.action == 'verify':
                result = verify_iso(args.iso, image_digest(args.iso))
            elif args.action == 'boot-profiles':
                result = boot_profiles()
            elif args.action == 'verify-boot-image':
                result = verify_boot_image(args.iso)
            elif args.action == 'download-hiren':
                result = {'message':download_hiren(args.folder)}
            elif args.action == 'install-boot-profile':
                result = install_boot_profile(args.profile, args.isos, args.volume, args.volume_id)
            else:
                result = candidates()
            print(json.dumps(result))
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            print(json.dumps({"error": str(error)}), file=sys.stderr)
            sys.exit(1)


if __name__ == "__main__":
    cli()
