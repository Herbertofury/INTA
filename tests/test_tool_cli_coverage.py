import importlib.util
import json
from datetime import datetime, timezone
import pathlib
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

    def run_gate(self, *args):
        with tempfile.TemporaryDirectory() as folder:
            catalog, coverage = (pathlib.Path(folder) / name for name in ("catalog.json", "coverage.json"))
            catalog.write_text(json.dumps(self.catalog), encoding="utf-8")
            coverage.write_text(json.dumps(self.ledger), encoding="utf-8")
            return subprocess.run([sys.executable, "-B", str(ROOT / "scripts/check-tool-cli.py"),
                                   "--catalog", str(catalog), "--coverage", str(coverage), *args],
                                  capture_output=True, text=True, check=False)

    def test_full_gate_refuses_to_combine_artifacts_or_versions(self):
        self.tool["requiredOperations"].append("check")
        for modified in ({"artifactSha256": "b" * 64}, {"version": "2.0.0"}):
            with self.subTest(modified=modified):
                self.tool["operations"]["check"] = dict(self.operation, **modified)
                run = self.run_gate("--require-full", "fake-tool", "--platform", "windows-x64", "--json")
                self.assertEqual(run.returncode, 1, run.stdout + run.stderr)
                row = json.loads(run.stdout)
                self.assertFalse(row["accepted"])
                self.assertEqual(row["gateReason"], "mixed-tested-builds")
                self.assertEqual(row["tested"], ["check", "inventory"])
        operation = self.run_gate("--require-operation", "fake-tool", "inventory", "--platform", "windows-x64",
                                  "--version", "1.2.3", "--artifact-sha256", "a" * 64, "--json")
        self.assertEqual(operation.returncode, 0, operation.stderr)
        self.assertTrue(json.loads(operation.stdout)["accepted"])

    def test_full_gate_respects_optional_exact_build_pin(self):
        self.tool["requiredOperations"].append("check")
        self.tool["operations"]["check"] = dict(self.operation)
        args = ("--require-full", "fake-tool", "--platform", "windows-x64", "--json")
        for pin in ((), ("--version", "1.2.3", "--artifact-sha256", "a" * 64)):
            run = self.run_gate(*args, *pin)
            self.assertEqual(run.returncode, 0, run.stderr)
            self.assertTrue(json.loads(run.stdout)["accepted"])
        for version, digest in (("wrong", "a" * 64), ("1.2.3", "b" * 64)):
            run = self.run_gate(*args, "--version", version, "--artifact-sha256", digest)
            self.assertEqual(run.returncode, 1, run.stdout + run.stderr)
            self.assertEqual(json.loads(run.stdout)["gateReason"], "reviewed-build-mismatch")
        self.assertEqual(self.run_gate(*args, "--version", "1.2.3").returncode, 2)
        self.assertEqual(self.run_gate(*args, "--version", "1.2.3", "--artifact-sha256", "invalid").returncode, 2)

    def test_full_gate_refuses_wrong_platform_and_incomplete_scope(self):
        args = ("--require-full", "fake-tool", "--json", "--platform")
        run = self.run_gate(*args, "windows-arm64")
        self.assertEqual(run.returncode, 1)
        self.assertEqual(json.loads(run.stdout)["gateReason"], "reviewed-platform-mismatch")
        self.tool["scope"] = "partial"
        run = self.run_gate(*args, "windows-x64")
        self.assertEqual(run.returncode, 1)
        self.assertEqual(json.loads(run.stdout)["gateReason"], "partial")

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
