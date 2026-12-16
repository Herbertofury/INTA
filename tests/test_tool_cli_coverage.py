import importlib.util
from datetime import datetime, timezone
import pathlib
import json
import subprocess
import sys
import tempfile
import unittest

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

    def test_full_cli_gate_requires_one_artifact_without_losing_operation_evidence(self):
        self.tool["requiredOperations"].append("check")
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            catalog = root / "catalog.json"
            coverage = root / "coverage.json"
            catalog.write_text(json.dumps(self.catalog), encoding="utf-8")
            def invoke(*args, machine=True):
                coverage.write_text(json.dumps(self.ledger), encoding="utf-8")
                argv = [sys.executable, str(ROOT / "scripts/check-tool-cli.py"),
                        "--catalog", str(catalog), "--coverage", str(coverage),
                        "--platform", "windows-x64", *args]
                if machine:
                    argv.append("--json")
                result = subprocess.run(argv, capture_output=True, text=True, check=False)
                return result, json.loads(result.stdout) if machine else None

            for overrides, reason in (
                ({}, None),
                ({"artifactSha256": "b" * 64}, "mixed-tested-builds"),
                ({"version": "2.0"}, "mixed-tested-builds"),
                ({"platform": "linux-x64"}, "mixed-tested-builds"),
                ({"platform": "windows-arm64"}, "mixed-tested-builds"),
            ):
                with self.subTest(overrides=overrides):
                    self.tool["operations"]["check"] = dict(self.operation, **overrides)
                    result, data = invoke("--require-full", "fake-tool")
                    self.assertEqual(result.returncode, int(reason is not None))
                    self.assertEqual(data["accepted"], reason is None)
                    self.assertEqual(data.get("rejectionReason"), reason)
                    if reason:
                        human, _ = invoke("--require-full", "fake-tool", machine=False)
                        self.assertEqual(human.returncode, 1)
                        self.assertIn(reason, human.stderr)
                    single, operation = invoke("--require-operation", "fake-tool", "inventory",
                                               "--version", "1.2.3", "--artifact-sha256", "a" * 64)
                    self.assertEqual(single.returncode, 0)
                    self.assertTrue(operation["accepted"])

            for operation in self.tool["operations"].values():
                operation["platform"] = "windows-arm64"
            wrong_platform, data = invoke("--require-full", "fake-tool")
            self.assertEqual(wrong_platform.returncode, 1)
            self.assertEqual(data["rejectionReason"], "tested-platform-mismatch")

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
