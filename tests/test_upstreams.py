"""Verify upstream reporting on synthetic publisher responses, without network."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("check_upstreams", ROOT / "scripts/check-upstreams.py")
upstream = importlib.util.module_from_spec(spec)
spec.loader.exec_module(upstream)

STABLE = {"draft": False, "prerelease": False, "tag_name": "v2.0",
          "published_at": "2026-11-26T00:00:00Z",
          "html_url": "https://github.com/fixture/observed/releases/tag/v2.0"}


def tool(name, github=True):
    return {"id": name, "name": name, "reviewedAt": "2026-11-26",
            "sourceUrl": f"https://github.com/fixture/{name}" if github else "https://example.invalid",
            "homepage": "https://example.invalid", "downloadUrl": f"https://example.invalid/{name}"}


class Response(io.BytesIO):
    status = 200

    def __init__(self, url, data):
        super().__init__(data)
        self.url = url

    def geturl(self):
        return self.url


class UpstreamResponseTests(unittest.TestCase):
    def fixture(self, value):
        return upstream.inspect(tool("mismatch"), opener=lambda request, **_:
                                Response(request.full_url, json.dumps(value).encode()))

    def test_incomplete_records_never_claim_a_release(self):
        cases = [None, [], {}, {"message": "unexpected"}, {**STABLE, "draft": 0},
                 {**STABLE, "tag_name": ""}, {**STABLE, "html_url": None},
                 {**STABLE, "html_url": "https://example.invalid/fixture/tool/releases/tag/v2.0"},
                 {**STABLE, "published_at": "2026-02-30T00:00:00Z"},
                 {**STABLE, "published_at": "2026-11-26"}]
        for payload in cases:
            with self.subTest(payload=payload):
                result = self.fixture(payload)
                self.assertEqual(result["status"], "unresolved")
                self.assertEqual(result["httpStatus"], 200)
                self.assertNotIn("version", result)
                self.assertNotIn("releaseUrl", result)

    def test_explicit_nonstable_is_still_review_required(self):
        for flag in ("draft", "prerelease"):
            res = self.fixture({**STABLE, flag: True, "published_at": None})
            self.assertEqual(res["status"], "review-required")
            self.assertNotIn("version", res)

    def test_concurrent_cli_keeps_every_row_and_exits_with_existing_unresolved_code(self):
        fixtures = {"incomplete": b"[]", "bad-json": b"<html>fixture</html>",
                    "deep": b"[" * 12000 + b"null" + b"]" * 12000, "observed": json.dumps(STABLE).encode(),
                    "vendor": b""}
        names = list(fixtures)
        called = []

        def opener(request, timeout):
            parts = urlparse(request.full_url).path.strip("/").split("/")
            name = parts[2] if request.get_method() == "GET" else parts[0]
            called.append((name, request.get_method(), timeout))
            return Response(request.full_url, fixtures[name])

        from functools import partial
        inspect = upstream.inspect
        with tempfile.TemporaryDirectory() as dest:
            path = Path(dest)
            catalog, report = path / "catalog.json", path / "report.json"
            catalog.write_text(json.dumps([tool(n, n != "vendor") for n in names]), encoding="utf-8")
            with patch.object(upstream, "inspect", partial(inspect, opener=opener)), patch(
                "sys.argv", ["check-upstreams.py", "--catalog", str(catalog), "--output", str(report),
                             "--workers", "3", "--timeout", "5"]
            ), contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit) as exit_result:
                upstream.main()
            self.assertEqual(exit_result.exception.code, 2)
            actual = json.loads(report.read_text())
        self.assertEqual(actual["expected"], len(names))
        self.assertEqual(actual["reported"], len(names))
        self.assertFalse(actual["installed"])
        self.assertEqual(actual["unresolved"], 3)
        self.assertEqual([r["id"] for r in actual["results"]], names)
        self.assertEqual([r["status"] for r in actual["results"]],
                         ["unresolved", "unresolved", "unresolved", "release-observed", "manual-version-review"])
        self.assertEqual(actual["results"][3]["version"], "v2.0")
        self.assertCountEqual(called, [(n, "HEAD" if n == "vendor" else "GET", 5) for n in names])
