"""Keep the upstream report complete and honest on malformed metadata."""
from contextlib import redirect_stderr, redirect_stdout
import importlib.util
import io
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch


PATH = Path(__file__).resolve().parents[1] / "scripts/check-upstreams.py"
spec = importlib.util.spec_from_file_location("check_upstreams", PATH)
upstreams = importlib.util.module_from_spec(spec)
spec.loader.exec_module(upstreams)


class Reply(io.BytesIO):
    status = 200

    def geturl(self):
        return self.url


class UpstreamReportTests(unittest.TestCase):
    def probe(self, payload, is_repository=True, *, resolved_url=None, status=200):
        tool = {
            "id": "fixture", "name": "Fixture", "reviewedAt": "2026-11-01",
            "sourceUrl": "https://github.com/example/fixture" if is_repository else "https://example.invalid/",
            "homepage": "https://example.invalid/",
            "downloadUrl": "https://example.invalid/setup",
        }
        requests = []

        def opener(request, timeout):
            requests.append(request.get_method())
            reply = Reply(json.dumps(payload).encode())
            reply.url = resolved_url if resolved_url is not None else request.full_url
            reply.status = status
            return reply

        result = upstreams.inspect(tool, opener=opener)
        self.assertEqual(requests, ["GET" if is_repository else "HEAD"])
        return result

    def test_malformed_release_metadata_is_unresolved_not_observed(self):
        stable = {"draft": False, "prerelease": False,
                  "html_url": "https://github.com/example/fixture/releases/tag/v1.0"}
        for payload in ({}, [], None, {**stable, "tag_name": " "}, {**stable, "tag_name": 1}):
            with self.subTest(payload=payload):
                result = self.probe(payload)
                self.assertEqual(result["status"], "unresolved")
                self.assertNotIn("version", result)

    def test_empty_catalog_is_not_a_successful_freshness_report(self):
        for value in ([], {"tools": []}):
            with self.subTest(catalog=value), patch.object(sys, "argv", ["check-upstreams.py"]), \
                    patch.object(Path, "read_text", return_value=json.dumps(value)), \
                    patch.object(Path, "mkdir"), patch.object(Path, "write_text") as write, \
                    patch.object(upstreams, "inspect") as inspect, \
                    redirect_stdout(io.StringIO()) as output, redirect_stderr(io.StringIO()) as error:
                with self.assertRaises(SystemExit) as exit_info:
                    upstreams.main()
                self.assertEqual(exit_info.exception.code, 2)
                self.assertIn("nonempty list of tools", error.getvalue())
                self.assertEqual(output.getvalue(), "")
                inspect.assert_not_called()
                write.assert_not_called()

    def test_nonempty_list_and_wrapped_catalogs_still_report(self):
        tool = {"id": "fictional-tool"}
        for value in ([tool], {"tools": [tool]}):
            with self.subTest(catalog=value), patch.object(sys, "argv", ["check-upstreams.py"]), \
                    patch.object(Path, "read_text", return_value=json.dumps(value)), \
                    patch.object(Path, "mkdir"), patch.object(Path, "write_text") as write, \
                    patch.object(upstreams, "inspect", return_value={"status": "manual-version-review"}) as inspect, \
                    redirect_stdout(io.StringIO()) as output:
                self.assertIsNone(upstreams.main())
                inspect.assert_called_once_with(tool, 15)
                report = json.loads(write.call_args.args[0])
                self.assertEqual((report["expected"], report["reported"], report["unresolved"]), (1, 1, 0))
                self.assertIn("Reported 1/1 tools", output.getvalue())

    def test_stable_and_review_only_results_retain_their_meaning(self):
        row = self.probe({"tag_name": "v1.0", "draft": False, "prerelease": False,
                          "html_url": "https://github.com/example/fixture/releases/tag/v1.0"})
        self.assertEqual((row["status"], row["version"]), ("release-observed", "v1.0"))
        self.assertEqual(self.probe({"draft": True, "prerelease": False})["status"], "review-required")
        self.assertEqual(self.probe({"draft": False, "prerelease": True})["status"], "review-required")
        self.assertEqual(self.probe({}, is_repository=False)["status"], "manual-version-review")


    def test_unverified_stable_flags_or_mismatched_release_identity_are_unresolved(self):
        stable = {"tag_name": "v1.0", "draft": False, "prerelease": False,
                  "html_url": "https://github.com/example/fixture/releases/tag/v1.0"}
        for row in (
            {key: value for key, value in stable.items() if key != "draft"},
            {key: value for key, value in stable.items() if key != "prerelease"},
            {**stable, "draft": 0}, {**stable, "prerelease": None}, {**stable, "draft": "false"},
            {**stable, "html_url": "https://github.com/example/other/releases/tag/v1.0"},
            {**stable, "html_url": "https://github.com/example/fixture/releases/tag/v2.0"},
            {**stable, "html_url": "https://user@github.com/example/fixture/releases/tag/v1.0"},
            {**stable, "html_url": "https://github.com.example.invalid/example/fixture/releases/tag/v1.0"},
            {**stable, "html_url": None},
        ):
            with self.subTest(row=row):
                result = self.probe(row)
                self.assertEqual(result["status"], "unresolved")
                self.assertNotIn("version", result)
        for url, status in (
            ("https://example.invalid/redirect", 200),
            ("https://api.github.com/repos/example/fixture/releases/latest", 206),
        ):
            with self.subTest(url=url, status=status):
                result = self.probe(stable, resolved_url=url, status=status)
                self.assertEqual(result["status"], "unresolved")
                self.assertNotIn("version", result)

    def test_tag_with_encoded_path_retains_exact_identity(self):
        row = self.probe({"tag_name": "release/v1.0", "draft": False, "prerelease": False,
                          "html_url": "https://github.com/Example/Fixture/releases/tag/release%2Fv1.0"})
        self.assertEqual((row["status"], row["version"]), ("release-observed", "release/v1.0"))

    def test_ambiguous_github_routes_do_not_infer_a_repository(self):
        for source in (
            "https://user@github.com/wrong/repo",
            "http://github.com/wrong/repo",
            "https://github.com:444/wrong/repo",
            "https://github.com/topics/python",
            "https://github.com/orgs/example",
            "https://github.com/wrong/.git",
        ):
            with self.subTest(url=source):
                self.assertEqual(upstreams.github_repo({"sourceUrl": source,
                    "homepage": "https://example.invalid/", "downloadUrl": "https://github.com/real/repo.git"}),
                    "real/repo")
        self.assertIsNone(upstreams.github_repo({"sourceUrl": "https://github.com/topics/python",
                                               "downloadUrl": "https://example.invalid/download"}))
