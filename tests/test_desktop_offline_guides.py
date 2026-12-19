"""Offline Markdown paths must resolve on disk, not just through GitHub Wiki."""
from pathlib import Path
import runpy
import shutil
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
offline_guides = runpy.run_path(str(ROOT / "native/release/offline.py"))["offline_guides"]


class OfflineGuidesTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.out = Path(temp.name)
        self.wiki = self.out / "wiki"
        self.wiki.mkdir()

    def test_real_home_and_sidebar_link_to_shipped_pages(self):
        for name in ("Home.md", "_Sidebar.md", "Service-Map.md", "Job-printer-repair.md"):
            shutil.copyfile(ROOT / "wiki" / name, self.wiki / name)
        offline_guides(self.out)
        for name, slug in (("Home.md", "Service-Map"), ("Home.md", "Job-printer-repair"),
                           ("_Sidebar.md", "Service-Map")):
            page = (self.wiki / name).read_text(encoding="utf8")
            self.assertTrue(f"]({slug}.md)" in page, f"{name} did not link to {slug}.md")
            self.assertFalse(f"]({slug})" in page, f"{name} retained a bare {slug} destination")

    def test_only_bare_wiki_destinations_with_a_local_page_change(self):
        (self.wiki / "Tools.md").write_text("Tools")
        (self.wiki / "Notes.md").write_text("Notes")
        (self.wiki / "Notes").write_text("Existing extensionless file")
        unchanged = (
            "[Anchor](#Tools) [Unknown](Missing) [Real](Notes) [Local](Tools.md)\n"
            "[Path](../Tools) [Root](/Tools) [Vendor](https://example.org/Tools#topic)\n"
            "![Image](Tools) \\[Escaped](Tools) `[Code](Tools)`\n"
            "    [Indented](Tools)\n~~~md\n[Example](Tools)\n~~~\n"
        )
        home = self.wiki / "Home.md"
        home.write_text(
            "[Help](Tools#topic)\n"
            "[Existing](https://github.com/Herbertofury/INTA/wiki/Tools#topic)\n"
            "[Hub](https://herbertofury.github.io/INTA/#news)\n" + unchanged
        )
        book = self.out / "docs/runbooks/example.md"
        book.parent.mkdir(parents=True)
        book.write_text("[Help](Tools#topic)\n")
        for _ in range(2):
            offline_guides(self.out)
            self.assertEqual(
                home.read_text(),
                "[Help](Tools.md#topic)\n[Existing](Tools.md#topic)\n"
                "[Hub](../site/index.html#news)\n" + unchanged,
            )
            self.assertEqual(book.read_text(), "[Help](Tools#topic)\n")
