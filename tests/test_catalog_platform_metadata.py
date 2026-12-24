"""The public tool platform labels must be readable strings."""
from pathlib import Path
import runpy
import unittest


VALIDATE = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/build-hub.py"))["validate"]
URL = "https://example.invalid/fixture"


class ToolPlatformTests(unittest.TestCase):
    def validate(self, platforms):
        tool = dict(id="fixture", name="Fixture", summary="Synthetic", bestFor="Synthetic",
                    mode="portable", pricing="Free", homepage=URL, downloadUrl=URL,
                    docsUrl=URL, sourceUrl=URL, reviewedAt="2026-11-01", tier="core",
                    category="productivity", tags=["fixture"], provenance=["Synthetic"],
                    platforms=platforms)
        job = dict(id="fixture-guide", title="Fixture guide", category="Fixture", summary="Synthetic",
                   estimatedTime="1 min", difficulty="Fixture", startHere="Observe", tools=[],
                   steps=[dict(title="Observe", detail="Read sample", command="fixture text only",
                               commandShell="PowerShell", commandPurpose="Fixture",
                               commandSafety="Never run", commandUrl=URL, commandName="Fixture")],
                   verify=["Synthetic"], stopIf=["Synthetic"],
                   sources=[dict(title="Fixture", url=URL)])
        VALIDATE([tool], [job])

    def test_platform_entries_reject_invalid_display_values(self):
        for bad in (None, " ", 17, {"name": "Windows"}):
            with self.subTest(bad=bad):
                with self.assertRaisesRegex(ValueError, "fixture: supported platforms must be nonempty text"):
                    self.validate([bad])

    def test_normal_multiplatform_tool_remains_valid(self):
        self.validate(["Windows", "macOS", "Linux"])
