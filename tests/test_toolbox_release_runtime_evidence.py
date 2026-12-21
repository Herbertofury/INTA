"""Inert shape checks for the Toolbox packager's browser and Wiki evidence gates."""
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

    def test_browser_version_requires_nonblank_text(self):
        omitted = {key: value for key, value in self.report.items() if key != "browser"}
        invalid = [omitted, *({**self.report, "browser": value}
                              for value in (None, False, 0, [], {}, "", " \t\n"))]
        for item in invalid:
            with self.subTest(item=item), self.assertRaisesRegex(RuntimeError, "record a browser version"):
                self.validate(item, HTML)
        for version in ("141.0.7348.1", "Headless fixture beta"):
            with self.subTest(version=version):
                self.validate({**self.report, "browser": version}, HTML)

    def test_browser_version_does_not_mask_existing_diagnostics(self):
        for field, value, message in (
            ("status", "failed", "exact HTML"),
            ("sha256", "0" * 64, "exact HTML"),
            ("javascriptErrors", None, "Runtime evidence must record empty"),
            ("externalRequests", ["fictional observation"], "Runtime evidence must record empty"),
        ):
            with self.subTest(field=field), self.assertRaisesRegex(RuntimeError, message):
                self.validate({**self.report, "browser": None, field: value}, HTML)

    def test_status_and_html_digest_remain_exact(self):
        for item in ({**self.report, "status": "failed"}, {**self.report, "sha256": "0" * 64}):
            with self.subTest(item=item), self.assertRaisesRegex(RuntimeError, "exact HTML"):
                self.validate(item, HTML)
        with self.assertRaisesRegex(RuntimeError, "exact HTML"):
            self.validate(self.report, HTML + b" changed")

    def test_non_object_report_refuses(self):
        with self.assertRaisesRegex(RuntimeError, "exact HTML"):
            self.validate([], HTML)


class ToolboxReleaseWikiEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.validate = runpy.run_path(str(PACKAGER))["require_wiki_evidence"]
        self.commit = "a" * 40
        self.expected = {"A.md": b"Fictional A", "B.md": b"Fictional B"}
        self.rows = [
            {"name": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
            for name, data in self.expected.items()
        ]

    def validate_rows(self, rows):
        self.validate({
            "status": "success", "source_head": self.commit,
            "expected_pages": 2, "verified_pages": 2, "files": rows,
        }, self.expected, self.commit)

    def test_complete_report_passes(self):
        self.validate_rows(self.rows)

    def test_conflicting_duplicate_refuses_when_last_hash_matches(self):
        with self.assertRaisesRegex(RuntimeError, "Wiki report file inventory differs"):
            self.validate_rows([{**self.rows[0], "sha256": "0" * 64}, *self.rows])

    def test_identical_duplicate_refuses(self):
        with self.assertRaisesRegex(RuntimeError, "Wiki report file inventory differs"):
            self.validate_rows([self.rows[0], *self.rows])

    def test_missing_row_refuses(self):
        with self.assertRaisesRegex(RuntimeError, "Wiki report file inventory differs"):
            self.validate_rows(self.rows[:1])

    def test_reported_byte_counts_are_exact_integers(self):
        self.expected = {"A.md": "é".encode("utf-8"), "B.md": b""}
        rows = [{"name": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                for name, data in self.expected.items()]
        self.validate_rows(rows)
        missing = {key: value for key, value in rows[0].items() if key != "bytes"}
        wrong = [[missing, rows[1]], [rows[0], {**rows[1], "bytes": False}]]
        wrong.extend([{**rows[0], "bytes": value}, rows[1]]
                     for value in (None, "2", 2.0, -1, 1))
        for report in wrong:
            with self.subTest(report=report), self.assertRaisesRegex(RuntimeError, "byte counts differ"):
                self.validate_rows(report)

    def test_wrong_hash_refuses(self):
        with self.assertRaisesRegex(RuntimeError, "Wiki report hashes differ"):
            self.validate_rows([{**self.rows[0], "sha256": "0" * 64}, self.rows[1]])
