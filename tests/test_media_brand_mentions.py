"""Native Recovery messages use the offline registry, never a live publisher."""
import importlib.util
import itertools
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]


class HeadlessFrame:
    def __init__(self, parent, **_options):
        self.master = parent
        self.bind = Mock()

    def winfo_toplevel(self):
        return self.master


class HeadlessText:
    """Record widget bindings and distinct text ranges without starting Tk."""

    def __init__(self, parent, **_options):
        self.master = parent
        self.handlers = {}
        self.bind = self.handlers.__setitem__
        self.index = Mock(side_effect=itertools.count())
        for method in ("insert", "image_create", "tag_configure", "tag_add", "tag_remove", "tag_bind",
                       "configure", "after_idle", "tk_focusNext", "tk_focusPrev", "focus_set"):
            setattr(self, method, Mock())

    def emit(self, event):
        return self.handlers[event](None)


class MediaBrandMentions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location("media_brands", ROOT / "media/inta_brand_ui.py")
        ui = importlib.util.module_from_spec(spec)
        # Stub Tk and the native error box, including on CI hosts without a display.
        tk = SimpleNamespace(Text=HeadlessText, font=SimpleNamespace(Font=Mock()),
                             messagebox=Mock(), ttk=SimpleNamespace(Frame=HeadlessFrame))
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

    def brand_text(self, value):
        owner = Mock(resources=self.resources)
        return self.ui.BrandText(None, owner, value, font="fake", foreground="white", background="black", icon_size=22)

    def viewport(self):
        handlers = {}
        root = SimpleNamespace(bind=lambda event, callback, **_: handlers.setdefault(event, callback))
        canvas = Mock(top=0)
        with (
            patch.object(self.ui.tk, "Canvas", return_value=canvas, create=True),
            patch.object(self.ui.ttk, "Scrollbar", create=True),
        ):
            frame = self.ui.ScrollableFrame(root)
        canvas.master = frame
        canvas.winfo_height.return_value = 160
        canvas.canvasy.side_effect = lambda y: canvas.top + y
        canvas.yview_moveto.side_effect = lambda fraction: setattr(canvas, "top", round(fraction * 1200))
        frame.content.winfo_height = lambda: 1200
        frame.content.winfo_rooty = lambda: -canvas.top
        return frame, handlers["<FocusIn>"]

    def test_wrapped_line_stays_visible_after_reverse_entry_and_focus_return(self):
        frame, focus = self.viewport()
        text, after = self.brand_text("Ventoy and TestDisk"), self.brand_text("PhotoRec")
        text.master = frame.content
        text.winfo_ismapped = lambda: True
        text.winfo_rooty = lambda: 260 - frame.canvas.top
        text.winfo_height = lambda: 620
        text.dlineinfo = lambda index: (0, 20 if index == text.links[0]["start"] else 460, 90, 20, 8)
        after.tk_focusPrev.return_value = text
        after.emit("<FocusIn>")
        after.emit("<Shift-Tab>")
        text.focus_set.assert_called_once()
        for top in (0, 700, 950):
            with self.subTest(top=top):
                frame.canvas.top = top
                text.emit("<FocusIn>")
                # Simulate the widget and toplevel bindings for the same focus event.
                focus(SimpleNamespace(widget=text))
                self.assertEqual(text.active_link, 1)
                self.assertLessEqual(frame.canvas.top, 720)
                self.assertGreaterEqual(frame.canvas.top + 160, 740)
                if top == 700:
                    self.assertEqual(frame.canvas.top, top)
                text.emit("<FocusOut>")
        text.emit("<FocusIn>")
        text.emit("<ISO_Left_Tab>")
        self.assertEqual(text.active_link, 0)
        self.assertLessEqual(frame.canvas.top, 280)
        self.assertGreaterEqual(frame.canvas.top + 160, 300)
        text.emit("<Tab>")
        self.assertEqual(text.active_link, 1)
        self.assertLessEqual(frame.canvas.top, 720)
        self.assertGreaterEqual(frame.canvas.top + 160, 740)
        text.owner.open.assert_not_called()
        after.owner.open.assert_not_called()

    def test_toplevel_still_reveals_ordinary_controls(self):
        frame, focus = self.viewport()
        button = SimpleNamespace(master=frame.content, winfo_ismapped=lambda: True,
                                 winfo_rooty=lambda: 950 - frame.canvas.top, winfo_height=lambda: 30)
        focus(SimpleNamespace(widget=button))
        self.assertLessEqual(frame.canvas.top, 950)
        self.assertGreaterEqual(frame.canvas.top + 160, 980)

    def test_transient_focus_restores_the_highlight_and_explicit_keyboard_target(self):
        text = self.brand_text("Use ddrescue, YARA, Sleuth Kit, dislocker, tcpdump and other CLI tools.")
        text.emit("<FocusIn>")
        self.assertEqual(text.active_link, 0)
        for _ in range(2):
            self.assertEqual(text.emit("<Tab>"), "break")
        target = text.links[2]
        self.assertEqual(target["record"]["id"], "app-sleuth-kit")
        self.assertEqual(text.emit("<Return>"), "break")
        text.emit("<FocusOut>")
        text.emit("<FocusIn>")
        text.owner.open.assert_called_once_with(target["record"])
        text.tag_add.assert_called_with("keyboard-brand", target["start"], target["end"])
        self.assertEqual(text.emit("<space>"), "break")
        self.assertEqual(text.owner.open.call_count, 2)
        text.owner.open.assert_called_with(target["record"])

    def test_tab_leaves_the_group_and_reverse_traversal_enters_from_the_end(self):
        before, after = self.brand_text("Ventoy and TestDisk"), self.brand_text("PhotoRec")
        before.tk_focusNext.return_value = after
        after.tk_focusPrev.return_value = before
        before.emit("<FocusIn>")
        before.emit("<Tab>")
        self.assertEqual(before.emit("<Tab>"), "break")
        after.focus_set.assert_called_once_with()
        after.emit("<FocusIn>")
        self.assertEqual(after.active_link, 0)
        self.assertEqual(after.emit("<Shift-Tab>"), "break")
        before.focus_set.assert_called_once_with()
        before.emit("<FocusIn>")
        self.assertEqual(before.active_link, 1)
        self.assertEqual(before.emit("<ISO_Left_Tab>"), "break")
        self.assertEqual(before.active_link, 0)
        self.assertEqual(before.emit("<Shift-Tab>"), "break")
        before.tk_focusPrev.return_value.focus_set.assert_called_once_with()
        before.emit("<FocusIn>")
        self.assertEqual(before.active_link, 0)
        before.owner.open.assert_not_called()
        after.owner.open.assert_not_called()

    def test_only_a_real_tab_exit_resets_the_next_ordinary_entry(self):
        text = self.brand_text("Ventoy and TestDisk")
        text.emit("<FocusIn>")
        text.emit("<Tab>")
        for target in (None, text):
            text.tk_focusNext.return_value = target
            self.assertEqual(text.emit("<Tab>"), "break")
            self.assertEqual(text.active_link, 1)
        button = Mock()
        text.tk_focusNext.return_value = button
        text.emit("<Tab>")
        button.focus_set.assert_called_once_with()
        text.emit("<FocusOut>")
        text.emit("<FocusIn>")
        self.assertEqual(text.active_link, 0)
        text.owner.open.assert_not_called()

    def test_plain_text_stays_out_of_keyboard_navigation(self):
        text = self.brand_text("No links")
        text.configure.assert_called_once_with(state="disabled", takefocus=False)
        text.emit("<FocusIn>")
        self.assertEqual(text.emit("<Return>"), "break")
        text.owner.open.assert_not_called()
