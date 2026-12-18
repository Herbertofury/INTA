"""Inert shape checks for the Toolbox packager's browser evidence gate."""
import hashlib
from pathlib import Path
import runpy
import unittest


PACKAGER = Path(__file__).resolve().parents[1] / "scripts/package-inta-release.py"
HTML = b"<p>Fictional release page</p>"
FIELDS = ("javascriptErrors", "externalRequests")


class ToolboxReleaseRuntimeEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.validate = runpy.run_path(str(PACKAGER))["require_browser_evidence"]
        self.report = {
            "status": "passed", "sha256": hashlib.sha256(HTML).hexdigest(),
            "browser": "fixture", "javascriptErrors": [], "externalRequests": [],
        }

    def test_explicit_empty_observation_lists_pass(self):
        self.validate(self.report, HTML)

    def test_missing_observation_lists_refuse(self):
        for omitted in ((FIELDS[0],), (FIELDS[1],), FIELDS):
            with self.subTest(omitted=omitted), self.assertRaisesRegex(RuntimeError, "Runtime evidence"):
                self.validate({key: value for key, value in self.report.items() if key not in omitted}, HTML)

    def test_wrong_type_or_nonempty_observations_refuse(self):
        for field in FIELDS:
            for value in (None, False, 0, "", {}, ["fictional observation"]):
                with self.subTest(field=field, value=value), self.assertRaisesRegex(RuntimeError, "Runtime evidence"):
                    self.validate({**self.report, field: value}, HTML)

    def test_status_and_html_digest_remain_exact(self):
        for item in ({**self.report, "status": "failed"}, {**self.report, "sha256": "0" * 64}):
            with self.subTest(item=item), self.assertRaisesRegex(RuntimeError, "exact HTML"):
                self.validate(item, HTML)
        with self.assertRaisesRegex(RuntimeError, "exact HTML"):
            self.validate(self.report, HTML + b" changed")

    def test_non_object_report_refuses(self):
        with self.assertRaisesRegex(RuntimeError, "exact HTML"):
            self.validate([], HTML)
