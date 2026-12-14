import os
from pathlib import Path
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "media"))
try:
    import tkinter as tk
    import inta_optics_ui as optics
    from inta_optics_ui import OpticalHeader, PROFILES, SETTLE_MS, software_cell
except ImportError:
    tk = None
    # The settings parser needs only the base class at import time, not a GUI.
    with mock.patch.dict(sys.modules, {"tkinter": SimpleNamespace(ttk=SimpleNamespace(Frame=object))}):
        import inta_optics_ui as optics


class AccessibilitySettingsTests(unittest.TestCase):
    def accessibility(self, document=None, **overrides):
        with tempfile.TemporaryDirectory() as folder:
            if document is not None:
                path = Path(folder) / "xfce4/xfconf/xfce-perchannel-xml/xsettings.xml"
                path.parent.mkdir(parents=True)
                path.write_bytes(document)
            environment = {"XDG_CONFIG_HOME": folder, **overrides}
            with mock.patch.object(optics, "os", SimpleNamespace(name="posix", environ=environment)), \
                 mock.patch.object(optics, "sys", SimpleNamespace(platform="linux")):
                return optics.system_accessibility()

    def test_invalid_optional_xfce_settings_keep_defaults_and_overrides(self):
        for document in (None, b"<channel>", b'<?xml version="1.0" encoding="unknown-encoding"?><channel/>',
                         b'<?xml version="1.0" encoding="UTF-7"?><channel/>'):
            with self.subTest(document=document):
                self.assertEqual(self.accessibility(document), (False, False))
                self.assertEqual(self.accessibility(document, INTA_REDUCED_MOTION="1"), (False, True))
                self.assertEqual(self.accessibility(document, INTA_HIGH_CONTRAST="1"), (True, False))
                self.assertEqual(self.accessibility(document, GTK_THEME="HighContrast",
                                                    GTK_ANIMATION_DURATION_FACTOR="0"), (True, True))

    def test_xfce_config_uses_home_only_when_xdg_is_empty_or_unset(self):
        home = Path("/fixture/home")
        channel = optics.ElementTree.fromstring(
            '<channel><property name="ThemeName" value="High-Contrast"/>'
            '<property name="EnableAnimations" value="false"/></channel>')
        for config in ("/fixture/explicit config", "", None):
            environment = {} if config is None else {"XDG_CONFIG_HOME": config}
            with (
                self.subTest(config=config),
                mock.patch.object(optics, "os", SimpleNamespace(name="posix", environ=environment)),
                mock.patch.object(optics, "sys", SimpleNamespace(platform="linux")),
                mock.patch.object(optics.Path, "home", return_value=home) as lookup,
                mock.patch.object(optics.ElementTree, "parse", return_value=channel) as parse,
            ):
                if config:
                    lookup.side_effect = RuntimeError("No home directory")
                self.assertEqual(optics.system_accessibility(), (True, True))
                base = Path(config) if config else home / ".config"
                parse.assert_called_once_with(base / "xfce4/xfconf/xfce-perchannel-xml/xsettings.xml")
                self.assertEqual(lookup.call_count, 0 if config else 1)

    def test_valid_xfce_settings_still_apply(self):
        document = (b'<channel><property name="ThemeName" value="High-Contrast"/>'
                    b'<property name="EnableAnimations" value="false"/></channel>')
        self.assertEqual(self.accessibility(document), (True, True))
        normal = document.replace(b"High-Contrast", b"Default").replace(b"false", b"true")
        self.assertEqual(self.accessibility(normal), (False, False))
        self.assertEqual(self.accessibility(normal, INTA_HIGH_CONTRAST="1", INTA_REDUCED_MOTION="1"), (True, True))


class AppearanceSaveTests(unittest.TestCase):
    def test_save_errors_keep_the_selection_visible_and_clear_after_a_successful_retry(self):
        for stage in ("directory", "temporary", "write", "close", "replace", "cleanup"):
            with self.subTest(stage=stage):
                header = mock.Mock(impulses=[1])
                header.profile.get.return_value = "Classic"
                path = mock.Mock()
                temporary = mock.MagicMock()
                temporary.name = "private-name"
                create = mock.Mock(return_value=temporary)
                replace = mock.Mock()
                failure = {
                    "directory": header.settings.parent.mkdir, "temporary": create,
                    "write": temporary.write, "close": temporary.__exit__,
                    "replace": replace, "cleanup": path.unlink,
                }[stage]
                failure.side_effect = OSError("private detail")
                with (
                    mock.patch.object(optics, "Path", return_value=path),
                    mock.patch.object(optics.tempfile, "NamedTemporaryFile", create),
                    mock.patch.object(optics.os, "replace", replace),
                ):
                    optics.OpticalHeader.choose(header)
                    # Cleanup after a completed replacement is not a failed save.
                    status = "Appearance" if stage == "cleanup" else "Appearance\nNot saved"
                    header.profile_label.configure.assert_called_once_with(text=status)
                    header.profile.set.assert_not_called()
                    header.queue.assert_called_once_with()
                    self.assertEqual(header.impulses, [])
                    if stage not in ("directory", "temporary"):
                        path.unlink.assert_called_once_with(missing_ok=True)

                    failure.side_effect = None
                    optics.OpticalHeader.choose(header)
                    header.profile_label.configure.assert_called_with(text="Appearance")
                    temporary.write.assert_called_with("Classic\n")
                    replace.assert_called_with(path, header.settings)
                    self.assertEqual(header.queue.call_count, 2)


@unittest.skipUnless(tk, "Python Tk is required")
class SoftwareFieldTests(unittest.TestCase):
    def test_touch_rest_and_static_profiles(self):
        event = 32768 | (32768 << 16) | (250 << 32) | (255 << 48)
        for profile in range(5):
            idle = [software_cell(x, y, 32, 8, profile, 0, 0) for y in range(8) for x in range(32)]
            moving = [software_cell(x,y,32,8,profile,event,0) for y in range(8) for x in range(32)]
            self.assertEqual(idle == moving, profile >= 2)
            self.assertTrue(all(not value or chr(value >> 24).isalnum() for value in idle))
            self.assertEqual(any(idle), profile < 4)

    @unittest.skipUnless(os.environ.get("DISPLAY"), "run under Xvfb or X11 to exercise real Tk")
    def test_profiles_persist_and_events_stop(self):
        with tempfile.TemporaryDirectory() as folder:
            root = tk.Tk()
            self.addCleanup(root.destroy)
            root.geometry("550x160")
            config = Path(folder) / "profile"
            panel = OpticalHeader(root, library=Path(folder) / "missing.so", settings=config)
            panel.pack(fill="both", expand=True)
            root.update()
            self.assertIsNone(panel.native)
            self.assertGreater(len(panel.cells), 12)
            for value in PROFILES:
                panel.profile.set(value)
                panel.choose()
                root.update()
                self.assertEqual(config.read_text().strip(), value)
                self.assertEqual(bool(panel.cells), value != "Classic")
            panel.profile.set(PROFILES[0])
            panel.choose()
            root.update()
            panel.canvas.event_generate("<ButtonPress-1>", x=40, y=30)
            root.update()
            self.assertTrue(panel.impulses)
            self.assertIsNotNone(panel.pending)
            panel.impulses = [(when - SETTLE_MS/1000, bits) for when,bits in panel.impulses]
            root.after(50, root.quit)
            root.mainloop()
            self.assertIsNone(panel.pending)
            panel.high_contrast = True
            panel.queue()
            root.update()
            self.assertFalse(panel.cells)
