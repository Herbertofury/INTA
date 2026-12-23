"""Offline Markdown paths must resolve on disk, not just through GitHub Wiki."""
from pathlib import Path
import re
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

    def test_packaged_capability_guide_links_to_local_recipe_and_online_sources(self):
        source = ROOT / "native/capabilities"
        examples = self.out / "examples"
        examples.mkdir()
        guide = examples / "capabilities.md"
        recipe = "verify-workstation-basics.json"
        shutil.copyfile(source / "README.md", guide)
        shutil.copyfile(source / "examples" / recipe, examples / recipe)
        original = guide.read_text(encoding="utf8")
        offline_guides(self.out)
        result = guide.read_text(encoding="utf8")
        self.assertIn("source checkout", result)
        self.assertEqual(result.split("~~~")[1::2], original.split("~~~")[1::2])
        links = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
        before, after = links.findall(original), links.findall(result)
        self.assertEqual(len(before), len(after))
        for (label, target), actual in zip(before, after):
            with self.subTest(target=target):
                if target.startswith("https://"):
                    self.assertEqual(actual, (label, target))
                elif target == "examples/" + recipe:
                    self.assertEqual(actual, (label + " (bundled)", recipe))
                    self.assertEqual((examples / actual[1]).read_bytes(), (source / target).read_bytes())
                else:
                    path = (source / target).resolve().relative_to(ROOT).as_posix()
                    url = "https://github.com/Herbertofury/INTA/blob/main/" + path
                    self.assertEqual(actual, (label + " (online)", url))
        self.assertIn(("Example recipe (bundled)", recipe), after)
        offline_guides(self.out)
        self.assertEqual(guide.read_text(encoding="utf8"), result)

    def test_capability_guide_leaves_other_links_and_examples_alone(self):
        examples = self.out / "examples"
        examples.mkdir()
        guide = examples / "capabilities.md"
        inert = (
            "[Other](notes.md) [Anchor](#usage) [Section](../../data/tools.json#tools)\n"
            "[Missing recipe](examples/verify-workstation-basics.json)\n"
            "![Image](../../data/tools.json) \\[Escaped](../../data/tools.json)\n"
            "`[Code](../../data/tools.json)`\n    [Indented](../../data/tools.json)\n"
            "~~~md\n[Fenced](../../data/tools.json)\n~~~\n"
        )
        guide.write_text(inert + "[Catalog](../../data/tools.json)\n")
        offline_guides(self.out)
        catalog = "[Catalog (online)](https://github.com/Herbertofury/INTA/blob/main/data/tools.json)\n"
        self.assertEqual(guide.read_text(), inert + catalog)

    def test_maintainer_reference_without_bundled_data_has_explicit_online_target(self):
        name = "Maintaining-the-Hub.md"
        path = self.wiki / name
        shutil.copyfile(ROOT / "wiki" / name, path)
        source = path.read_text(encoding="utf8")
        self.assertIn("[reputation-sources.json](../data/reputation-sources.json)", source)
        self.assertTrue((ROOT / "data/reputation-sources.json").is_file())
        offline_guides(self.out)
        result = path.read_text(encoding="utf8")
        self.assertIn("[reputation-sources.json (online)](https://github.com/Herbertofury/INTA/blob/main/data/reputation-sources.json)", result)
        self.assertNotIn("](../data/reputation-sources.json)", result)
        offline_guides(self.out)
        self.assertEqual(path.read_text(encoding="utf8"), result)

    def test_reputation_link_keeps_local_data_and_literal_examples(self):
        page = self.wiki / "Home.md"
        reference = "[Sources](../data/reputation-sources.json)"
        inert = "`" + reference + "`\n    " + reference + "\n~~~md\n" + reference + "\n~~~\n"
        page.write_text(reference + "\n" + inert, encoding="utf8")
        data = self.out / "data"
        data.mkdir()
        (data / "reputation-sources.json").write_text("{}", encoding="utf8")
        offline_guides(self.out)
        self.assertEqual(page.read_text(encoding="utf8"), reference + "\n" + inert)
        (data / "reputation-sources.json").unlink()
        offline_guides(self.out)
        self.assertEqual(page.read_text(encoding="utf8"),
                         "[Sources (online)](https://github.com/Herbertofury/INTA/blob/main/data/reputation-sources.json)\n" + inert)
