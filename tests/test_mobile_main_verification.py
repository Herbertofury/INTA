"""Ensure Android's actual merged revision gets the same native checks as its PR."""
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1] / ".github/workflows"


def event(source, name):
    match = re.search(rf"^  {name}:\n((?:    [^\n]*\n|\n)*)", source, re.MULTILINE)
    if not match:
        raise AssertionError(f"Missing {name} trigger")
    return match[1]


def paths(block):
    match = re.search(r"^    paths:\n((?:      - [^\n]+\n)+)", block, re.MULTILINE)
    if not match:
        raise AssertionError("Missing scoped paths")
    return match[1].splitlines()


class AndroidMainVerification(unittest.TestCase):
    def test_main_push_has_same_scope_as_review_for_both_native_gates(self):
        for name in ("inta-mobile-preview.yml", "inta-mobile-api26-smoke.yml"):
            with self.subTest(name=name):
                source = (ROOT / name).read_text(encoding="utf8")
                push = event(source, "push")
                review = event(source, "pull_request")
                self.assertIn("    branches: [main]\n", push)
                self.assertEqual(paths(push), paths(review))
                self.assertIn("permissions:\n  contents: read", source)

    def test_optional_owner_signed_upgrade_remains_manual_only(self):
        source = (ROOT / "inta-mobile-preview.yml").read_text(encoding="utf8")
        for step in ("Fetch the optional signed candidate and exact public baseline",
                     "Optional in-place upgrade with the existing owner-signed identity"):
            with self.subTest(step=step):
                guard = next(line.strip() for line in source.split(f"      - name: {step}\n", 1)[1].splitlines()
                             if line.strip().startswith("if:"))
                self.assertTrue(guard.startswith("if: github.event_name == 'workflow_dispatch' && "), guard)
                self.assertIn("inputs.owner_apk_tag != ''", guard)
                self.assertIn("inputs.owner_apk_sha256 != ''", guard)
