from contextlib import redirect_stderr, redirect_stdout
import importlib.util
import io
import json
from datetime import datetime, timezone
import pathlib
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("cli_coverage", ROOT / "scripts/check-tool-cli.py")
control = importlib.util.module_from_spec(spec)
spec.loader.exec_module(control)


class Coverage(unittest.TestCase):
    def setUp(self):
        self.catalog = [{"id": "fake-tool", "platforms": ["Windows"]}, {"id": "unpinned"}]
        self.operation = {"state": "tested", "backend": "official-cli", "effect": "read-only", "platform": "windows-x64",
                          "source": "https://example.com/official-docs", "version": "1.2.3",
                          "artifactSha256": "a" * 64, "runtimeEvidence": "https://example.com/window-test"}
        self.tool = {"scope": "complete", "requiredOperations": ["inventory"],
                     "operations": {"inventory": self.operation}}
        self.ledger = {"schemaVersion": 1, "tools": {"fake-tool": self.tool}}

    def test_full_explicit_coverage(self):
        rows = control.audit(self.catalog, self.ledger)["tools"]
        self.assertEqual(rows["fake-tool"]["status"], "ready")
        self.assertEqual(rows["unpinned"]["status"], "needs-tool-review")

    def test_exact_artifact_arguments_are_not_ignored_by_full_coverage(self):
        full = ["--require-full", "fake-tool", "--platform", "windows-x64", "--json"]
        with patch.object(control, "load", side_effect=[self.catalog, self.ledger]), redirect_stdout(io.StringIO()) as output:
            self.assertEqual(control.main(full), 0)
            self.assertTrue(json.loads(output.getvalue())["accepted"])
        for extra in (["--version", "different"], ["--artifact-sha256", "b" * 64]):
            with self.subTest(extra=extra), patch.object(control, "load", side_effect=[self.catalog, self.ledger]) as load, \
                    redirect_stdout(io.StringIO()) as output, redirect_stderr(io.StringIO()) as error:
                with self.assertRaises(SystemExit) as exit_info:
                    control.main(full + extra)
                self.assertEqual(exit_info.exception.code, 2)
                load.assert_not_called()
                self.assertIn("valid only with --require-operation", error.getvalue())
                self.assertEqual(output.getvalue(), "")

    def test_full_coverage_requires_one_reviewed_build(self):
        args = ["--require-full", "fake-tool", "--platform", "windows-x64", "--json"]
        self.tool["requiredOperations"].append("inspect")
        cases = (
            ("one build", {}, True),
            ("mixed versions", {"version": "2.0.0"}, False),
            ("mixed artifacts", {"artifactSha256": "b" * 64}, False),
            ("mixed platforms", {"platform": "linux-x64"}, False),
        )
        for label, changes, accepted in cases:
            self.tool["operations"]["inspect"] = dict(self.operation, **changes)
            with self.subTest(case=label), patch.object(control, "load", side_effect=[self.catalog, self.ledger]), \
                    redirect_stdout(io.StringIO()) as output:
                self.assertEqual(control.main(args), int(not accepted))
                self.assertEqual(json.loads(output.getvalue())["accepted"], accepted)

    def test_exact_operation_still_checks_version_and_hash(self):
        args = ["--require-operation", "fake-tool", "inventory", "--platform", "windows-x64", "--json"]
        for version, digest, accepted in (("1.2.3", "a" * 64, True), ("different", "a" * 64, False),
                                          ("1.2.3", "b" * 64, False)):
            with self.subTest(version=version, accepted=accepted), \
                    patch.object(control, "load", side_effect=[self.catalog, self.ledger]), redirect_stdout(io.StringIO()) as output:
                self.assertEqual(control.main(args + ["--version", version, "--artifact-sha256", digest]), int(not accepted))
                self.assertEqual(json.loads(output.getvalue())["accepted"], accepted)

    def test_partial_is_not_full_even_with_one_tested_operation(self):
        self.tool["scope"] = "partial"
        row = control.audit(self.catalog, self.ledger)["tools"]["fake-tool"]
        self.assertEqual(row["status"], "partial")
        self.assertEqual(row["tested"], ["inventory"])

    def test_unverified_not_admitted(self):
        self.operation["state"] = "candidate"
        row = control.audit(self.catalog, self.ledger)["tools"]["fake-tool"]
        self.assertEqual(row["status"], "partial")
        self.assertEqual(row["tested"], [])
        self.assertEqual(row["missing"], ["inventory"])

    def test_preview_is_not_admitted_for_production_and_expires(self):
        self.operation.update(state="tested-preview", expiresAt="2030-03-04T00:00:00Z",
                              artifactUrl="https://example.com/ci", archiveSha256="b" * 64)
        before = datetime(2030, 3, 3, tzinfo=timezone.utc)
        after = datetime(2030, 3, 4, tzinfo=timezone.utc)
        row = control.audit(self.catalog, self.ledger, now=before)["tools"]["fake-tool"]
        self.assertEqual((row["status"], row["bindings"]), ("partial", {}))
        self.assertEqual(row["previews"]["inventory"]["artifactSha256"], "a" * 64)
        expired = control.audit(self.catalog, self.ledger, now=after)["tools"]["fake-tool"]
        self.assertEqual(expired["previews"], {})
        self.assertEqual(expired["expiredPreviews"], ["inventory"])
        self.operation["effect"] = "changes-device"
        with self.assertRaises(ValueError):
            control.audit(self.catalog, self.ledger, now=before)

    def test_offer_gate_preserves_old_rows_without_granting_readiness(self):
        report = control.audit(self.catalog, self.ledger)
        self.assertEqual(control.new_offer_gaps(report, self.catalog, self.catalog), {})
        self.assertEqual(control.new_offer_gaps(report, [], self.catalog), {"unpinned": "needs-tool-review"})
        with self.assertRaisesRegex(ValueError, "duplicate catalog tool"):
            control.new_offer_gaps(report, self.catalog * 2, self.catalog)

    def test_offer_gate_refuses_preview_partial_and_incoherent_release(self):
        self.tool["requiredOperations"].append("check")
        self.tool["operations"]["check"] = dict(self.operation, artifactSha256="b" * 64)
        before = [{"id": "unpinned"}]
        def gap():
            return control.new_offer_gaps(control.audit(self.catalog, self.ledger), before, self.catalog)["fake-tool"]
        self.assertEqual(gap(), "mixed-tested-builds")
        self.tool["operations"]["check"] = dict(self.operation, state="candidate")
        self.assertEqual(gap(), "partial")
        self.tool["operations"]["check"] = dict(self.operation)
        self.assertEqual(control.new_offer_gaps(control.audit(self.catalog, self.ledger), before, self.catalog), {})

    def test_offer_gate_does_not_infer_platform_coverage(self):
        report = control.audit(self.catalog, self.ledger)
        before = [{"id": "unpinned"}]
        for platforms in (["Windows", "Linux"], ["Linux"], [], "Windows"):
            self.catalog[0]["platforms"] = platforms
            self.assertEqual(control.new_offer_gaps(report, before, self.catalog),
                             {"fake-tool": "unverified-advertised-platform"})
        self.catalog[0]["platforms"] = ["Windows", "Windows 11"]
        self.assertEqual(control.new_offer_gaps(report, before, self.catalog), {})

    def test_portal_projection_does_not_ship_install_or_job_data(self):
        self.operation.update(state="tested-preview", expiresAt="2030-03-04T00:00:00Z",
                              artifactUrl="https://example.com/ci", archiveSha256="b" * 64)
        public = control.public_portal_coverage(self.catalog, self.ledger)
        self.assertNotIn("unpinned", public)
        row = public["fake-tool"]
        self.assertEqual(row["status"], "partial")
        self.assertEqual(row["operations"]["inventory"]["state"], "tested-preview")
        self.assertEqual(row["operations"]["inventory"]["expiresAt"], "2030-03-04T00:00:00Z")
        self.assertTrue({"artifactUrl", "archiveSha256", "artifactSha256", "effect"}.isdisjoint(
            row["operations"]["inventory"]))

    def test_omitted_review_is_distinct_from_an_explicit_null_row(self):
        report = control.audit(self.catalog, self.ledger)
        self.assertEqual(report["tools"]["unpinned"]["status"], "needs-tool-review")
        self.assertNotIn("unpinned", control.public_portal_coverage(self.catalog, self.ledger))
        self.ledger["tools"]["unpinned"] = None
        for entry_point in (control.audit, control.public_portal_coverage):
            with self.subTest(entry_point=entry_point.__name__):
                with self.assertRaisesRegex(ValueError, "unpinned: invalid reviewed scope"):
                    entry_point(self.catalog, self.ledger)

    def test_claim_without_evidence_refused(self):
        del self.operation["runtimeEvidence"]
        with self.assertRaises(ValueError):
            control.audit(self.catalog, self.ledger)

    def test_removed_tool_and_scope_mismatch_refused(self):
        with self.assertRaises(ValueError):
            control.audit(self.catalog[1:], self.ledger)
        self.tool["requiredOperations"] = ["not-inventory"]
        with self.assertRaises(ValueError):
            control.audit(self.catalog, self.ledger)


if __name__ == "__main__":
    unittest.main()
