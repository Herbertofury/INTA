"""Test the Creator entry point with no display or real Tk initialization."""
import importlib.util
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

SCRIPT = Path(__file__).resolve().parents[1] / "media/inta-media.py"


class TclFailure(Exception):
    pass


class CreatorStartup(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location("creator", SCRIPT)
        self.media = importlib.util.module_from_spec(spec)
        # Headless callers can still import the downloader without a Tk installation.
        with patch.dict(sys.modules, {"tkinter": None}):
            spec.loader.exec_module(self.media)
        self.tk = SimpleNamespace(TclError=TclFailure)

    def test_missing_tk_names_the_supported_runtime_without_a_traceback(self):
        for module in ("tkinter", "_tkinter"):
            with self.subTest(module=module):
                failure = ModuleNotFoundError("private install path", name=module)
                with patch("builtins.__import__", side_effect=failure), self.assertRaises(SystemExit) as stopped:
                    self.media.main()
                self.assertIn("Python 3.11+", stopped.exception.code)
                self.assertIn("Tk", stopped.exception.code)
                self.assertNotIn("private", stopped.exception.code)

    def test_missing_display_explains_the_desktop_requirement(self):
        for reason in ("no display name and no $DISPLAY environment variable",
                       'couldn\'t connect to display "private-host:1"'):
            with self.subTest(reason=reason):
                with (
                    patch.dict(sys.modules, {"tkinter": self.tk}),
                    patch.object(self.media, "build_app", side_effect=TclFailure(reason)),
                    self.assertRaises(SystemExit) as stopped,
                ):
                    self.media.main()
                self.assertIn("graphical desktop", stopped.exception.code)
                self.assertNotIn("private-host", stopped.exception.code)

    def test_other_errors_and_the_normal_event_loop_are_not_intercepted(self):
        unexpected = ModuleNotFoundError(name="other_dependency")
        with patch("builtins.__import__", side_effect=unexpected), self.assertRaises(ImportError) as missing:
            self.media.main()
        self.assertIs(missing.exception, unexpected)
        with patch.dict(sys.modules, {"tkinter": self.tk}):
            for error in (TclFailure("unknown widget option"), ModuleNotFoundError(name="inta_brand_ui")):
                with patch.object(self.media, "build_app", side_effect=error), self.assertRaises(type(error)) as failed:
                    self.media.main()
                self.assertIs(failed.exception, error)
            app = Mock()
            with patch.object(self.media, "build_app", return_value=app):
                self.media.main()
                app.mainloop.assert_called_once_with()
