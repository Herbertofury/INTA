"""Workbench Verify control only: no thread, file, tool or device activity."""
import importlib.util
from pathlib import Path
import queue
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, Mock, patch


SCRIPT = Path(__file__).resolve().parents[1] / "native/workbench/media/inta-media.py"


class WorkbenchVerifyStartup(unittest.TestCase):
    def setUp(self):
        self.root, self.status, self.dialogs, picker, ttk = (Mock() for _ in range(5))
        self.buttons, self.polls = [], []
        picker.askopenfilename.return_value = "fixture-only"
        self.root.after.side_effect = lambda delay, callback: self.polls.append(callback)
        self.results = queue.Queue()
        self.task = Mock(ident=None)
        self.factory = Mock(return_value=self.task)

        def button(parent, *, command, **options):
            control = Mock()
            if options.get("state") != "disabled":
                self.buttons.append(control)
            if getattr(command, "__name__", None) == "verify":
                self.verify = command
            return control

        ttk.Button.side_effect = button
        modules = {
            "tkinter": SimpleNamespace(Tk=lambda: self.root, filedialog=picker, messagebox=self.dialogs,
                                       StringVar=Mock(return_value=self.status), ttk=ttk),
            "inta_optics_ui": None, "media": MagicMock(),
            "media.rescue_devices": Mock(), "media.rescue_iso": Mock(),
        }
        spec = importlib.util.spec_from_file_location("workbench_media", SCRIPT)
        creator = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, modules), patch.object(queue, "Queue", return_value=self.results):
            spec.loader.exec_module(creator)
            creator.threading = Mock(Thread=self.factory)
            creator.image_digest = creator.verify_iso = Mock(side_effect=AssertionError("unexpected verification"))
            self.addCleanup(creator.verify_iso.assert_not_called)
            creator.main()
        self.close = self.root.protocol.call_args.args[1]
        self.assertTrue(self.buttons)

    def poll(self):
        self.assertEqual(len(self.polls), 1)
        self.polls.pop()()

    def check_not_started(self):
        self.verify()
        self.poll()
        self.assertFalse(self.polls)
        self.factory.assert_called_once()
        self.status.set.assert_called_with("Action failed")
        self.dialogs.showerror.assert_called_once()
        self.assertIn("could not start", self.dialogs.showerror.call_args.args[1])
        self.assertNotIn("private", str(self.dialogs.showerror.call_args))
        for button in self.buttons:
            button.state.assert_called_with(["!disabled"])

    def test_constructor_failure_allows_close(self):
        self.factory.side_effect = OSError("private")
        self.check_not_started()
        self.task.start.assert_not_called()
        self.close()
        self.root.destroy.assert_called_once()
        self.dialogs.showinfo.assert_not_called()

    def test_non_start_allows_one_explicit_retry(self):
        self.task.start.side_effect = RuntimeError("private")
        self.check_not_started()
        self.task.start.assert_called_once()
        self.task.start.side_effect = None
        self.verify()
        self.assertEqual(self.factory.call_count, 2)
        self.results.put(("fixture result", None, None))
        self.poll()
        self.status.set.assert_called_with("fixture result")
        self.dialogs.showerror.assert_called_once()
        self.assertFalse(self.polls)

    def test_started_or_unknown_worker_retains_close_guard_and_owns_its_result(self):
        for identity in ({"ident": 42}, {}):
            with self.subTest(identity=identity):
                task = SimpleNamespace(start=Mock(side_effect=RuntimeError("late")), **identity)
                self.factory.return_value = task
                self.verify()
                self.poll()
                self.close()
                self.root.destroy.assert_not_called()
                self.dialogs.showinfo.assert_called_once()
                self.dialogs.showerror.assert_not_called()
                self.results.put((None, "fixture failure", None))
                self.poll()
                self.dialogs.showerror.assert_called_once_with("INTA Media Creator", "fixture failure")
                task.start.assert_called_once()
                self.assertFalse(self.polls)
                self.dialogs.reset_mock()
