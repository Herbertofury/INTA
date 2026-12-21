"""Exercise dated release checkpoint reporting with fake GitHub metadata only."""
import contextlib
import io
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import unittest
from unittest import mock


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/check-release-publication.py"
REPO = "example/fixture"
TAG = "dated-fixture"
SOURCE = "a" * 40
HISTORICAL = "b" * 40
URL = "https://github.com/example/fixture/releases/tag/dated-fixture"
FILES = tuple("INTA-online-toolbox-2026-11-26" + suffix for suffix in (
    "-source.zip", "-offline.html", "-manifest.json", "-SHA256SUMS.txt",
))


class ReleasePublicationCheckpointTests(unittest.TestCase):
    def invoke_checkpoint(self, phase, release, tag_source, payloads=None, *, expected_error=None):
        main = runpy.run_path(str(SCRIPT))["main"]
        api = {
            "git/ref/heads/main": {"object": {"type": "commit", "sha": SOURCE}},
            "releases/tags/" + TAG: release,
            "git/ref/tags/" + TAG: {"object": {"type": "commit", "sha": tag_source}} if tag_source else None,
        }

        def fake_gh(command, **kwargs):
            prefix = f"repos/{REPO}/"
            self.assertEqual(command[:2], ["gh", "api"])
            self.assertEqual(len(command), 3)
            self.assertTrue(command[2].startswith(prefix))
            data = api[command[2][len(prefix):]]
            if data is None:
                return subprocess.CompletedProcess(command, 1, "", "(HTTP 404)")
            if data is mock.sentinel.json_null:
                return subprocess.CompletedProcess(command, 0, "null", "")
            return subprocess.CompletedProcess(command, 0, json.dumps(data), "")

        output = mock.mock_open()
        stdout = io.StringIO()
        env = {"GITHUB_REPOSITORY": REPO, "SOURCE_COMMIT": SOURCE,
               "RELEASE_TAG": TAG, "GITHUB_OUTPUT": "fixture-output"}

        def fake_path(name):
            if payloads is None:
                raise AssertionError("local asset access during metadata refusal")
            if name == "reports" or name == "reports/release-publish.json":
                return mock.Mock()
            self.assertEqual(name, "dist/release")
            root = mock.MagicMock()
            def asset_path(filename):
                self.assertIn(filename, payloads)
                data = payloads[filename]
                return mock.Mock(read_bytes=mock.Mock(return_value=data),
                                 stat=mock.Mock(return_value=mock.Mock(st_size=len(data))))
            root.__truediv__.side_effect = asset_path
            return root

        def fake_download(url, *, timeout):
            if payloads is None:
                raise AssertionError("asset access during metadata refusal")
            prefix = f"https://github.com/{REPO}/releases/download/{TAG}/"
            self.assertTrue(url.startswith(prefix))
            self.assertEqual(timeout, 60)
            return io.BytesIO(payloads[url.removeprefix(prefix)])

        with (mock.patch.dict(os.environ, env, clear=True),
              mock.patch.object(sys, "argv", [str(SCRIPT), phase]),
              mock.patch.object(subprocess, "run", side_effect=fake_gh) as gh,
              mock.patch.dict(main.__globals__, open=output, Path=fake_path),
              mock.patch("urllib.request.urlopen", side_effect=fake_download),
              contextlib.redirect_stdout(stdout)):
            if expected_error is None:
                main()
            else:
                with self.assertRaisesRegex(RuntimeError, expected_error):
                    main()
        paths = list(api)
        if expected_error is not None:
            paths = paths[:2]
            self.assertEqual(stdout.getvalue(), "")
            output.assert_not_called()
        self.assertEqual([c.args[0][2] for c in gh.call_args_list],
                         [f"repos/{REPO}/{name}" for name in paths])
        return (None if expected_error is not None else json.loads(stdout.getvalue())), output

    def test_existing_release_receipt_distinguishes_checkout_from_old_tag(self):
        release = {"draft": False, "html_url": URL}
        result, output = self.invoke_checkpoint("prepare", release, HISTORICAL)
        output.assert_called_once_with("fixture-output", "a")
        output.return_value.write.assert_called_once_with("pending=false\n")
        self.assertEqual(result, {"pending": False, "releaseUrl": URL,
                                  "sourceCommit": SOURCE, "publishedCommit": HISTORICAL,
                                  "releaseAssetReadback": "skipped",
                                  "reason": "Dated release is already published"})

    def test_prepare_preserves_new_and_existing_draft_gate(self):
        draft = {"draft": True, "target_commitish": SOURCE}
        for release, tag_source in ((None, None), (draft, SOURCE)):
            with self.subTest(release=release):
                result, output = self.invoke_checkpoint("prepare", release, tag_source)
                output.assert_called_once_with("fixture-output", "a")
                output.return_value.write.assert_called_once_with("pending=true\n")
                self.assertEqual(result, {"pending": True, "sourceCommit": SOURCE,
                                          "tag": TAG, "existingTag": tag_source})

    def test_malformed_release_draft_state_cannot_report_readiness(self):
        base = {"html_url": URL, "target_commitish": SOURCE, "assets": []}
        for label, phase, release in (
            ("missing draft state", "prepare", base),
            ("empty object", "prepare", {}),
            ("JSON null", "prepare", mock.sentinel.json_null),
            ("array", "prepare", []),
            ("null state", "prepare", {**base, "draft": None}),
            ("numeric not public", "prepare", {**base, "draft": 0}),
            ("string not draft", "before", {**base, "draft": "false"}),
            ("numeric not draft", "before", {**base, "draft": 1}),
        ):
            with self.subTest(label=label):
                self.invoke_checkpoint(phase, release, SOURCE,
                    expected_error="Release metadata lacks an explicit boolean draft state")

    def test_before_preserves_matching_draft_without_writing_outputs(self):
        result, output = self.invoke_checkpoint("before", {"draft": True, "target_commitish": SOURCE, "assets": []}, SOURCE)
        output.assert_not_called()
        self.assertEqual(result, {"pending": True, "sourceCommit": SOURCE, "tag": TAG, "existingTag": SOURCE})


    def test_before_allows_empty_partial_and_exact_draft_resumes(self):
        for names in ((), FILES[:2], FILES):
            with self.subTest(names=names):
                draft = {"draft": True, "target_commitish": SOURCE,
                         "assets": [{"name": name} for name in names]}
                result, output = self.invoke_checkpoint("before", draft, SOURCE)
                self.assertTrue(result["pending"])
                output.assert_not_called()

    def test_before_refuses_unexpected_or_duplicate_assets(self):
        for names in ((*FILES, "unreviewed.txt"), (*FILES, FILES[0])):
            with self.subTest(names=names), self.assertRaisesRegex(RuntimeError, "Unexpected or duplicate"):
                draft = {"draft": True, "target_commitish": SOURCE,
                         "assets": [{"name": name} for name in names]}
                self.invoke_checkpoint("before", draft, SOURCE)

    def test_after_refuses_inexact_inventory_before_any_asset_read(self):
        for names, error in (
            (FILES[1:], "missing"),
            ((*FILES, "unreviewed.txt"), "Unexpected or duplicate"),
            ((*FILES, FILES[0]), "Unexpected or duplicate"),
        ):
            with self.subTest(names=names), self.assertRaisesRegex(RuntimeError, error):
                release = {"draft": False, "html_url": URL,
                           "assets": [{"name": name} for name in names]}
                self.invoke_checkpoint("after", release, SOURCE)

    def test_after_refuses_wrong_asset_urls_before_any_asset_read(self):
        prefix = f"https://github.com/{REPO}/releases/download/{TAG}/"
        rows = [{"name": name, "browser_download_url": prefix + name} for name in FILES]
        for last in ({"name": FILES[-1]}, {**rows[-1], "browser_download_url": prefix + FILES[0]}):
            with self.subTest(last=last), self.assertRaisesRegex(
                    RuntimeError, "Release download URL does not match the exact tagged asset"):
                self.invoke_checkpoint("after",
                    {"draft": False, "html_url": URL, "assets": [*rows[:-1], last]}, SOURCE)

    def test_after_readback_preserves_exact_names_and_bytes(self):
        payloads = {name: f"fictional {i}".encode() for i, name in enumerate(FILES)}
        release = {"draft": False, "html_url": URL, "assets": [
            {"name": name, "browser_download_url":
             f"https://github.com/{REPO}/releases/download/{TAG}/{name}"}
            for name in reversed(FILES)
        ]}
        report, output = self.invoke_checkpoint("after", release, SOURCE, payloads)
        self.assertEqual((report["status"], report["sourceCommit"]), ("success", SOURCE))
        self.assertEqual(
            [(row["name"], row["bytes"], row["sha256"]) for row in report["assets"]],
            [(name, len(payloads[name]), hashlib.sha256(payloads[name]).hexdigest()) for name in FILES],
        )
        output.assert_not_called()
