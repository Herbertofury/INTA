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


class TrackedResponse(io.BytesIO):
    def __init__(self, data):
        super().__init__(data)
        self.read_sizes = []

    def read(self, size=-1):
        self.read_sizes.append(size)
        return super().read(size)


class ReleasePublicationCheckpointTests(unittest.TestCase):
    def invoke_checkpoint(self, phase, release, tag_source, payloads=None, *, expected_error=None,
                          remote_payloads=None, reads=None, require_stream=True, local_sizes=None,
                          final_release=mock.sentinel.same, final_tag_source=mock.sentinel.same,
                          expected_paths=None, fill_size=True):
        main = runpy.run_path(str(SCRIPT))["main"]

        def with_fixture_ids(value):
            if phase != "after" or not isinstance(value, dict) or "assets" not in value:
                return value
            return {"id": 100, **value, "assets": [
                {"id": 200 + (FILES.index(row["name"]) if row["name"] in FILES else 10),
                 **({"size": len(payloads[row["name"]])}
                    if fill_size and payloads is not None and row["name"] in payloads else {}),
                 **row}
                for row in value["assets"]
            ]}

        release = with_fixture_ids(release)
        final_release = release if final_release is mock.sentinel.same else with_fixture_ids(final_release)
        final_tag_source = tag_source if final_tag_source is mock.sentinel.same else final_tag_source
        api = {
            "git/ref/heads/main": {"object": {"type": "commit", "sha": SOURCE}},
            "releases/tags/" + TAG: release,
            "git/ref/tags/" + TAG: {"object": {"type": "commit", "sha": tag_source}} if tag_source else None,
        }

        seen = set()
        report_paths = []

        def fake_gh(command, **kwargs):
            prefix = f"repos/{REPO}/"
            self.assertEqual(command[:2], ["gh", "api"])
            self.assertEqual(len(command), 3)
            self.assertTrue(command[2].startswith(prefix))
            request = command[2][len(prefix):]
            data = api[request]
            if request in seen:
                if request == "releases/tags/" + TAG:
                    data = final_release
                elif request == "git/ref/tags/" + TAG:
                    data = {"object": {"type": "commit", "sha": final_tag_source}} if final_tag_source else None
            seen.add(request)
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
                report_paths.append(name)
                return mock.Mock()
            self.assertEqual(name, "dist/release")
            root = mock.MagicMock()
            def asset_path(filename):
                self.assertIn(filename, payloads)
                data = payloads[filename]
                stream = TrackedResponse(data)
                if reads is not None:
                    reads["local"][filename] = stream
                local = mock.Mock(open=mock.Mock(return_value=stream),
                                  stat=mock.Mock(return_value=mock.Mock(st_size=(local_sizes or {}).get(filename, len(data)))))
                local.read_bytes = mock.Mock(return_value=data)
                if reads is not None and require_stream:
                    local.read_bytes.side_effect = AssertionError("Release verifier must stream the local asset")
                return local
            root.__truediv__.side_effect = asset_path
            return root

        def fake_download(url, *, timeout):
            if payloads is None:
                raise AssertionError("asset access during metadata refusal")
            prefix = f"https://github.com/{REPO}/releases/download/{TAG}/"
            self.assertTrue(url.startswith(prefix))
            self.assertEqual(timeout, 60)
            name = url.removeprefix(prefix)
            stream = TrackedResponse((remote_payloads if remote_payloads is not None else payloads)[name])
            if reads is not None:
                reads["remote"][name] = stream
            return stream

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
        if phase == "after" and expected_error is None:
            paths += paths[1:]
            self.assertEqual(report_paths, ["reports", "reports/release-publish.json"])
        if expected_error is not None:
            paths = expected_paths if expected_paths is not None else paths[:2]
            self.assertEqual(stdout.getvalue(), "")
            self.assertEqual(report_paths, [])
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

    def test_after_streams_local_and_remote_assets_in_bounded_reads(self):
        payloads = {name: bytes([i + 1]) * (3 * 1024 * 1024 + 17) for i, name in enumerate(FILES)}
        release = {"draft": False, "html_url": URL, "assets": [
            {"name": name, "browser_download_url":
             f"https://github.com/{REPO}/releases/download/{TAG}/{name}"} for name in FILES]}
        reads = {"local": {}, "remote": {}}
        report, _ = self.invoke_checkpoint("after", release, SOURCE, payloads, reads=reads)
        for side in reads.values():
            self.assertEqual(set(side), set(FILES))
            for stream in side.values():
                self.assertTrue(stream.closed)
                self.assertGreaterEqual(len(stream.read_sizes), 4)
                self.assertTrue(all(0 < size <= 1024 * 1024 for size in stream.read_sizes))
        self.assertEqual([(row["bytes"], row["sha256"]) for row in report["assets"]],
                         [(len(payloads[name]), hashlib.sha256(payloads[name]).hexdigest()) for name in FILES])

    def test_after_refuses_oversized_asset_at_first_extra_byte(self):
        payloads = {name: b"fixture-" + name.encode() for name in FILES}
        release = {"draft": False, "html_url": URL, "assets": [
            {"name": name, "browser_download_url":
             f"https://github.com/{REPO}/releases/download/{TAG}/{name}"} for name in FILES]}
        first = FILES[0]
        reads = {"local": {}, "remote": {}}
        remote = {**payloads, first: payloads[first] + b"x" * (3 * 1024 * 1024)}
        with self.assertRaisesRegex(RuntimeError, "Downloaded release bytes differ"):
            self.invoke_checkpoint("after", release, SOURCE, payloads, remote_payloads=remote, reads=reads, require_stream=False)
        self.assertEqual(set(reads["remote"]), {first})
        self.assertEqual(reads["remote"][first].read_sizes, [len(payloads[first]) + 1])
        self.assertTrue(reads["remote"][first].closed)

    def test_after_rejects_short_or_wrong_same_length_asset(self):
        payloads = {name: b"fixture-" + name.encode() for name in FILES}
        release = {"draft": False, "html_url": URL, "assets": [
            {"name": name, "browser_download_url":
             f"https://github.com/{REPO}/releases/download/{TAG}/{name}"} for name in FILES]}
        first = FILES[0]
        for bad in (payloads[first][:-1], b"x" + payloads[first][1:]):
            with self.subTest(length=len(bad)):
                reads = {"local": {}, "remote": {}}
                with self.assertRaisesRegex(RuntimeError, "Downloaded release bytes differ"):
                    self.invoke_checkpoint("after", release, SOURCE, payloads,
                                           remote_payloads={**payloads, first: bad}, reads=reads, require_stream=False)
                self.assertEqual(set(reads["remote"]), {first})
                self.assertTrue(reads["remote"][first].closed)

    def test_after_refuses_contradictory_asset_metadata_before_remote_read(self):
        payloads = {name: b"fixture-" + name.encode() for name in FILES}
        prefix = f"https://github.com/{REPO}/releases/download/{TAG}/"
        rows = [{"name": name, "browser_download_url": prefix + name,
                 "size": len(payloads[name]),
                 "digest": "sha256:" + hashlib.sha256(payloads[name]).hexdigest()}
                for name in FILES]
        calls = ["git/ref/heads/main", "releases/tags/" + TAG, "git/ref/tags/" + TAG]
        for label, change, remove, error in (
            ("missing size", {}, "size", "size"),
            ("null size", {"size": None}, None, "size"),
            ("boolean size", {"size": True}, None, "size"),
            ("float size", {"size": float(len(payloads[FILES[0]]))}, None, "size"),
            ("string size", {"size": str(len(payloads[FILES[0]]))}, None, "size"),
            ("negative size", {"size": -1}, None, "size"),
            ("wrong size", {"size": len(payloads[FILES[0]]) + 1}, None, "size"),
            ("wrong digest", {"digest": "sha256:" + "0" * 64}, None, "digest"),
            ("malformed digest", {"digest": "sha256:xyz"}, None, "digest"),
            ("empty digest", {"digest": ""}, None, "digest"),
            ("boolean digest", {"digest": False}, None, "digest"),
        ):
            with self.subTest(label=label):
                first = {**rows[0], **change}
                if remove:
                    del first[remove]
                release = {"draft": False, "html_url": URL, "assets": [first, *rows[1:]]}
                reads = {"local": {}, "remote": {}}
                self.invoke_checkpoint("after", release, SOURCE, payloads,
                    expected_error=rf"Release asset {error} metadata differs",
                    expected_paths=calls, reads=reads, fill_size=False)
                self.assertEqual(reads["remote"], {})

    def test_after_accepts_exact_size_empty_files_and_unavailable_digest(self):
        payloads = {name: b"fixture-" + name.encode() for name in FILES}
        payloads[FILES[0]] = b""
        prefix = f"https://github.com/{REPO}/releases/download/{TAG}/"
        rows = [{"name": name, "browser_download_url": prefix + name,
                 "size": len(payloads[name]),
                 "digest": "sha256:" + hashlib.sha256(payloads[name]).hexdigest()}
                for name in FILES]
        del rows[1]["digest"]
        rows[2]["digest"] = None
        rows[3]["digest"] = "sha256:" + hashlib.sha256(payloads[FILES[3]]).hexdigest().upper()
        release = {"draft": False, "html_url": URL, "assets": rows}
        report, _ = self.invoke_checkpoint("after", release, SOURCE, payloads, fill_size=False)
        self.assertEqual([(row["bytes"], row["sha256"]) for row in report["assets"]],
                         [(len(payloads[name]), hashlib.sha256(payloads[name]).hexdigest()) for name in FILES])

    def test_after_preserves_final_local_size_check(self):
        payloads = {name: b"fixture-" + name.encode() for name in FILES}
        release = {"draft": False, "html_url": URL, "assets": [
            {"name": name, "browser_download_url":
             f"https://github.com/{REPO}/releases/download/{TAG}/{name}"} for name in FILES]}
        with self.assertRaisesRegex(RuntimeError, "Downloaded release bytes differ"):
            self.invoke_checkpoint("after", release, SOURCE, payloads,
                                   local_sizes={FILES[0]: len(payloads[FILES[0]]) + 1})

    def test_after_refuses_changed_tag_or_release_before_success_report(self):
        payloads = {name: b"fixture-" + name.encode() for name in FILES}
        release = {"draft": False, "html_url": URL, "id": 100, "assets": [
            {"name": name, "id": 200 + i, "browser_download_url":
             f"https://github.com/{REPO}/releases/download/{TAG}/{name}"}
            for i, name in enumerate(FILES)
        ]}
        calls = ["git/ref/heads/main", "releases/tags/" + TAG, "git/ref/tags/" + TAG,
                 "releases/tags/" + TAG, "git/ref/tags/" + TAG]
        for label, replacement, final_tag, error in (
            ("retagged", release, HISTORICAL, "release/tag identity changed"),
            ("removed tag", release, None, "release/tag identity changed"),
            ("unpublished", {**release, "draft": True}, SOURCE, "release/tag identity changed"),
            ("deleted release", None, SOURCE, "release/tag identity changed"),
            ("replacement release", {**release, "id": 101}, SOURCE, "asset identity changed"),
            ("replacement asset", {**release, "assets": [
                {**release["assets"][0], "id": 999}, *release["assets"][1:]
            ]}, SOURCE, "asset identity changed"),
            ("updated asset", {**release, "assets": [
                {**release["assets"][0], "updated_at": "changed"}, *release["assets"][1:]
            ]}, SOURCE, "asset identity changed"),
        ):
            with self.subTest(label=label):
                self.invoke_checkpoint("after", release, SOURCE, payloads,
                    final_release=replacement, final_tag_source=final_tag,
                    expected_error=error, expected_paths=calls)

    def test_after_rejects_missing_or_duplicate_numeric_identities(self):
        release = {"draft": False, "html_url": URL, "id": 100, "assets": [
            {"name": name, "id": 200 + i, "browser_download_url":
             f"https://github.com/{REPO}/releases/download/{TAG}/{name}"}
            for i, name in enumerate(FILES)
        ]}
        for value, error in (
            ({**release, "id": None}, "exact release identity"),
            ({**release, "id": True}, "exact release identity"),
            ({**release, "assets": [{**release["assets"][0], "id": None}, *release["assets"][1:]]},
             "exact asset identity"),
            ({**release, "assets": [{**release["assets"][0], "id": 201}, *release["assets"][1:]]},
             "duplicate identity"),
        ):
            with self.subTest(value=value), self.assertRaisesRegex(RuntimeError, error):
                self.invoke_checkpoint("after", value, SOURCE)
