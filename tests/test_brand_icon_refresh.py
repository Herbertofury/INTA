"""The on-demand icon refresh never exposes an unfinished registry."""
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("refresh_brand_icons", ROOT / "scripts/refresh-brand-icons.py")
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)


class BrandRefreshPublicationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for name in ("data", "docs"):
            shutil.copytree(ROOT / name, self.root / name)
        shutil.copy(ROOT / "README.md", self.root)
        self.registry = self.root / "data/brand-icons.json"
        self.report = self.root / "reports/brand-icon-refresh.json"
        # Current authored sources may add entries not yet covered by the checked-in
        # registry. Give those entries fixture-only assets, so these tests exercise
        # an otherwise complete refresh independently of editorial coverage.
        with patch("builtins.print"):
            self.run_refresh(["fixture-never-selected"], lambda *_: None)
        fixture = json.loads(self.report.read_text())
        asset_id = next(iter(fixture["assets"]))
        for brand in fixture["brands"]:
            brand.setdefault("assetId", asset_id)
        fixture["coverage"]["unresolved"] = []
        self.registry.write_text(json.dumps(fixture, indent=2) + "\n")
        self.report.unlink()
        self.before = self.registry.read_bytes()
        self.previous = json.loads(self.before)

    def run_refresh(self, only, acquire):
        with (
            patch.multiple(refresh, ROOT=self.root, OUT=self.root / "assets/brand-icons",
                           CACHE={}, FUTURES={}, FAILURES=[]),
            patch.object(sys, "argv", ["refresh-brand-icons.py", "--only", *only]),
            patch.object(refresh, "fetch", side_effect=ValueError("offline fixture")),
            patch.object(refresh, "acquire", side_effect=acquire),
            # Exercise the exact worker results in a deterministic order.
            patch.object(refresh.concurrent.futures, "as_completed", side_effect=iter),
            patch("builtins.print"),
        ):
            return refresh.main()

    def test_worker_failure_after_checkpoint_leaves_last_complete_registry_byte_identical(self):
        def fail(*_):
            raise RuntimeError("fixture simulates a worker stopping")
        with self.assertRaisesRegex(RuntimeError, "worker stopping"):
            self.run_refresh(["web-epson"], fail)
        self.assertEqual(self.registry.read_bytes(), self.before)
        checkpoint = json.loads(self.report.read_text())
        self.assertEqual(checkpoint["stage"], "in-progress")
        self.assertGreaterEqual(checkpoint["completed"], 25)
        self.assertLess(checkpoint["completed"], len(self.previous["brands"]))
        self.assertTrue(checkpoint["assets"])

    def test_complete_run_publishes_only_once_with_full_policy_and_coverage(self):
        replaces = []
        real_replace = Path.replace

        def record(path, destination):
            if Path(destination) == self.registry:
                replaces.append(json.loads(path.read_bytes()))
            return real_replace(path, destination)
        with patch.object(Path, "replace", record):
            self.assertFalse(self.run_refresh(["rufus"], lambda *_: None))
        self.assertEqual(len(replaces), 1)
        published = replaces[0]
        self.assertEqual(published, json.loads(self.registry.read_bytes()))
        self.assertIn("policy", published)
        self.assertEqual({b["id"] for b in published["brands"]},
                         {b["id"] for b in self.previous["brands"]})
        self.assertFalse(published["coverage"]["unresolved"])
        self.assertEqual(published["coverage"]["assets"], len(published["assets"]))
        self.assertEqual(json.loads(self.report.read_text())["stage"], "complete")

    def test_unresolved_new_brand_keeps_previous_registry_and_records_diagnostic(self):
        (self.root / "docs/fixture.md").write_text("https://icon-refresh-fixture.invalid/proof")
        self.assertTrue(self.run_refresh(["site-icon-refresh-fixture-invalid"], lambda *_: None))
        self.assertEqual(self.registry.read_bytes(), self.before)
        report = json.loads(self.report.read_text())
        self.assertEqual(report["stage"], "unresolved")
        self.assertIn("site-icon-refresh-fixture-invalid", report["coverage"]["unresolved"])
