"""Keep Android preview selection aligned with the bundled cleanup guide."""
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "mobile/android"


class AndroidPreviewInputsTest(unittest.TestCase):
    def test_bundled_field_notes_alone_select_the_preview(self):
        build = (ANDROID / "build-preview.sh").read_text(encoding="utf8")
        guide = (ANDROID / "src/com/inta/mobile/PopupCleanupGuide.java").read_text(encoding="utf8")
        self.assertIn('getAssets().open("inta-field-notes.json")', guide)
        self.assertIn('-A "$scratch/assets"', build)
        inputs = re.findall(
            r'^install [^\n]*"\$root/\.\./\.\./([^"\n]+)" "\$scratch/assets/inta-field-notes\.json"$',
            build, re.MULTILINE,
        )
        self.assertEqual(inputs, ["data/field-notes.json"])

        workflow = (ROOT / ".github/workflows/inta-mobile-preview.yml").read_text(encoding="utf8")
        paths = re.search(r"^  pull_request:\n    paths:\n((?:      - [^\n]+\n)+)", workflow, re.MULTILINE)
        self.assertIsNotNone(paths)
        selectors = [line.split("- ", 1)[1].strip("'\"") for line in paths[1].splitlines()]
        self.assertEqual(selectors.count(inputs[0]), 1, "Select a field-notes-only PR with one exact path")
