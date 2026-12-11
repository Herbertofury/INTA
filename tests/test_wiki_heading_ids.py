"""Regression coverage for links to automatically numbered Wiki headings."""
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("check_wiki", ROOT / "scripts/check-wiki.py")
audit = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(audit)


class WikiHeadingIds(unittest.TestCase):
    def test_existing_numbered_heading_is_not_reused_by_a_duplicate(self):
        pages = {
            "wiki/Home.md": f"[Second result]({audit.WIKI}/Diagnostics#results-2)\n",
            "wiki/Diagnostics.md": "## Results\n\n## Results 1\n\n## Results\n",
        }
        self.assertEqual(audit.inspect(pages, {}, [])["errors"], [])
        self.assertEqual(audit.anchors(pages["wiki/Diagnostics.md"]),
                         {"results", "results-1", "results-2"})

    def test_suffix_collision_is_resolved_in_document_order(self):
        text = "## Results\n\n## Results\n\n## Results 1\n\n## Results\n"
        self.assertEqual(audit.anchors(text),
                         {"results", "results-1", "results-1-1", "results-2"})

    def test_custom_anchor_does_not_consume_automatic_suffix(self):
        text = '<a name="results-1"></a>\n\n## Results\n\n## Results\n'
        self.assertEqual(audit.anchors(text), {"results", "results-1"})

    def test_fenced_headings_and_unallocated_suffix_are_not_destinations(self):
        pages = {"wiki/Home.md": "## Results\n\n```md\n## Results\n```\n\n[Typo](#results-1)\n"}
        self.assertEqual(audit.inspect(pages, {}, [])["errors"],
                         ["Home: missing anchor Home#results-1"])
