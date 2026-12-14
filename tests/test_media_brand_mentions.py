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

    def creator_buttons(self, platform):
        spec = importlib.util.spec_from_file_location("creator", ROOT / "media/inta-media.py")
        creator = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {"webbrowser": self.ui.webbrowser}):
            spec.loader.exec_module(creator)
        creator.os = SimpleNamespace(name=platform, startfile=Mock(side_effect=AssertionError("unexpected launch")))
        creator.subprocess = Mock(Popen=Mock(side_effect=AssertionError("unexpected launch")))
        root, picker, ttk = Mock(), Mock(), Mock()
        root.winfo_screenwidth.return_value = 1024
        root.winfo_screenheight.return_value = 768
        root.grab_current.return_value = None
        owner = object.__new__(self.ui.BrandUI)
        owner.root, owner.text, owner.askyesnocancel = root, Mock(), Mock(return_value=False)
        buttons = []

        def register(parent, **options):
            if options["text"] == "Open / download":
                buttons.append(options["command"])
            return Mock()

        ttk.Button.side_effect = register
        modules = {
            "tkinter": SimpleNamespace(Tk=lambda: root, ttk=ttk, filedialog=picker, StringVar=Mock()),
            "inta_brand_ui": SimpleNamespace(BrandUI=Mock(return_value=owner), ScrollableFrame=Mock()),
            "inta_optics_ui": SimpleNamespace(OpticalHeader=Mock()),
        }
        with patch.dict(sys.modules, modules), patch.object(sys, "path", sys.path.copy()):
            creator.build_app()
        self.assertEqual(len(buttons), 2)
        return owner, picker, buttons

    def test_creator_page_buttons_keep_default_browser_context_and_report_failure(self):
        urls = ("https://www.ventoy.net/en/download.html", "https://rufus.ie/en/")
        for platform in ("nt", "posix"):
            owner, picker, buttons = self.creator_buttons(platform)
            for click, url in zip(buttons, urls):
                for outcome in (True, False, self.ui.webbrowser.Error("private"), OSError("private")):
                    with (
                        self.subTest(platform=platform, url=url, outcome=outcome),
                        patch.object(self.error_box, "showerror") as notice,
                        patch.object(self.ui.webbrowser, "open", side_effect=[outcome]) as browser,
                    ):
                        owner.askyesnocancel.reset_mock()
                        click()
                        self.assertEqual(owner.askyesnocancel.call_count, int(platform == "nt" or url == urls[0]))
                        browser.assert_called_once()
                        self.assertEqual(browser.call_args.args, (url,))
                        self.assertEqual(browser.call_args.kwargs.get("new", 0), 0)
                        if outcome is True:
                            notice.assert_not_called()
                        else:
                            notice.assert_called_once()
                            self.assertIs(notice.call_args.kwargs["parent"], owner.root)
                            self.assertTrue(notice.call_args.args[1].endswith(url))
                            self.assertNotIn("private", str(notice.call_args))
            picker.askopenfilename.assert_not_called()

    def test_creator_chooser_cancel_does_not_open_a_page(self):
        with patch.object(self.ui.webbrowser, "open") as browser, patch.object(self.error_box, "showerror") as notice:
            for platform in ("nt", "posix"):
                owner, picker, buttons = self.creator_buttons(platform)
                picker.askopenfilename.return_value = ""
                for click in buttons if platform == "nt" else buttons[:1]:
                    owner.askyesnocancel.return_value = None
                    click()
                    picker.askopenfilename.assert_not_called()
                    owner.askyesnocancel.return_value = True
                    click()
                    picker.askopenfilename.assert_called_once()
                    picker.askopenfilename.reset_mock()
            browser.assert_not_called()
            notice.assert_not_called()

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
