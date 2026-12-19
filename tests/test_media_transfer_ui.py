"""Exercise Media Creator's UI callbacks without a display, transfer or live thread."""
import importlib.util
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

SCRIPT = Path(__file__).resolve().parents[1] / "media/inta-media.py"


class TransferStartup(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location("creator", SCRIPT)
        self.media = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.media)
        self.thread = Mock(ident=None)
        self.factory = Mock(return_value=self.thread)
        self.media.threading = SimpleNamespace(Thread=self.factory)
        self.media.download_release = Mock()
        self.media.copy_to_ventoy = Mock(side_effect=AssertionError("unexpected copy"))
        self.root, self.status, self.dialogs, ttk = Mock(), Mock(), Mock(), Mock()
        self.root.winfo_screenwidth.return_value = 1024
        self.root.winfo_screenheight.return_value = 768
        self.polls = []
        self.root.after.side_effect = lambda delay, callback: self.polls.append(callback)
        self.buttons = []
        self.button_labels = []

        def register(parent, **options):
            button = Mock()
            self.buttons.append(button)
            self.button_labels.append(options["text"])
            if options["text"] == "Download Recovery":
                self.download = options["command"]
            return button

        ttk.Button.side_effect = register
        self.picker = Mock()
        self.picker.askdirectory.return_value = "/fixture"

        def status_var(*, value):
            self.status.get.return_value = value
            return self.status

        self.status_var = Mock(side_effect=status_var)
        modules = {
            "tkinter": SimpleNamespace(Tk=lambda: self.root, ttk=ttk, filedialog=self.picker,
                                       StringVar=self.status_var),
            "inta_brand_ui": SimpleNamespace(BrandUI=Mock(return_value=self.dialogs), ScrollableFrame=Mock()),
            "inta_optics_ui": SimpleNamespace(OpticalHeader=Mock()),
        }
        self.startup_external = Mock(side_effect=AssertionError("unexpected startup I/O"))
        self.enterContext(patch.multiple(
            self.media,
            urllib=SimpleNamespace(request=SimpleNamespace(urlopen=self.startup_external)),
            webbrowser=SimpleNamespace(open=self.startup_external),
            subprocess=SimpleNamespace(Popen=self.startup_external),
            tempfile=SimpleNamespace(NamedTemporaryFile=self.startup_external),
            os=SimpleNamespace(name=self.media.os.name, startfile=self.startup_external),
        ))
        with patch.dict(sys.modules, modules), patch.object(sys, "path", sys.path.copy()):
            self.media.build_app()
        self.close = self.root.protocol.call_args.args[1]

    def collect(self):
        self.assertEqual(len(self.polls), 1)
        self.polls.pop()()

    def check_stopped(self):
        self.collect()
        self.assertFalse(self.polls)
        for button in self.buttons:
            self.assertEqual(button.state.call_args.args, (["!disabled"],))
        self.status.set.assert_called_with("Action failed")
        self.dialogs.showerror.assert_called_once()
        self.assertNotIn("private", str(self.dialogs.showerror.call_args))
        self.media.download_release.assert_not_called()

    def test_idle_startup_has_the_expected_title_controls_and_close(self):
        self.root.title.assert_called_once_with("INTA Media Creator")
        self.status_var.assert_called_once_with(value="Ready")
        self.assertIn("Ready", [call.args[1] for call in self.dialogs.text.call_args_list])
        self.assertEqual(self.button_labels, [
            "Download Recovery", "Historical download", "Copy checked ISO",
            "Open / download", "Open / download",
        ])
        self.root.protocol.assert_called_once_with("WM_DELETE_WINDOW", self.close)
        self.close()
        self.root.destroy.assert_called_once_with()
        self.dialogs.showinfo.assert_not_called()
        self.dialogs.showerror.assert_not_called()
        self.assertEqual(self.picker.mock_calls, [])
        self.factory.assert_not_called()
        self.media.download_release.assert_not_called()
        self.media.copy_to_ventoy.assert_not_called()
        self.startup_external.assert_not_called()
        self.assertFalse(self.polls)

    def test_constructor_failure_releases_close(self):
        self.factory.side_effect = OSError("private detail")
        self.download()
        self.check_stopped()
        self.close()
        self.root.destroy.assert_called_once()
        self.dialogs.showinfo.assert_not_called()

    def test_start_failure_allows_one_manual_retry(self):
        self.thread.start.side_effect = RuntimeError("private detail")
        self.download()
        self.check_stopped()
        self.thread.start.assert_called_once()

        self.thread.start.side_effect = None
        self.download()
        self.factory.call_args.kwargs["target"]()
        self.collect()
        self.media.download_release.assert_called_once_with(Path("/fixture"), self.media.STABLE_RECOVERY)
        self.assertEqual(self.thread.start.call_count, 2)
        self.assertIn("checksum matched", self.status.set.call_args.args[0])
        self.dialogs.showerror.assert_called_once()

    def test_started_thread_retains_close_guard_and_reports_its_own_error(self):
        self.thread.ident = 42
        self.thread.start.side_effect = RuntimeError("late start notification")
        self.download()
        self.collect()
        self.close()
        self.root.destroy.assert_not_called()
        self.dialogs.showinfo.assert_called_once()
        self.dialogs.showerror.assert_not_called()
        self.media.download_release.side_effect = ValueError("fixture transfer failed")
        self.factory.call_args.kwargs["target"]()
        self.collect()
        self.dialogs.showerror.assert_called_once_with("INTA Media Creator", "fixture transfer failed")
        self.close()
        self.root.destroy.assert_called_once()
