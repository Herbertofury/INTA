"""Combined destination and rendering regressions for the generated Wiki."""
import runpy
import unittest
from pathlib import Path

CHECK = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/check-wiki.py"))


class WikiCombinedMarkup(unittest.TestCase):
    def test_titled_and_html_links_share_the_actual_heading_and_explicit_anchors(self):
        report = CHECK["inspect"]({
            "wiki/Home.md": (
                '[Command](Guide#run-get-help "Run (Get-Help)")\n'
                '<a href="Guide#proof"><img src="asset.png" alt="Proof"></a>\n'
                '<!-- [Not a live link](Guide#missing) -->\n'
                '`[Not a live link](Guide#missing)`\n'
            ),
            "wiki/Guide.md": "## Run `Get-Help`\n\n<a title='Readback' id='proof'></a>\n",
        }, [], [])
        self.assertEqual(report["errors"], [])
        self.assertEqual((report["inlineLinks"], report["htmlLinks"]), (1, 1))

    def test_comment_heading_does_not_create_a_rendered_anchor(self):
        report = CHECK["inspect"]({
            "wiki/Home.md": "[Example](Guide#internal-draft 'not published')\n",
            "wiki/Guide.md": "# Guide\n\n<!--\n## Internal draft\n-->\n",
        }, [], [])
        self.assertEqual(report["errors"], ["Home: missing anchor Guide#internal-draft"])
