"""Native Recovery messages use the offline registry, never a live publisher."""
import importlib.util
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]


class MediaBrandMentions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location("media_brands", ROOT / "media/inta_brand_ui.py")
        ui = importlib.util.module_from_spec(spec)
        # Stub Tk and the native error box, including on CI hosts without a display.
        tk = SimpleNamespace(Text=object, font=None, messagebox=Mock(), ttk=SimpleNamespace(Frame=object))
        with patch.dict(sys.modules, {"tkinter": tk}):
            spec.loader.exec_module(ui)
        cls.ui = ui
        cls.error_box = tk.messagebox
        cls.resources = ui.BrandResources(resource_root=ROOT)

    def test_unregistered_unicode_matches_remain_plain_between_known_links(self):
        for folder in ("İNTA", "ınta", "WİNDOWS", "fİrefox"):
            with self.subTest(folder=folder):
                plain = f": cannot open /example/{folder}/saved file. Try "
                message = "INTA Media Creator" + plain + "Ventoy"
                links = list(self.resources.mentions(message))
                self.assertEqual([(message[a:b], record["id"]) for a, b, record in links],
                                 [("INTA Media Creator", "app-media-creator"), ("Ventoy", "ventoy")])
                self.assertEqual(message[links[0][1]:links[1][0]], plain)

    def test_recognized_case_and_sensitive_names_keep_their_existing_behavior(self):
        message = "windows, Windows, iNtA, INTA Rescue and TestDisk"
        links = [(message[a:b], record["id"]) for a, b, record in self.resources.mentions(message)]
        self.assertEqual(links, [("Windows", "app-windows"), ("iNtA", "app-inta"),
                                 ("INTA Rescue", "app-inta-rescue"), ("TestDisk", "testdisk")])

    def test_browser_failure_shows_plain_address_once_in_the_active_window(self):
        record = self.resources.resolve("Ventoy")
        owner = object.__new__(self.ui.BrandUI)
        owner.root = Mock()
        for result in (False, self.ui.webbrowser.Error("private detail"), OSError("private detail")):
            with (
                self.subTest(result=result),
                patch.object(self.error_box, "showerror") as notice,
                patch.object(self.ui.webbrowser, "open", side_effect=[result]) as browser,
            ):
                modal = object() if result else None
                owner.root.grab_current.return_value = modal
                self.assertIs(owner.open(record), False)
                browser.assert_called_once_with(record["downloadPage"], new=2)
                notice.assert_called_once()
                self.assertIs(notice.call_args.kwargs["parent"], modal or owner.root)
                title, message = notice.call_args.args
                self.assertIn("default browser", message)
                self.assertTrue(message.endswith(record["downloadPage"]))
                self.assertNotIn("private detail", title + message)

    def test_keyboard_success_and_https_guard_do_not_show_a_failure_notice(self):
        record = self.resources.resolve("Ventoy")
        owner = object.__new__(self.ui.BrandUI)
        widget = SimpleNamespace(links=[{"record": record}], owner=owner, active_link=0)
        with (
            patch.object(self.error_box, "showerror") as notice,
            patch.object(self.ui.webbrowser, "open", return_value=True) as browser,
        ):
            self.assertEqual(self.ui.BrandText._activate(widget), "break")
            with self.assertRaisesRegex(ValueError, "HTTPS"):
                owner.open({"downloadPage": "http://example.invalid/"})
            browser.assert_called_once_with(record["downloadPage"], new=2)
            notice.assert_not_called()
