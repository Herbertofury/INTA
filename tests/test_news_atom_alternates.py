"""Preserve Atom stories when one alternate link cannot be used."""
import datetime as dt
import importlib.util
from pathlib import Path
import tempfile
import unittest


spec = importlib.util.spec_from_file_location(
    "refresh_news", Path(__file__).resolve().parents[1] / "scripts/refresh-news.py")
news = importlib.util.module_from_spec(spec)
spec.loader.exec_module(news)
SOURCE = news.Source("publisher", "https://publisher.example/atom", frozenset({"publisher.example"}))
GOOD = '<link rel="alternate" type="text/html" href="/story?utm_source=feed&amp;keep=1#section"/>'
BAD = '<link rel="alternate" type="application/xhtml+xml" hreflang="fr" href="https://other.example/story"/>'
CANONICAL = "https://publisher.example/story?keep=1"


def entry(links, title="Headline"):
    return f"<entry><title>{title}</title>{links}<updated>2026-12-18T12:00:00Z</updated></entry>"


def feed(*entries):
    return ('<feed xmlns="http://www.w3.org/2005/Atom">' + "".join(entries) + "</feed>").encode()


class AtomAlternates(unittest.TestCase):
    def test_ineligible_alternate_does_not_hide_valid_sibling_link(self):
        for first in (BAD, '<link rel="alternate" hreflang="en" href=""/>',
                      '<link rel="alternate" hreflang="en" href="http://publisher.example/story"/>',
                      '<link rel="alternate" hreflang="en" href="https://user@publisher.example/story"/>'):
            with self.subTest(first=first):
                rows = news.parse_feed(SOURCE, feed(entry(first + GOOD)), SOURCE.feed)
                self.assertEqual([row["url"] for row in rows], [CANONICAL])

    def test_keeps_first_eligible_link_and_rejects_non_article_links(self):
        later = '<link rel="alternate" hreflang="en" href="/wrong-choice"/>'
        not_articles = ('<link rel="self" href="/self"/>'
                        '<link rel="alternate" href="/pdf" type="application/pdf"/>'
                        '<link rel="enclosure" href="/film.mp4" type="video/mp4"/>')
        rows = news.parse_feed(SOURCE, feed(entry(not_articles + BAD, "Skip"),
                                            entry(GOOD + later)), SOURCE.feed)
        self.assertEqual([row["url"] for row in rows], [CANONICAL])

    def test_refresh_keeps_story_identity_and_digest(self):
        now = dt.datetime(2026, 12, 18, 13, tzinfo=dt.timezone.utc)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for path, links in ((root / "clean.json", GOOD), (root / "fallback.json", BAD + GOOD)):
                news.refresh(path, sources=(SOURCE,), now=now,
                             fetcher=lambda *_: (feed(entry(links)), SOURCE.feed))
            self.assertEqual((root / "clean.json").read_bytes(), (root / "fallback.json").read_bytes())
