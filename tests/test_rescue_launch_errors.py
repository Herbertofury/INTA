"""Full-source launcher notices, with no display, real home or process."""
import errno
import os
from pathlib import Path
import runpy
import subprocess
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

SCRIPT = Path(__file__).resolve().parents[1] / "live/includes.chroot/usr/local/bin/inta-rescue"


class LaunchNotices(unittest.TestCase):
    def activate(self, label, failure=None):
        root, ttk, dialogs = Mock(), Mock(), Mock()
        root.winfo_screenwidth.return_value = 1024
        root.winfo_screenheight.return_value = 768
        modules = {
            "tkinter": SimpleNamespace(Tk=lambda: root, ttk=ttk, filedialog=Mock()),
            "inta_brand_ui": SimpleNamespace(BrandUI=Mock(return_value=dialogs), ScrollableFrame=Mock()),
            "inta_optics_ui": SimpleNamespace(OpticalHeader=Mock()),
        }
        with (
            patch.dict(sys.modules, modules),
            patch.object(sys, "path", sys.path.copy()),
            patch.object(Path, "home", return_value=Path("/fixture/private")),
            patch.object(subprocess, "Popen", side_effect=failure) as start,
        ):
            runpy.run_path(str(SCRIPT))["build_app"]()
            action, = (call.kwargs["command"] for call in ttk.Button.call_args_list if call.kwargs["text"] == label)
            action()
        return dialogs.showerror, start

    def test_missing_denied_busy_and_other_errors_keep_the_launch_target_not_private_detail(self):
        args = ["xfce4-terminal", "--hold", "--execute", "ip", "-brief", "address"]
        for code, reason in ((errno.ENOENT, "not found"), (errno.EACCES, "Permission denied"),
                             (errno.EPERM, "Permission denied"), (errno.EAGAIN, "try again"),
                             (errno.ENOMEM, "try again"), (errno.EIO, os.strerror(errno.EIO))):
            with self.subTest(code=code):
                notice, start = self.activate("Inspect network", OSError(code, "private detail", "/private/path"))
                start.assert_called_once_with(args, cwd=None, start_new_session=True)
                notice.assert_called_once()
                title, message = notice.call_args.args
                self.assertEqual(title, "Could not open tool")
                self.assertIn("xfce4-terminal", message)
                self.assertIn(reason, message)
                self.assertIn(str(code), message)
                self.assertNotIn("private", message)
                self.assertNotIn("-brief", message)

    def test_direct_tool_success_unexpected_failure_and_unknown_program(self):
        notice, start = self.activate("Inspect health")
        start.assert_called_once_with(["gsmartcontrol"], cwd=None, start_new_session=True)
        notice.assert_not_called()
        with self.assertRaisesRegex(RuntimeError, "unrelated"):
            self.activate("Open terminal", RuntimeError("unrelated"))
        with patch.object(Path, "home", return_value=Path("/fixture/private")):
            message = runpy.run_path(str(SCRIPT))["launch_error"]
        for program in ("gparted", "gsmartcontrol", "firefox-esr"):
            self.assertIn(program, message(program, OSError(errno.ENOENT, "missing")))
        for program in ("/private/bin/example", "private --option", "private"):
            notice = message(program, OSError("private"))
            self.assertIn("the selected tool", notice)
            self.assertNotIn("private", notice)
