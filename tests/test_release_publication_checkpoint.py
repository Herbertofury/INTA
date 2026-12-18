"""Exercise dated release checkpoint reporting with fake GitHub metadata only."""
import contextlib
import io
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


class ReleasePublicationCheckpointTests(unittest.TestCase):
    def invoke_checkpoint(self, phase, release, tag_source):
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
            return subprocess.CompletedProcess(command, 0, json.dumps(data), "")

        output = mock.mock_open()
        stdout = io.StringIO()
        env = {"GITHUB_REPOSITORY": REPO, "SOURCE_COMMIT": SOURCE,
               "RELEASE_TAG": TAG, "GITHUB_OUTPUT": "fixture-output"}
        with (mock.patch.dict(os.environ, env, clear=True),
              mock.patch.object(sys, "argv", [str(SCRIPT), phase]),
              mock.patch.object(subprocess, "run", side_effect=fake_gh) as gh,
              mock.patch.dict(main.__globals__, open=output),
              mock.patch("urllib.request.urlopen", side_effect=AssertionError("asset access")),
              contextlib.redirect_stdout(stdout)):
            main()
        self.assertEqual([c.args[0][2] for c in gh.call_args_list],
                         [f"repos/{REPO}/{name}" for name in api])
        return json.loads(stdout.getvalue()), output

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

    def test_before_preserves_matching_draft_without_writing_outputs(self):
        result, output = self.invoke_checkpoint("before", {"draft": True, "target_commitish": SOURCE}, SOURCE)
        output.assert_not_called()
        self.assertEqual(result, {"pending": True, "sourceCommit": SOURCE, "tag": TAG, "existingTag": SOURCE})
