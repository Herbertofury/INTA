"""Run with python -m unittest discover -s scripts -p test_owner_actions.py."""
from concurrent.futures import ThreadPoolExecutor
import contextlib
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import owner_actions as bridge


class QueueTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory(dir=Path(__file__).resolve().parents[1])
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name)
        self.db = bridge.connect(self.directory)
        self.addCleanup(self.db.close)

    def test_parallel_duplicate_ids_survive_reopen(self):
        def submit(_):
            with contextlib.closing(bridge.connect(self.directory)) as db:
                bridge.request(db, "demo")
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(submit, range(24)))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM requests").fetchone()[0], 1)
        created = self.db.execute("SELECT created FROM requests").fetchone()[0]
        bridge.snooze(self.db, "demo")
        submit(None)
        row = self.db.execute("SELECT * FROM requests").fetchone()
        self.assertEqual((row["state"], row["created"]), ("snoozed", created))
        self.assertGreater(row["wake"], created)

    def test_package_checks_actual_archive(self):
        p = self.directory / "fixture.zip"
        members = {"MASTER-SPEC.md": b"test master", "DECISIONS.md": b"fixture",
                   "references/execution/iis_execution.py": b"fixture"}
        manifest = {k: {"bytes": len(v), "sha256": bridge.hashlib.sha256(v).hexdigest()}
                    for k, v in members.items()}
        with ZipFile(p, "w") as z:
            z.writestr("package/MANIFEST.json", bridge.json.dumps({"files": manifest}))
            for name, data in members.items():
                z.writestr("package/" + name, data)
        bridge.request(self.db, "iis-delivery")
        self.assertEqual(bridge.check(self.db, "iis-delivery"), "checking")
        with self.assertRaisesRegex(ValueError, "differs"):
            bridge.confirm_package(self.db, p)
        self.assertEqual(self.db.execute("SELECT proof FROM requests").fetchone()[0], "")
        with patch.object(bridge, "MASTER_SHA", bridge.hashlib.sha256(b"test master").hexdigest()), patch.object(
                bridge, "MANIFEST_SHA", bridge.hashlib.sha256(bridge.json.dumps({"files": manifest}).encode()).hexdigest()):
            digest = bridge.confirm_package(self.db, p)
        self.assertEqual(digest, bridge.hashlib.sha256(p.read_bytes()).hexdigest())
        self.assertEqual(bridge.check(self.db, "iis-delivery"), "verified")

    @unittest.skipUnless(sys.platform == "win32", "Windows verifier subprocess")
    def test_reviewed_probe_releases_only_after_dependency_exists(self):
        import threading
        key = "test-only-dependency"
        action = bridge.asdict(bridge.ACTIONS["demo"])
        (self.directory / (key + ".json")).write_text(bridge.json.dumps(action))
        probe = self.directory / (key + ".py")
        probe.write_text("from pathlib import Path\nimport hashlib\n"
                         "print(hashlib.sha256(Path(__file__).with_suffix('.proof').read_bytes()).hexdigest())")
        self.addCleanup(bridge.ACTIONS.pop, key, None)
        with patch.object(bridge, "PROFILE_DIR", self.directory):
            bridge.request(self.db, key)
            stop = threading.Event()
            with patch.object(stop, "wait", side_effect=lambda _: stop.set()), patch.object(bridge, "notify") as resume:
                bridge.monitor(self.directory, stop)
                resume.assert_not_called()
                self.assertEqual(self.db.execute("SELECT state FROM requests").fetchone()[0], "pending")
                probe.with_suffix(".proof").write_bytes(b"test dependency")
                stop.clear()
                bridge.monitor(self.directory, stop)
                resume.assert_called_once()
                self.assertEqual(self.db.execute("SELECT state FROM requests").fetchone()[0], "verified")

    @unittest.skipUnless(sys.platform == "win32", "Windows desktop")
    def test_alert_failure_and_duplicate_do_not_retry_side_effects(self):
        bridge.request(self.db, "demo")
        with patch("winsound.Beep", side_effect=RuntimeError) as beep, patch("os.startfile", side_effect=OSError) as launch:
            with patch.object(bridge, "notify") as fallback:
                bridge.alert(self.db, "demo")
                bridge.alert(self.db, "demo")
        beep.assert_called_once()
        launch.assert_called_once_with(bridge.ACTIONS["demo"].url)
        fallback.assert_called_once()
        self.assertEqual(self.db.execute("SELECT state FROM requests").fetchone()[0], "pending")

    @unittest.skipUnless(sys.platform == "win32", "Windows notification dispatch")
    def test_two_dependencies_deduplicate_shell_fallback(self):
        for key in ("demo", "iis-delivery", "iis-delivery"):
            bridge.request(self.db, key)
        with patch.object(bridge.subprocess, "Popen") as balloon, patch.object(bridge, "notify") as route:
            for key in ("demo", "iis-delivery", "iis-delivery"):
                bridge.fallback(self.db, key)
        self.assertEqual(balloon.call_count, 2)
        self.assertEqual(route.call_count, 2)
        self.assertIn(bridge.ACTIONS["iis-delivery"].url, route.call_args.args[2])

    @unittest.skipUnless(sys.platform == "win32", "Windows desktop")
    def test_rendered_controls_and_clipboard_dispatch(self):
        import tkinter as tk
        from tkinter import ttk

        bridge.request(self.db, "demo")
        def exercise(root):
            stack = [root]
            buttons = {}
            while stack:
                widget = stack.pop()
                stack.extend(widget.winfo_children())
                if isinstance(widget, ttk.Button):
                    buttons[widget.cget("text")] = widget
            buttons["Open again"].invoke()
            # Exercise Tk's clipboard dispatch without overwriting the owner's clipboard.
            with patch.object(root, "clipboard_clear") as clear, patch.object(root, "clipboard_append") as append:
                buttons["Copy link"].invoke()
                clear.assert_called_once()
                append.assert_called_once_with(bridge.ACTIONS["demo"].url)
            buttons["Done / Check again"].invoke()
            self.assertEqual(self.db.execute("SELECT state FROM requests").fetchone()[0], "checking")
            buttons["Defer 15 min"].invoke()
            self.assertEqual(self.db.execute("SELECT state FROM requests").fetchone()[0], "snoozed")
            self.db.execute("UPDATE requests SET wake=0")
            self.db.commit()
            buttons["Create demo receipt"].invoke()
            buttons["Done / Check again"].invoke()
            self.assertEqual(self.db.execute("SELECT state FROM requests").fetchone()[0], "verified")
        with patch.object(tk.Tk, "mainloop", exercise), patch.object(tk.Tk, "deiconify"), patch.object(bridge, "monitor"):
            with patch("winsound.Beep") as beep, patch("os.startfile") as launch:
                bridge.dialog(self.db, self.directory)
                beep.assert_called_once()
                self.assertEqual(launch.call_count, 2)
