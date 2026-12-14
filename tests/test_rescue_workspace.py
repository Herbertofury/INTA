"""Full-source workspace buttons with no Tk display, real home, or child processes."""
import errno
from pathlib import Path
import runpy
import subprocess
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

SCRIPT = Path(__file__).resolve().parents[1] / "live/includes.chroot/usr/local/bin/inta-rescue"
HOME = Path("/fixture/home")
CLIENTS = (("codex", ["--sandbox", "read-only"]), ("claude", []))


class WorkspaceStartup(unittest.TestCase):
    def activate(self, index, *, approved=True, error=None):
        root, ttk, dialogs = Mock(), Mock(), Mock()
        root.winfo_screenwidth.return_value = 1024
        root.winfo_screenheight.return_value = 768
        dialogs.askokcancel.return_value = approved
        modules = {
            "tkinter": SimpleNamespace(Tk=lambda: root, ttk=ttk, filedialog=Mock()),
            "inta_brand_ui": SimpleNamespace(BrandUI=Mock(return_value=dialogs), ScrollableFrame=Mock()),
            "inta_optics_ui": SimpleNamespace(OpticalHeader=Mock()),
        }
        with (
            patch.dict(sys.modules, modules),
            patch.object(sys, "path", sys.path.copy()),
            patch.object(Path, "home", return_value=HOME),
            patch.object(Path, "mkdir", autospec=True, side_effect=error) as mkdir,
            patch.object(subprocess, "Popen") as launch,
        ):
            runpy.run_path(str(SCRIPT))["build_app"]()
            actions = [button.kwargs["command"] for button in ttk.Button.call_args_list
                       if button.kwargs["text"] == "Start client"]
            self.assertEqual(len(actions), len(CLIENTS))
            actions[index]()
        dialogs.askokcancel.assert_called_once()
        return dialogs.showerror, mkdir, launch

    def test_folder_errors_stop_both_clients_with_recovery_advice(self):
        for index, (client, _) in enumerate(CLIENTS):
            for code in (errno.EACCES, errno.EEXIST, errno.ENOSPC, errno.EROFS):
                with self.subTest(client=client, code=code):
                    failure = OSError(code, "private detail", "/fixture/home/private")
                    notice, mkdir, launch = self.activate(index, error=failure)
                    mkdir.assert_called_once()
                    launch.assert_not_called()
                    notice.assert_called_once()
                    title, message = notice.call_args.args
                    self.assertNotIn("private", title + message)
                    self.assertNotIn(str(HOME), title + message)
                    self.assertIn("No session started", message)
                    self.assertIn("try again", message)

    def test_cancel_and_approved_session_keep_their_existing_actions(self):
        for index, (client, args) in enumerate(CLIENTS):
            with self.subTest(client=client):
                notice, mkdir, launch = self.activate(index, approved=False)
                notice.assert_not_called()
                mkdir.assert_not_called()
                launch.assert_not_called()

                notice, mkdir, launch = self.activate(index)
                folder = HOME / "INTA-AI" / client
                binary = Path("/opt/inta-ai/node_modules/.bin") / client
                notice.assert_not_called()
                mkdir.assert_called_once_with(folder, parents=True, exist_ok=True, mode=0o700)
                launch.assert_called_once_with(["xfce4-terminal", "--hold", "--execute", str(binary), *args],
                                               cwd=folder, start_new_session=True)
