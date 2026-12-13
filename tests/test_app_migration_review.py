"""Read-only review exercise; never opens a bundle in either package manager."""
import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


class AppMigrationReview(unittest.TestCase):
    def test_synthetic_review_accounts_for_omitted_incompatible_and_held_apps(self):
        fixture = read("tests/fixtures/app-migration/dry-run.json")
        bundle = fixture["unigetuiBundle"]
        self.assertEqual(bundle["export_version"], 3)
        self.assertNotIn("Sources", bundle)
        export = fixture["wingetExport"]
        self.assertNotIn("packages", export)
        exported = {(p["PackageIdentifier"], s["SourceDetails"]["Name"]): p["Version"]
                    for s in export["Sources"] for p in s["Packages"]}
        required = {p["id"]: p for p in fixture["requiredApps"]}
        bundle_rows = {p["Id"]: p for p in bundle["packages"]}
        incompatible = {p["Id"]: p for p in bundle["incompatible_packages"]}
        self.assertEqual(exported[("Example.Writer", "winget")], bundle_rows["Example.Writer"]["Version"])
        self.assertEqual(required["Example.Writer"]["source"], bundle_rows["Example.Writer"]["Source"])
        self.assertEqual(required["Example.Writer"]["manager"], bundle_rows["Example.Writer"]["ManagerName"])
        self.assertNotIn("InstallationOptions", bundle_rows["Example.Writer"])
        self.assertNotEqual(required["Example.Signer"]["source"], bundle_rows["Example.Signer"]["Source"])
        self.assertIn("PreInstallCommand", bundle_rows["Example.Signer"]["InstallationOptions"])
        self.assertIn("Example.CAD", incompatible)
        self.assertNotIn(("Example.CAD", "winget"), exported)
        self.assertIn(("Example.Unused", "winget"), exported)
        self.assertNotIn("Example.Unused", required)

    def test_canonical_and_rendered_guides_keep_review_separate_from_execution(self):
        guide = next(row for row in read("data/jobs.json") if row["id"] == "new-pc")
        review = next(step for step in guide["steps"] if step["anchor"] == "step-03")
        self.assertNotIn("command", review)
        self.assertIn("without importing", review["detail"])
        self.assertIn("do not run them from the bundle", review["detail"])
        self.assertIn("license, app settings, and data", " ".join(guide["verify"]))
        kit = read("data/job-workspaces.json")["jobs"]["new-pc"]
        ref = next(row for row in kit["resources"] if row["id"] == "unigetui-bundle-review")
        fixture_pin = read("tests/fixtures/app-migration/dry-run.json")["source"]
        self.assertTrue(ref["url"].endswith("/tag/" + fixture_pin["unigetuiRelease"]))
        self.assertIn(fixture_pin["unigetuiCommit"], ref["sourceUrl"])
        self.assertIn("Reference only", ref["description"])
        for name in ("wiki/Job-new-pc.md", "docs/runbooks/new-pc.md"):
            rendered = (ROOT / name).read_text(encoding="utf-8")
            self.assertIn("Review the application inventory before installation", rendered)
            self.assertRegex(rendered, re.escape(fixture_pin["unigetuiRelease"]))
