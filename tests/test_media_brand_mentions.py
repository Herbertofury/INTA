"""Native Recovery messages use the offline registry, never a live publisher."""
import importlib.util
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


class MediaBrandMentions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location("media_brands", ROOT / "media/inta_brand_ui.py")
        ui = importlib.util.module_from_spec(spec)
        # Only the widget base classes are needed to import the registry on headless CI.
        tk = SimpleNamespace(Text=object, font=None, ttk=SimpleNamespace(Frame=object))
        with patch.dict(sys.modules, {"tkinter": tk}):
            spec.loader.exec_module(ui)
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
