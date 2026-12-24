"""Regression coverage for INTA News publication date boundaries; no network."""
import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from test_hub import ROOT, build
from test_refresh_news import m

A = next(s for s in m.SOURCES if s.id == "bleeping")
B = next(s for s in m.SOURCES if s.id == "krebs")
NOW = dt.datetime(2026, 12, 23, 12, tzinfo=dt.timezone.utc)


def atom(pairs):
    entries = "".join(
        f'<entry><title>{title}</title><link href="/news/{title}"/>'
        f'<published>{date}</published></entry>'
        for title, date in pairs
    )
    return f'<feed xmlns="http://www.w3.org/2005/Atom">{entries}</feed>'.encode()


def rss(pairs):
    entries = "".join(
        f'<item><title>{title}</title><link>https://www.bleepingcomputer.com/news/{title}</link>'
        f'<pubDate>{date}</pubDate></item>'
        for title, date in pairs
    )
    return f'<rss><channel>{entries}</channel></rss>'.encode()


class NewsDateBoundaries(unittest.TestCase):
    def validate(self, result):
        catalog = json.loads((ROOT / "data/news-sources.json").read_text(encoding="utf-8"))
        build.validate_news_digest(result, catalog)

    def test_atom_timezone_overflow_is_item_local(self):
        rows = m.parse_feed(A, atom([
            ("upper", "9999-12-31T23:59:59-01:00"),
            ("lower", "0001-01-01T00:00:00+01:00"),
            ("valid", "2026-12-22T23:15:00-02:00"),
        ]), A.feed)
        self.assertEqual([(x["title"], x["date"]) for x in rows], [("valid", "2026-12-23")])

    def test_rss_bad_date_does_not_stop_other_sources(self):
        with tempfile.TemporaryDirectory() as tmp:
            def fetch(url, *args, **kwargs):
                if url == A.feed:
                    return rss([("bad", "Fri, 31 Dec 9999 23:59:59 -0100"),
                                ("valid", "Tue, 22 Dec 2026 23:15:00 -0200")]), url
                return atom([("other", "2026-12-23")]), url
            path = Path(tmp) / "digest.json"
            result = m.refresh(path, sources=(A, B), fetcher=fetch, now=NOW)
            self.assertEqual({x["title"] for x in result["items"]}, {"valid", "other"})
            self.assertEqual([x["status"] for x in result["sources"]], ["ok", "ok"])
            self.assertEqual(json.loads(path.read_text()), result)
            self.validate(result)

    def test_future_rows_do_not_crowd_out_valid_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            rows = [(f"future{i}", "2026-12-24") for i in range(m.MAX_ITEMS)]
            rows += [("valid", "2026-12-23T00:15:00+02:00"),
                     ("same-day", "2026-12-22T23:15:00-02:00"),
                     ("utc-future", "2026-12-23T23:15:00-02:00")]
            result = m.refresh(Path(tmp) / "digest.json", sources=(A,),
                               fetcher=lambda *args: (atom(rows), A.feed), now=NOW)
            self.assertEqual({(x["title"], x["date"]) for x in result["items"]},
                             {("valid", "2026-12-22"), ("same-day", "2026-12-23")})
            self.validate(result)

    def test_partial_outage_does_not_republish_invalid_retained_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "digest.json"
            prior = {"schemaVersion": 1, "items": [
                {"sourceId": B.id, "title": title, "url": f"https://krebsonsecurity.com/news/{title}",
                 "date": date, "media": []}
                for title, date in [("overflow", "9999-12-31T23:59:59-01:00"),
                                    ("future", "2026-12-24"), ("kept", "2026-12-22")]
            ]}
            path.write_text(json.dumps(prior), encoding="utf-8")
            def fetch(url, *args, **kwargs):
                if url == B.feed:
                    raise OSError("fixture unavailable")
                return atom([("valid", "2026-12-23")]), url
            result = m.refresh(path, sources=(A, B), fetcher=fetch, now=NOW)
            self.assertEqual({x["title"] for x in result["items"]}, {"valid", "kept"})
            self.assertEqual([x["status"] for x in result["sources"]], ["ok", "unavailable"])
            self.validate(result)

    def test_future_editorial_seed_preserves_previous_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            path, seed = Path(tmp) / "digest.json", Path(tmp) / "seed.json"
            path.write_bytes(b"last known good")
            seed.write_text(json.dumps([{"sourceId": "windows-health", "title": "Reviewed",
                "url": "https://learn.microsoft.com/en-us/windows/release-health/",
                "date": "2026-12-24", "media": []}]), encoding="utf-8")
            calls = []
            def fetch(*args):
                calls.append(args)
                return atom([("valid", "2026-12-23")]), A.feed
            with self.assertRaises(m.Unsafe):
                m.refresh(path, sources=(A,), fetcher=fetch, now=NOW, seed=seed)
            self.assertEqual(calls, [])
            self.assertEqual(path.read_bytes(), b"last known good")

    def test_clock_crossing_preserves_completion_timestamp(self):
        real = dt.datetime
        earlier = real(2026, 12, 23, 23, 59, 59, tzinfo=dt.timezone.utc)
        later = real(2026, 12, 24, 0, 0, 1, tzinfo=dt.timezone.utc)
        for start, end in ((earlier, later), (later, earlier)):
            class Clock(real):
                times = iter([start, end])
                @classmethod
                def now(cls, *args):
                    return next(cls.times)
            with self.subTest(start=start), tempfile.TemporaryDirectory() as tmp, patch.object(m.dt, "datetime", Clock):
                result = m.refresh(Path(tmp) / "digest.json", sources=(A,),
                    fetcher=lambda *args: (atom([("today", "2026-12-23"), ("next", "2026-12-24")]), A.feed))
                self.assertEqual({x["title"] for x in result["items"]}, {"today"})
                self.assertEqual(result["generatedAt"], end.strftime("%Y-%m-%dT%H:%M:%SZ"))
                self.assertEqual(result["sources"][0]["lastSuccessfulCheckAt"], result["generatedAt"])
                self.validate(result)

    def test_backward_clock_cannot_silently_drop_editorial_seed(self):
        real = dt.datetime
        times = iter([real(2026, 12, 24, 0, 0, 1, tzinfo=dt.timezone.utc),
                      real(2026, 12, 23, 23, 59, 59, tzinfo=dt.timezone.utc)])
        class Clock(real):
            @classmethod
            def now(cls, *args):
                return next(times)
        with tempfile.TemporaryDirectory() as tmp:
            path, seed = Path(tmp) / "digest.json", Path(tmp) / "seed.json"
            path.write_bytes(b"last known good")
            seed.write_text(json.dumps([{"sourceId": "windows-health", "title": "Reviewed",
                "url": "https://learn.microsoft.com/en-us/windows/release-health/",
                "date": "2026-12-24", "media": []}]), encoding="utf-8")
            with patch.object(m.dt, "datetime", Clock), self.assertRaisesRegex(m.Unsafe, "editorial seed date"):
                m.refresh(path, sources=(A,), seed=seed,
                          fetcher=lambda *args: (atom([("valid", "2026-12-23")]), A.feed))
            self.assertEqual(path.read_bytes(), b"last known good")
