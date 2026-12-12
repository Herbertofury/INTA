"""The Wiki link gate must check rendered destinations, not example markup."""

import runpy
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHECK = runpy.run_path(str(ROOT / "scripts/check-wiki.py"))


class ExplicitWikiAnchors(unittest.TestCase):
    def report(self, section):
        pages = {
            "wiki/Home.md": "# Home\n\n[See the destination](Guide#sample)\n",
            "wiki/Guide.md": "# Guide\n\n" + section + "\n",
        }
        return CHECK["inspect"](pages, [], [])

    def test_example_markup_cannot_satisfy_an_actual_link(self):
        for sample in (
            '```html\n<a id="sample"></a>\n```',
            '~~~html\n<a id="sample"></a>\n~~~',
            '    <a id="sample"></a>',
            'Use `<a id="sample"></a>` in the example.',
            '<!-- <a id="sample"></a> -->',
        ):
            with self.subTest(sample=sample):
                self.assertEqual(self.report(sample)["errors"], ["Home: missing anchor Guide#sample"])

    def test_visible_anchors_and_headings_still_open(self):
        for sample in (
            '<a id="sample"></a>',
            "<a name='sample'></a>",
            '<a title="Jump target" id="sample"></a>',
            '<A NAME="sample"></A>',
            "## Sample",
        ):
            with self.subTest(sample=sample):
                self.assertEqual(self.report(sample)["errors"], [])

    def test_ignored_examples_do_not_hide_a_real_anchor_later_on(self):
        section = '```html\n<a name="sample"></a>\n```\n\n<a id="sample"></a>'
        report = self.report(section)
        self.assertEqual(report["inlineLinks"], 1)
        self.assertEqual(report["errors"], [])
