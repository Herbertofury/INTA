"""Keep the upstream report complete and honest on malformed metadata."""
import importlib.util
import io
import json
from pathlib import Path
import unittest


PATH = Path(__file__).resolve().parents[1] / "scripts/check-upstreams.py"
spec = importlib.util.spec_from_file_location("check_upstreams", PATH)
upstreams = importlib.util.module_from_spec(spec)
spec.loader.exec_module(upstreams)


class Reply(io.BytesIO):
    status = 200

    def geturl(self):
        return "https://example.invalid/fixture"


class UpstreamReportTests(unittest.TestCase):
    def probe(self, payload, is_repository=True):
        tool = {
            "id": "fixture", "name": "Fixture", "reviewedAt": "2026-11-01",
            "sourceUrl": "https://github.com/example/fixture" if is_repository else "https://example.invalid/",
            "homepage": "https://example.invalid/",
            "downloadUrl": "https://example.invalid/setup",
        }
        requests = []

        def opener(request, timeout):
            requests.append(request.get_method())
            return Reply(json.dumps(payload).encode())

        result = upstreams.inspect(tool, opener=opener)
        self.assertEqual(requests, ["GET" if is_repository else "HEAD"])
        return result

    def test_malformed_release_metadata_is_unresolved_not_observed(self):
        for payload in ({}, [], None, {"tag_name": " "}, {"tag_name": 1}):
            with self.subTest(payload=payload):
                result = self.probe(payload)
                self.assertEqual(result["status"], "unresolved")
                self.assertNotIn("version", result)

    def test_stable_and_review_only_results_retain_their_meaning(self):
        row = self.probe({"tag_name": "v1.0"})
        self.assertEqual((row["status"], row["version"]), ("release-observed", "v1.0"))
        self.assertEqual(self.probe({"draft": True})["status"], "review-required")
        self.assertEqual(self.probe({"prerelease": True})["status"], "review-required")
        self.assertEqual(self.probe({}, is_repository=False)["status"], "manual-version-review")
