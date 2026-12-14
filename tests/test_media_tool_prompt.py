"""Exercise the standalone Creator's real chooser labels with no display or external actions."""
import importlib.util
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch


def load(name):
    path = Path(__file__).resolve().parents[1] / "media" / (name + ".py")
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ToolPromptTests(unittest.TestCase):
    def test_chooser_names_the_visible_actions_and_cancel_does_nothing(self):
        root, ttk, picker = Mock(), Mock(), Mock()
        root.winfo_screenwidth.return_value = 1024
        root.winfo_screenheight.return_value = 768
        tk = SimpleNamespace(Text=object, font=None, messagebox=Mock(), ttk=SimpleNamespace(Frame=object))
        blocked = Mock(side_effect=AssertionError("unexpected launch"))
        modules = {"tkinter": tk, "inta_optics_ui": Mock(), "webbrowser": SimpleNamespace(open=blocked)}
        with patch.dict(sys.modules, modules), patch.object(sys, "path", sys.path.copy()):
            ui = load("inta_brand_ui")
            owner = object.__new__(ui.BrandUI)
            owner.text, owner.dialog = Mock(), Mock(return_value=None)
            sys.modules["inta_brand_ui"] = SimpleNamespace(BrandUI=Mock(return_value=owner), ScrollableFrame=Mock())
            sys.modules["tkinter"] = SimpleNamespace(Tk=lambda: root, ttk=ttk, filedialog=picker, StringVar=Mock())
            creator = load("inta-media")
            creator.subprocess = SimpleNamespace(Popen=blocked)
            for platform, tools in (("nt", ("Ventoy", "Rufus")), ("posix", ("Ventoy",))):
                creator.os = SimpleNamespace(name=platform, startfile=blocked)
                ttk.Button.reset_mock()
                creator.build_app()
                buttons = [call.kwargs["command"] for call in ttk.Button.call_args_list
                           if call.kwargs.get("text") == "Open / download"]
                self.assertEqual(len(buttons), 2)
                for tool, click in zip(tools, buttons):
                    with self.subTest(platform=platform, tool=tool):
                        owner.dialog.reset_mock()
                        click()
                        owner.dialog.assert_called_once()
                        title, message, choices = owner.dialog.call_args.args
                        self.assertEqual(title, f"Open {tool}")
                        self.assertEqual(choices, [("Choose executable", True), ("Official download page", False),
                                                   ("Cancel", None)])
                        self.assertEqual([line.partition(":")[0] for line in message.splitlines()],
                                         [label for label, value in choices if value is not None])
            picker.askopenfilename.assert_not_called()
            blocked.assert_not_called()
