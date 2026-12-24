#!/usr/bin/env python3
"""Download a verified INTA release and copy it onto an existing Ventoy volume."""
import hashlib
import json
import os
import queue
import re
import shutil
import stat
import subprocess
import tempfile
import threading
import urllib.request
import webbrowser
import zipimport
from contextlib import closing
from pathlib import Path

REPO = "Herbertofury/INTA"
RELEASE_API = f"https://api.github.com/repos/{REPO}/releases/tags/"
ASSET_ROOT = f"https://github.com/{REPO}/releases/download/"
ISO = "inta-rescue-amd64.iso"
RECOVERY_ISO = "inta-rescue-recovery-amd64.iso"
STABLE_RECOVERY = {
    "schemaVersion": 1,
    "tag": "rescue-recovery-20261128.2",
    "sha256": "c6cdce492702fa57c96d40f8a5e519c4c1f5458dfc669c607460ea0382e2b2bb",
    "qualification": "qualified",
}
SUMS = "SHA256SUMS"
PARTS = ISO + ".parts.json"
MAX_PART_SIZE = 1024 * 1024 * 1024
MAX_MANIFEST_SIZE = 1024 * 1024


def expected_digest(data, filename=ISO):
    pattern = rf"([0-9a-f]{{64}}) [ *]{re.escape(filename)}"
    matches = [match.group(1) for line in data.splitlines()
               if (match := re.fullmatch(pattern, line))]
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one checksum for {filename}.")
    return matches[0]


def stream_verified(source, target, expected, expected_size=None):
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
            if digest.hexdigest() != expected or (expected_size is not None and total != expected_size):
                raise ValueError("Verification failed. Any previous ISO is intact.")
            output.flush()
            os.fsync(output.fileno())
            output.close()
            partial.replace(target)
        finally:
            if partial.exists():
                output.close()
                partial.unlink()


def release_asset(assets, name):
    if name not in assets:
        raise ValueError(f"The release is missing {name}.")
    asset = assets[name]
    url = asset["browser_download_url"]
    if not isinstance(url, str) or not url.startswith(ASSET_ROOT) or not url.endswith("/" + name):
        raise ValueError("Unexpected release asset URL.")
    if type(asset["size"]) is not int or asset["size"] < 0:
        raise ValueError("Invalid release asset size.")
    return url, asset["size"]


def _unique_manifest_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate parts manifest field: {key}.")
        result[key] = value
    return result


def verified_parts(manifest, assets, expected):
    """Resolve an ordered manifest exclusively through this release's asset map."""
    fields = {"schemaVersion", "filename", "size", "sha256", "parts"}
    if not isinstance(manifest, dict) or set(manifest) != fields:
        raise ValueError("Invalid ISO parts manifest fields.")
    if type(manifest["schemaVersion"]) is not int or manifest["schemaVersion"] != 1:
        raise ValueError("Unsupported ISO parts manifest version.")
    if manifest["filename"] != ISO or type(manifest["size"]) is not int or manifest["size"] <= 0:
        raise ValueError("Invalid original ISO name or size in parts manifest.")
    digest = manifest["sha256"]
    if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", digest):
        raise ValueError("Invalid original ISO checksum in parts manifest.")
    if digest.lower() != expected:
        raise ValueError("The parts manifest disagrees with SHA256SUMS.")
    if not isinstance(manifest["parts"], list) or not manifest["parts"]:
        raise ValueError("The ISO parts manifest has no parts.")
    resolved = []
    total = 0
    for index, part in enumerate(manifest["parts"], 1):
        if not isinstance(part, dict) or set(part) != {"name", "size", "sha256"}:
            raise ValueError("Invalid ISO part fields; URLs and paths are not accepted.")
        name = f"{ISO}.part{index:03d}"
        if part["name"] != name:
            raise ValueError(f"Expected the next ISO part to be {name}.")
        size = part["size"]
        if type(size) is not int or not 0 < size <= MAX_PART_SIZE:
            raise ValueError(f"Invalid size for {name}; each part must be at most 1 GiB.")
        digest = part["sha256"]
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", digest):
            raise ValueError(f"Invalid checksum for {name}.")
        url, asset_size = release_asset(assets, name)
        if asset_size != size:
            raise ValueError(f"The release asset size disagrees with the manifest for {name}.")
        resolved.append((name, url, size, digest.lower()))
        total += size
    if total != manifest["size"]:
        raise ValueError("ISO part sizes do not add up to the original ISO size.")
    return total, resolved


class _VerifiedPartsReader:
    """Read one response at a time without buffering or saving whole parts."""

    def __init__(self, parts):
        self.parts = iter(parts)
        self.response = None

    def close(self):
        if self.response is not None:
            self.response.close()
            self.response = None

    def read(self, size):
        while True:
            if self.response is None:
                part = next(self.parts, None)
                if part is None:
                    return b""
                self.name, url, self.expected_size, self.expected_digest = part
                self.total = 0
                self.digest = hashlib.sha256()
                self.response = urllib.request.urlopen(url, timeout=45)
            chunk = self.response.read(size)
            if chunk:
                self.total += len(chunk)
                if self.total > self.expected_size:
                    raise ValueError(f"The download exceeds the size of {self.name}.")
                self.digest.update(chunk)
                return chunk
            self.close()
            if self.total != self.expected_size or self.digest.hexdigest() != self.expected_digest:
                raise ValueError(f"Verification failed for {self.name}. Any previous ISO is intact.")


def download_channel():
    name = "data/rescue-download-channel.json"
    if isinstance(__loader__, zipimport.zipimporter):
        data = __loader__.get_data("inta-resources/" + name)
    else:
        data = (Path(__file__).resolve().parents[1] / name).read_bytes()
    return validated_channel(json.loads(data, object_pairs_hook=_unique_manifest_object))


def validated_channel(channel):
    if channel == STABLE_RECOVERY:
        return STABLE_RECOVERY
    if (not isinstance(channel, dict) or type(channel.get("schemaVersion")) is not int or channel["schemaVersion"] != 1
            or not re.fullmatch(r"rescue-[0-9]+\.[0-9]+", str(channel.get("tag", "")))
            or not re.fullmatch(r"[0-9a-f]{64}", str(channel.get("sha256", "")))
            or channel.get("qualification") not in ("historical-recovery", "qualified")):
        raise ValueError("The bundled Rescue download channel is invalid.")
    warning = channel.get("scannerWarning")
    if channel["qualification"] == "historical-recovery" and (
            not isinstance(warning, str) or not 1 <= len(warning.strip()) <= 1500):
        raise ValueError("The historical Rescue channel requires a scanner warning.")
    return channel


def _recovery_sums(path, expected):
    """Only reuse a bounded regular list that matches the pinned Recovery image."""
    try:
        before = path.lstat()
    except FileNotFoundError:
        return None
    message = "Keep the existing SHA256SUMS intact. Choose a separate folder for Recovery."
    if (not stat.S_ISREG(before.st_mode) or before.st_size > 65_536
            or getattr(before, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise ValueError(message)
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    with os.fdopen(os.open(path, flags), "rb") as stream:
        if not os.path.samestat(before, os.fstat(stream.fileno())):
            raise ValueError(message)
        data = stream.read(65_537)
    try:
        # A mixed-case duplicate must not disappear from the exact reader's match set.
        text = data.decode("ascii")
        digest = expected_digest(text, RECOVERY_ISO)
        expected_digest(text.lower(), RECOVERY_ISO.lower())
    except ValueError:
        raise ValueError(message) from None
    if len(data) != before.st_size or digest != expected or not os.path.samestat(before, path.lstat()):
        raise ValueError(message)
    return data


_RECOVERY_FOLDER_ERROR = ("Cannot safely save here. Choose a different empty local folder "
                          "or verify a direct Recovery download instead.")


def _publish_new_recovery(staged, target):
    """Publish a new file without overwriting one that appeared during download."""
    try:
        if os.name == "nt":
            staged.rename(target)
        else:
            os.link(staged, target)
    except OSError as error:
        raise ValueError(_RECOVERY_FOLDER_ERROR) from error


def _recovery_destination(folder, expected, *, probe=False):
    sums = _recovery_sums(folder / SUMS, expected)
    try:
        image = (folder / RECOVERY_ISO).lstat()
    except FileNotFoundError:
        image = None
    if image is not None and (sums is None or not stat.S_ISREG(image.st_mode)
                              or getattr(image, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise ValueError("Keep the existing image intact. Choose an empty folder for Recovery.")
    if probe:
        # Only touch private, empty files when checking the destination before download.
        try:
            with tempfile.TemporaryDirectory(dir=folder, prefix=".inta-recovery-") as temporary:
                empty = Path(temporary) / "empty"
                empty.touch(exist_ok=False)
                if image is None:
                    _publish_new_recovery(empty, empty.with_name("probe"))
        except OSError as error:
            raise ValueError(_RECOVERY_FOLDER_ERROR) from error
    return sums, image


def _save_recovery(reply, folder, expected, size, previous):
    target = folder / RECOVERY_ISO
    sums, image = previous
    with tempfile.TemporaryDirectory(dir=folder, prefix=".inta-recovery-") as temporary:
        staged = Path(temporary) / RECOVERY_ISO
        stream_verified(reply, staged, expected, size)
        verified = staged.lstat()
        if _recovery_destination(folder, expected) != previous:
            raise ValueError("The image or SHA256SUMS changed during download. Choose an empty folder.")
        if image is not None:
            staged.replace(target)
        else:
            _publish_new_recovery(staged, target)
        # The two names cannot be committed atomically. Never roll back by deleting a shared path.
        try:
            if sums is None:
                sums = f"{expected}  {RECOVERY_ISO}\n".encode("ascii")
                with (folder / SUMS).open("xb") as output:
                    output.write(sums)
                    output.flush()
                    os.fsync(output.fileno())
            if _recovery_sums(folder / SUMS, expected) != sums:
                raise ValueError
            saved = target.lstat()
            if not os.path.samestat(verified, saved) or saved.st_size != size or saved.st_mtime_ns != verified.st_mtime_ns:
                raise ValueError
        except (OSError, ValueError) as error:
            raise ValueError("Could not confirm the image and SHA256SUMS after saving. "
                             "Do not use this pair. Retry in an empty folder.") from error


def download_release(folder, channel=None):
    channel = download_channel() if channel is None else validated_channel(channel)
    tag = channel["tag"]
    filename = RECOVERY_ISO if channel == STABLE_RECOVERY else ISO
    if filename == RECOVERY_ISO:
        previous = _recovery_destination(folder, channel["sha256"], probe=True)
    with urllib.request.urlopen(RELEASE_API + tag, timeout=30) as reply:
        release = json.load(reply)
    if release.get("tag_name") != tag or release.get("draft") is not False or release.get("prerelease") is not False:
        raise ValueError("The published release differs from the bundled Rescue channel.")
    assets = {}
    for asset in release["assets"]:
        name = asset["name"]
        if name in assets:
            raise ValueError(f"The release contains duplicate assets named {name}.")
        if (name in (filename, SUMS, PARTS) or name.startswith(ISO + ".part")) and asset.get("browser_download_url") != ASSET_ROOT + tag + "/" + name:
            raise ValueError("Unexpected release asset URL.")
        assets[name] = asset
    sums_url, _ = release_asset(assets, SUMS)
    with urllib.request.urlopen(sums_url, timeout=30) as reply:
        expected = expected_digest(reply.read(65_536).decode("ascii"), filename)
    if expected != channel["sha256"]:
        raise ValueError("The ISO checksum differs from the bundled Rescue channel.")
    parts = None
    if filename in assets or filename == RECOVERY_ISO:
        image_url, image_size = release_asset(assets, filename)
    else:
        manifest_url, manifest_size = release_asset(assets, PARTS)
        if not 0 < manifest_size <= MAX_MANIFEST_SIZE:
            raise ValueError("The ISO parts manifest must be nonempty and at most 1 MiB.")
        with urllib.request.urlopen(manifest_url, timeout=30) as reply:
            content = reply.read(manifest_size + 1)
        if len(content) != manifest_size:
            raise ValueError("The parts manifest size differs from its release asset.")
        manifest = json.loads(content, object_pairs_hook=_unique_manifest_object)
        image_size, parts = verified_parts(manifest, assets, expected)
    if shutil.disk_usage(folder).free < image_size:
        raise ValueError("The destination has insufficient free space for a safe replacement.")
    if parts is None:
        with urllib.request.urlopen(image_url, timeout=45) as reply:
            if filename == RECOVERY_ISO:
                return _save_recovery(reply, folder, expected, image_size, previous)
            stream_verified(reply, folder / filename, expected, image_size)
    else:
        with closing(_VerifiedPartsReader(parts)) as reply:
            stream_verified(reply, folder / ISO, expected, image_size)
    (folder / SUMS).write_text(f"{expected}  {filename}\n", encoding="ascii")


def copy_to_ventoy(source, volume):
    filename = RECOVERY_ISO if source.name == RECOVERY_ISO else ISO
    expected = expected_digest((source.parent / SUMS).read_text(encoding="ascii"), filename)
    if not os.path.ismount(volume):
        raise ValueError("Select the root of the mounted Ventoy data volume.")
    if shutil.disk_usage(volume).free < source.stat().st_size:
        raise ValueError("The Ventoy volume has insufficient free space for a safe replacement.")
    with source.open("rb") as image:
        stream_verified(image, volume / filename, expected, source.stat().st_size)


def build_app():
    import tkinter as tk
    from tkinter import filedialog, ttk
    import sys
    # Resolve alongside the source/portable script, independent of current cwd.
    source_folder = Path(__file__).resolve().parent
    if str(source_folder) not in sys.path:
        sys.path.insert(0, str(source_folder))
    from inta_brand_ui import BrandUI, ScrollableFrame
    from inta_optics_ui import OpticalHeader

    root = tk.Tk()
    root.title("INTA Media Creator")
    root.geometry(f"{min(870, max(630, root.winfo_screenwidth() - 40))}x{min(650, max(420, root.winfo_screenheight() - 50))}")
    root.minsize(630, 420)
    brand_ui = BrandUI(root, script_path=__file__)
    root.inta_brands = brand_ui
    messagebox = brand_ui
    status = tk.StringVar(value="Ready")
    viewport = ScrollableFrame(root, padding=24)
    viewport.pack(fill="both", expand=True, padx=16, pady=16)
    panel = viewport.content
    header = ttk.Frame(panel)
    header.pack(fill="x", pady=(0, 10))
    header.columnconfigure(0, weight=3, minsize=155)
    header.columnconfigure(1, weight=2, minsize=160)
    appearance = OpticalHeader(header)
    appearance.grid(row=0, column=1, sticky="nsew", padx=(12, 0))
    root.inta_optics = appearance
    headings = ttk.Frame(header)
    headings.grid(row=0, column=0, sticky="new")
    brand_ui.text(headings, "INTA Media Creator", font=("TkDefaultFont", 22, "bold"), foreground="#e7e9ee", icon_size=36, fill="x")
    brand_ui.text(panel, "Download the selected INTA Rescue image or prepare an existing Ventoy volume.", fill="x", pady=(3, 12))
    brand_ui.text(panel, "Open a tool name or icon for its official download page. The action buttons keep installation and launch separate.", fill="x", pady=(0, 16))
    responses = queue.Queue()
    buttons = []
    busy = False

    def collect():
        nonlocal busy
        try:
            title, error = responses.get_nowait()
        except queue.Empty:
            root.after(150, collect)
            return
        busy = False
        for button in buttons:
            button.state(["!disabled"])
        status.set(title if error is None else "Action failed")
        if error is not None:
            messagebox.showerror("INTA Media Creator", error)

    def run(label, function, *arguments):
        nonlocal busy
        busy = True
        status.set(label + "…")
        for button in buttons:
            button.state(["disabled"])

        def worker():
            try:
                function(*arguments)
            except Exception as error:
                responses.put(("", str(error)))
            else:
                responses.put(("ISO ready · SHA-256 checksum matched", None))

        transfer = None
        try:
            transfer = threading.Thread(target=worker, daemon=True)
            transfer.start()
        except (RuntimeError, OSError):
            # A started worker owns its result. Its identifier survives even after it exits.
            if transfer is None or transfer.ident is None:
                responses.put(("", "The transfer could not start. Try again or restart this app."))
        root.after(150, collect)

    def download():
        try:
            channel = download_channel()
        except (OSError, ValueError, KeyError) as error:
            messagebox.showerror("Rescue download unavailable", str(error))
            return
        if channel["qualification"] == "historical-recovery" and not messagebox.askokcancel(
            "Historical recovery image", channel["scannerWarning"] + "\n\nContinue with the historical file-recovery download?"):
            return
        folder = filedialog.askdirectory(title="Choose where to save the Rescue ISO")
        if folder:
            run("Downloading and checking the release checksum", download_release, Path(folder), channel)

    def download_stable():
        folder = filedialog.askdirectory(title="Choose where to save the stable Recovery ISO")
        if folder:
            run("Downloading and checking the release checksum", download_release, Path(folder), STABLE_RECOVERY)

    def ventoy():
        source = filedialog.askopenfilename(
            title="Select the downloaded INTA ISO next to SHA256SUMS", filetypes=[("ISO", "*.iso")]
        )
        if not source:
            return
        target = filedialog.askdirectory(title="Choose the mounted Ventoy data volume")
        filename = RECOVERY_ISO if Path(source).name == RECOVERY_ISO else ISO
        if target and messagebox.askokcancel("Copy to Ventoy", f"Install or replace {filename} on {target}?"):
            run("Verifying and copying ISO", copy_to_ventoy, Path(source), Path(target))

    def official_tool(tool):
        if tool == "Ventoy":
            names = ("Ventoy2Disk.exe",) if os.name == "nt" else ("VentoyGUI.x86_64",)
            url = "https://www.ventoy.net/en/download.html"
        else:
            if os.name != "nt":
                webbrowser.open("https://rufus.ie/en/")
                return
            names = ()
            url = "https://rufus.ie/en/"
        choice = messagebox.askyesnocancel(
            f"Open {tool}", f"Choose executable: select and run an official {tool} program you downloaded.\n"
            f"Official download page: open the {tool} website in your browser."
        )
        if choice is None:
            return
        if not choice:
            webbrowser.open(url)
            return
        selected = filedialog.askopenfilename(title=f"Select your official {tool} executable")
        if not selected:
            return
        binary = Path(selected)
        was_expected = binary.name in names if names else bool(
            re.fullmatch(r"rufus(?:-[0-9.]+p?)?\.exe", binary.name, re.IGNORECASE)
        )
        if not was_expected:
            messagebox.showerror(tool, f"Choose an official {tool} executable.")
            return
        try:
            if os.name == "nt":
                os.startfile(str(binary), cwd=str(binary.parent))
            else:
                subprocess.Popen([str(binary)], cwd=binary.parent, start_new_session=True)
        except OSError as error:
            messagebox.showerror(tool, str(error))

    def close():
        if busy:
            messagebox.showinfo("Transfer in progress", "Wait for the verification and transfer to finish.")
        else:
            root.destroy()

    actions = [
        ("INTA Rescue Recovery", "Download the stable offline Recovery image and check its SHA-256.", "Download Recovery", download_stable),
        ("Historical Rescue", "Download the historical image selected by the bundled Rescue channel.", "Historical download", download),
        ("Ventoy", "Check the selected ISO against its adjacent SHA256SUMS and copy it to an existing Ventoy volume.", "Copy checked ISO", ventoy),
        ("Ventoy", "Open a downloaded executable, or get the official Ventoy download.", "Open / download", lambda: official_tool("Ventoy")),
        ("Rufus", ("Open a downloaded executable, or get the official Rufus download." if os.name == "nt"
                   else "Open the official Rufus download page, not a local executable."),
         "Open / download", lambda: official_tool("Rufus")),
    ]
    for name, description, label, callback in actions:
        row = ttk.Frame(panel, padding=(0, 11))
        row.pack(fill="x")
        row.columnconfigure(0, weight=1)
        brand_ui.text(row, name, font=("TkDefaultFont", 12, "bold"), foreground="#e7e9ee", icon_size=26).grid(row=0, column=0, sticky="ew", padx=(0, 18))
        brand_ui.text(row, description).grid(row=1, column=0, sticky="ew", padx=(0, 18))
        button = ttk.Button(row, text=label, command=callback, width=22)
        button.grid(row=0, column=1, rowspan=2, sticky="e")
        buttons.append(button)
        ttk.Separator(panel).pack(fill="x")
    status_view = brand_ui.text(panel, status.get(), foreground="#e7e9ee", fill="x", pady=(15, 0))

    def update_status(*_args):
        nonlocal status_view
        status_view.destroy()
        status_view = brand_ui.text(panel, status.get(), foreground="#e7e9ee", fill="x", pady=(15, 0))

    status.trace_add("write", update_status)
    root.protocol("WM_DELETE_WINDOW", close)
    return root


def main():
    try:
        import tkinter as tk
    except ImportError as error:
        if error.name not in ("tkinter", "_tkinter"):
            raise
        raise SystemExit("Tk is unavailable. Run INTA Media Creator with Python 3.11+ and Tk.") from None

    try:
        app = build_app()
    except tk.TclError as error:
        if (str(error) != "no display name and no $DISPLAY environment variable"
                and not str(error).startswith("couldn't connect to display ")):
            raise
        raise SystemExit("No display available. Run INTA Media Creator from a graphical desktop session.") from None
    app.mainloop()


if __name__ == "__main__":
    main()
