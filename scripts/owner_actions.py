"""Windows operator queue. Point every caller at the coordinator's same existing directory.

python owner_actions.py --directory <shared-output> request demo
python owner_actions.py --directory <shared-output> status
python owner_actions.py --directory <shared-output> show
python owner_actions.py --directory <shared-output> verify-package <downloaded ZIP>

The coordinator reviews new action definitions and their probes here before enabling
them. No prompts, URLs, commands, credentials or executable callbacks from workers.
Poll status for verified dependencies and their resume instructions during execution.
For live Orca handoffs, set INTA_OWNER_FROM and INTA_OWNER_TO to the worker and
coordinator session handles before starting the GUI from an Orca session. Only
request reviewed actions after confirming an actual owner-only dependency.
"""
import argparse
import contextlib
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import sqlite3
import subprocess
import sys
import time
import threading
import zipfile
from dataclasses import asdict, dataclass
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Action:
    provider: str
    task: str
    reason: str
    steps: str
    url: str
    verification: str
    resume: str
    urgency: str = "Routine"


ACTIONS = {
    "demo": Action("INTA · reversible demo", "T049 / G012", "Test the local alert controls.",
                   "Choose Create demo receipt, then Done / Check again. This only sets local demo state.",
                   "https://github.com/Herbertofury/INTA", "Read the local demo receipt.",
                   "Continue the operator bridge smoke test."),
    "iis-delivery": Action("Google Drive · IIS companion delivery", "T001 / T049",
                           "The flagship intake requires the original companion ZIP.",
                           "Upload the original INTA Flagship IIS ZIP to this project folder or save it in Downloads, then choose Done / Check again.",
                           "https://drive.google.com/drive/folders/1_wtcL3q5iwbH9puUfPuYfoL0Z050ydCB",
                           "Coordinator retrieves the original from Drive and runs verify-package on the actual bytes.",
                           "Resume companion inventory and the intake audit on the verified archive."),
}
MASTER_SHA = "4e882cb23b2f4845728668b9debaa862ac8f0a105fc8f3730439b0c9b4638006"
MANIFEST_SHA = "35c5744ea58d6476d31a42e15c1d9b5e4b0808df1645c0d1bb68b9282b62df61"
PROFILE_DIR = Path(__file__).resolve().with_name("owner_action_profiles")


def profile(key):
    """Optional reviewed source pair: <id>.json (Action fields) and <id>.py.

    Use one stable id per provider/action/dependency. Include public text only.
    The read-only probe runs without arguments. Exit 0 with one SHA-256 of
    verified nonsecret evidence; any other result leaves the dependency pending.
    """
    if key not in ACTIONS:
        if not re.fullmatch("[a-z0-9][a-z0-9-]{0,79}", key):
            raise ValueError("Invalid action ID")
        action = Action(**json.loads((PROFILE_DIR / (key + ".json")).read_text("utf-8")))
        target = urlsplit(action.url)
        if (target.scheme != "https" or not target.hostname or target.username is not None
                or target.query or target.fragment or not (PROFILE_DIR / (key + ".py")).is_file()):
            raise ValueError("Provide a reviewed public HTTPS route and matching local verifier")
        ACTIONS[key] = action
    return ACTIONS[key]


def connect(directory):
    db = sqlite3.connect(directory / "owner-actions.sqlite", timeout=15)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS requests
        (id TEXT PRIMARY KEY, created REAL, state TEXT DEFAULT 'pending', wake REAL DEFAULT 0,
         claimed INTEGER DEFAULT 0, sound TEXT DEFAULT '', browser TEXT DEFAULT '',
         check_time REAL, proof TEXT DEFAULT '', window TEXT DEFAULT '')""")
    db.execute("""CREATE TABLE IF NOT EXISTS signals
        (event TEXT PRIMARY KEY, result TEXT DEFAULT 'reserved')""")
    db.execute("CREATE TABLE IF NOT EXISTS definitions (id TEXT PRIMARY KEY, body TEXT NOT NULL)")
    for row in db.execute("SELECT id,body FROM definitions"):
        ACTIONS.setdefault(row["id"], Action(**json.loads(row["body"])))
    return db


def request(db, key):
    action = profile(key)
    with db:
        db.execute("INSERT OR IGNORE INTO definitions VALUES (?,?)", (key, json.dumps(asdict(action))))
        db.execute("INSERT OR IGNORE INTO requests(id,created) VALUES (?,?)", (key, time.time()))


def check(db, key):
    with db:
        db.execute("""UPDATE requests SET check_time=?, state=CASE WHEN proof='' THEN 'checking'
                      ELSE 'verified' END WHERE id=?""", (time.time(), key))
    return db.execute("SELECT state FROM requests WHERE id=?", (key,)).fetchone()[0]


def snooze(db, key):
    with db:
        db.execute("UPDATE requests SET state='snoozed',wake=? WHERE id=? AND state!='verified'",
                   (time.time() + 900, key))


def package_proof(path):
    # Inspect data only. Do not extract or execute code from the incoming archive.
    with path.open("rb") as file, zipfile.ZipFile(file) as z:
        names = z.namelist()
        masters = [name for name in names if PurePosixPath(name).name == "MASTER-SPEC.md"
                   and len(PurePosixPath(name).parts) <= 2]
        if len(masters) != 1 or len(set(names)) != len(names):
            raise ValueError("Expected one unambiguous flagship package root")
        master = masters[0]
        prefix = master[:-len("MASTER-SPEC.md")]
        if not all(prefix + n in names for n in ("MANIFEST.json", "DECISIONS.md", "references/execution/iis_execution.py")):
            raise ValueError("Companion documents or execution ledger missing")
        if z.getinfo(master).file_size > 1024 * 1024:
            raise ValueError("Unexpected master size")
        data = z.read(master).decode("utf-8-sig").replace("\r\n", "\n")
        if hashlib.sha256(data.encode()).hexdigest() != MASTER_SHA:
            raise ValueError("Master differs from the supplied canonical Markdown")
        manifest = z.getinfo(prefix + "MANIFEST.json")
        if manifest.file_size > 16 * 1024 * 1024:
            raise ValueError("Missing or unreadable package manifest")
        manifest_data = z.read(manifest)
        if hashlib.sha256(manifest_data).hexdigest() != MANIFEST_SHA:
            raise ValueError("Manifest differs from reviewed flagship r001 delivery")
        entries = json.loads(manifest_data).get("files")
        if not isinstance(entries, dict) or not all(n in entries for n in (
                "MASTER-SPEC.md", "DECISIONS.md", "references/execution/iis_execution.py")):
            raise ValueError("Incomplete package manifest")
        for name, entry in entries.items():
            member = z.getinfo(prefix + name)
            if member.file_size != entry["bytes"]:
                raise ValueError("Package member size differs from manifest")
            with z.open(member) as src:
                if hashlib.file_digest(src, "sha256").hexdigest() != entry["sha256"]:
                    raise ValueError("Package member checksum differs from manifest")
        file.seek(0)
        return hashlib.file_digest(file, "sha256").hexdigest()


def confirm_package(db, path):
    digest = package_proof(path)
    with db:
        db.execute("UPDATE requests SET proof=?,state='verified',check_time=? WHERE id='iis-delivery'",
                   (digest, time.time()))
    return digest


def notify(db, event, body):
    """Send a coordinator handoff once during an explicitly routed Orca run."""
    sender = os.getenv("INTA_OWNER_FROM")
    receiver = os.getenv("INTA_OWNER_TO")
    cli = os.getenv("ORCA_CLI_COMMAND")
    if not all((cli, sender, receiver)):
        return
    with db:
        if not db.execute("INSERT OR IGNORE INTO signals(event) VALUES (?)", (event,)).rowcount:
            return
    try:
        sent = subprocess.run([cli, "orchestration", "send", "--type", "handoff", "--from", sender,
                               "--to", receiver, "--subject", "INTA operator dependency", "--body", body],
                              capture_output=True, timeout=30, creationflags=subprocess.CREATE_NO_WINDOW)
        result = "sent" if sent.returncode == 0 else "delivery failed; inspect status"
    except (OSError, subprocess.TimeoutExpired):
        result = "delivery unconfirmed; inspect status"
    with db:
        db.execute("UPDATE signals SET result=? WHERE event=?", (result, event))


def monitor(directory, stopping):
    # Remote Drive retrieval stays with the authorized connector in the coordinator.
    # Local candidates are read on a worker thread so a large ZIP never blocks Tk.
    seen = {}
    with contextlib.closing(connect(directory)) as db:
        while not stopping.is_set():
            for extra in db.execute("SELECT id,state,proof FROM requests WHERE id NOT IN ('iis-delivery','demo')").fetchall():
                key = extra["id"]
                action = profile(key)
                if extra["state"] != "verified":
                    try:
                        result = subprocess.run([sys.executable, "-I", str(PROFILE_DIR / (key + ".py"))],
                                                capture_output=True, timeout=20, creationflags=subprocess.CREATE_NO_WINDOW)
                    except (OSError, subprocess.TimeoutExpired):
                        continue
                    digest = result.stdout.strip()
                    if result.returncode or not re.fullmatch(b"[a-f0-9]{64}", digest):
                        continue
                    with db:
                        db.execute("UPDATE requests SET proof=?,state='verified',check_time=? WHERE id=?",
                                   (digest.decode("ascii"), time.time(), key))
                notify(db, key + "-verified", f"{action.task}: dependency verified. {action.resume}")
            row = db.execute("SELECT * FROM requests WHERE id='iis-delivery'").fetchone()
            if row and row["state"] != "verified":
                for path in (Path.home() / "Downloads").glob("*.zip"):
                    name = path.name.lower()
                    if "flagship" not in name and not ("inta" in name and "iis" in name):
                        continue
                    try:
                        st = path.stat()
                        signature = st.st_mtime_ns, st.st_size
                        if seen.get(path) == signature:
                            continue
                        confirm_package(db, path)
                        break
                    except (AttributeError, TypeError, ValueError, KeyError, zipfile.BadZipFile):
                        seen[path] = signature
                    except (OSError, RuntimeError, EOFError):
                        continue
                row = db.execute("SELECT * FROM requests WHERE id='iis-delivery'").fetchone()
            if row and row["state"] == "verified":
                notify(db, "iis-verified", "Original companion inventory matched. SHA-256 " + row["proof"] +
                       ". Resume companion inventory and intake audit now.")
            elif row and row["state"] == "checking":
                notify(db, "iis-check-" + str(row["check_time"]), "Owner requested a delivery check. Inspect the shared INTA Site Assets folder and run verify-package on the downloaded ZIP. " + ACTIONS["iis-delivery"].url)
            stopping.wait(5)


def alert(db, key):
    # Reserve before side effects. After a crash manual Open again is always available.
    with db:
        first = db.execute("UPDATE requests SET claimed=1 WHERE id=? AND claimed=0", (key,)).rowcount
    if not first:
        return
    import winsound
    try:
        winsound.Beep(740, 150)
        sound = "Beep returned"
    except (OSError, RuntimeError):
        sound = "Beep unavailable"
    try:
        os.startfile(ACTIONS[key].url)
        browser = "Default browser launch requested"
    except OSError:
        browser = "Browser unavailable; use Copy link"
    with db:
        db.execute("UPDATE requests SET sound=?,browser=? WHERE id=?", (sound, browser, key))
    if "unavailable" in sound or "unavailable" in browser:
        notify(db, "alert-fallback-" + key, f"{sound}. {browser}. {ACTIONS[key].steps} {ACTIONS[key].url}")


def fallback(db, key):
    """One native shell balloon if the compact window could not initialize."""
    with db:
        if not db.execute("INSERT OR IGNORE INTO signals(event) VALUES (?)", ("balloon-" + key,)).rowcount:
            return
    script = """
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$icon = New-Object System.Windows.Forms.NotifyIcon
$icon.Icon = [System.Drawing.SystemIcons]::Information
$icon.Visible = $true
$icon.ShowBalloonTip(6000, 'INTA owner actions', $env:INTA_BALLOON, 'Info')
Start-Sleep -Seconds 7
$icon.Dispose()
"""
    env = {**os.environ, "INTA_BALLOON": ACTIONS[key].steps}
    try:
        subprocess.Popen(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                         env=env, creationflags=subprocess.CREATE_NO_WINDOW)
        result = "Shell notification requested"
    except OSError:
        result = "Shell notification unavailable"
    with db:
        db.execute("UPDATE signals SET result=? WHERE event=?", (result, "balloon-" + key))
    notify(db, "dialog-fallback-" + key, f"Compact dialog unavailable. {result}. {ACTIONS[key].steps} {ACTIONS[key].url}")


def dialog(db, directory):
    import msvcrt
    import tkinter as tk
    from tkinter import ttk
    # OS releases the byte lock even if pythonw is interrupted.
    lock = (directory / "owner-actions.lock").open("a+b")
    lock.seek(0)
    try:
        msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        lock.close()
        return
    stopping = threading.Event()
    try:
        root = tk.Tk()
        root.withdraw()
        root.title("INTA owner actions")
        frame = ttk.Frame(root, padding=12)
        frame.pack(fill="both", expand=True)
        choice = ttk.Combobox(frame, state="readonly", width=44)
        choice.pack(fill="x")
        info = ttk.Label(frame, wraplength=450, justify="left")
        info.pack(fill="x", pady=9)
        link = ttk.Label(frame, foreground="blue", wraplength=450)
        link.pack(fill="x")
        msg = tk.StringVar()
        ttk.Label(frame, textvariable=msg, wraplength=450).pack(fill="x", pady=4)
        buttons = ttk.Frame(frame)
        buttons.pack()
        def selected():
            return choice.get()

        def open_again():
            try:
                os.startfile(ACTIONS[selected()].url)
            except OSError:
                msg.set("Browser unavailable. Copy the link into your current browser.")

        def copy():
            root.clipboard_clear()
            root.clipboard_append(ACTIONS[selected()].url)
            msg.set("Link copied.")

        def done():
            current = db.execute("SELECT state,check_time FROM requests WHERE id=?", (selected(),)).fetchone()
            if current["state"] == "checking" and time.time() - current["check_time"] < 60 and selected() != "demo":
                msg.set("Check already requested. Independent work continues.")
                return
            state = check(db, selected())
            msg.set("Verified." if state == "verified" else "Evidence pending. The coordinator can see your check request.")
            refresh()

        def defer():
            snooze(db, selected())
            msg.set("")
            refresh()

        def demo():
            with db:
                db.execute("UPDATE requests SET proof='local-demo-receipt' WHERE id='demo'")
            msg.set("Demo receipt created. Choose Done / Check again.")

        for label, command in (("Open again", open_again), ("Copy link", copy),
                               ("Done / Check again", done), ("Defer 15 min", defer)):
            ttk.Button(buttons, text=label, command=command).pack(side="left")
        receipt = ttk.Button(frame, text="Create demo receipt", command=demo)

        def refresh():
            with db:
                db.execute("UPDATE requests SET state='pending' WHERE state='snoozed' AND wake<=?", (time.time(),))
            rows = db.execute("SELECT * FROM requests WHERE state IN ('pending','checking') ORDER BY created").fetchall()
            keys = [r["id"] for r in rows]
            if not keys:
                root.withdraw()
                return
            if selected() not in keys:
                choice.set(keys[0])
                msg.set("")
            choice.configure(values=keys)
            key = selected()
            action = profile(key)
            active = next(r for r in rows if r["id"] == key)
            info.configure(text=f"{action.provider}  ·  {action.task}\n{active['state'].title()} · {action.urgency} · Independent work continues.\n\n{action.reason}\n{action.steps}")
            link.configure(text=action.url)
            if key == "demo":
                receipt.pack(pady=(4, 0))
            else:
                receipt.pack_forget()
            if root.state() == "withdrawn":
                root.deiconify()
            root.update_idletasks()
            window = f"mapped={root.winfo_ismapped()} {root.winfo_width()}x{root.winfo_height()}"
            if active["window"] != window:
                with db:
                    db.execute("UPDATE requests SET window=? WHERE id=?", (window, key))
            for row in rows:
                if not row["claimed"]:
                    profile(row["id"])
                    alert(db, row["id"])
            if not msg.get():
                row = db.execute("SELECT sound,browser FROM requests WHERE id=?", (key,)).fetchone()
                msg.set(" · ".join(row))

        def tick():
            refresh()
            root.after(1000, tick)
        choice.bind("<<ComboboxSelected>>", lambda _: (msg.set(""), refresh()))
        root.protocol("WM_DELETE_WINDOW", defer)
        threading.Thread(target=monitor, args=(directory, stopping), daemon=True).start()
        tick()
        root.mainloop()
        root.destroy()
    finally:
        stopping.set()
        lock.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True, help="Existing shared operator output directory")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("request").add_argument("key")
    sub.add_parser("status")
    sub.add_parser("show")
    sub.add_parser("snooze").add_argument("key")
    sub.add_parser("check").add_argument("key")
    sub.add_parser("demo-receipt")
    sub.add_parser("_dialog")
    sub.add_parser("verify-package").add_argument("zip", type=Path)
    args = parser.parse_args()
    directory = args.directory.resolve(strict=True)
    db = connect(directory)
    if args.command == "request":
        request(db, args.key)
    elif args.command in ("snooze", "check", "demo-receipt"):
        key = "demo" if args.command == "demo-receipt" else args.key
        if not db.execute("SELECT 1 FROM requests WHERE id=?", (key,)).fetchone():
            parser.error("Request must be queued first")
        if args.command == "snooze":
            snooze(db, key)
        elif args.command == "check":
            check(db, key)
        else:
            with db:
                db.execute("UPDATE requests SET proof='local-demo-receipt' WHERE id='demo'")
    if args.command in ("request", "show"):
        if args.command == "show":
            with db:
                db.execute("UPDATE requests SET state='pending' WHERE state='snoozed'")
        if args.command == "show" or db.execute("SELECT 1 FROM requests WHERE state!='verified'").fetchone():
            # No pipes back to the dispatch worker. The GUI owns its own lifetime.
            try:
                subprocess.Popen([str(Path(sys.executable).with_name("pythonw.exe")), str(Path(__file__).resolve()),
                                  "--directory", str(directory), "_dialog"], stdin=subprocess.DEVNULL,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True,
                                 creationflags=subprocess.DETACHED_PROCESS)
            except OSError:
                for row in db.execute("SELECT id FROM requests WHERE state IN ('pending','checking')").fetchall():
                    alert(db, row["id"])
                    fallback(db, row["id"])
    elif args.command == "_dialog":
        try:
            dialog(db, directory)
        except Exception as exc:
            with db:
                db.execute("UPDATE requests SET window=? WHERE state!='verified'",
                           ("Dialog unavailable: " + type(exc).__name__ + "; see status URL",))
            for row in db.execute("SELECT id FROM requests WHERE state IN ('pending','checking')").fetchall():
                profile(row["id"])
                alert(db, row["id"])
                fallback(db, row["id"])
            return 1
    elif args.command == "verify-package":
        if not db.execute("SELECT 1 FROM requests WHERE id='iis-delivery'").fetchone():
            parser.error("No pending delivery request")
        confirm_package(db, args.zip)
    if args.command != "_dialog":
        print(json.dumps([{**dict(r), **asdict(profile(r["id"])),
                           "signals": [dict(signal) for signal in db.execute(
                               "SELECT * FROM signals WHERE event LIKE ?", ("%" + r["id"].split("-")[0] + "%",))]}
                          for r in db.execute("SELECT * FROM requests ORDER BY created")], indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
