import importlib.util
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/check-knowledge.py"
spec = importlib.util.spec_from_file_location("inta_knowledge_cli", SCRIPT)
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class KnowledgeReportOutput(unittest.TestCase):
    def test_blocked_output_reports_failure_without_traceback(self):
        with TemporaryDirectory() as tmp:
            output = Path(tmp) / "report.json"
            output.mkdir()
            marker = output / "keep.txt"
            marker.write_text("existing entry", encoding="utf-8")
            process = subprocess.run([sys.executable, str(SCRIPT), "--as-of", "2099-12-31",
                                      "--output", str(output)], capture_output=True, text=True)
            self.assertEqual(process.returncode, 1)
            self.assertIn("Could not write knowledge report:", process.stderr)
            self.assertNotIn("Traceback", process.stderr)
            self.assertNotIn("Knowledge organization passed", process.stdout)
            self.assertEqual(marker.read_text(encoding="utf-8"), "existing entry")
            self.assertEqual(list(Path(tmp).iterdir()), [output])

    def test_failed_replacement_preserves_previous_bytes_and_cleans_temp(self):
        with TemporaryDirectory() as tmp:
            output = Path(tmp) / "report.json"
            output.write_bytes(b"previous report")
            with patch.object(Path, "replace", side_effect=PermissionError("fixture lock")):
                with self.assertRaises(PermissionError):
                    checker.write_report(output, {"report": "replacement"})
            self.assertEqual(output.read_bytes(), b"previous report")
            self.assertEqual(list(Path(tmp).iterdir()), [output])

    def test_report_creates_parent_and_replaces_existing_copy(self):
        with TemporaryDirectory() as tmp:
            output = Path(tmp) / "reports" / "knowledge.json"
            checker.write_report(output, {"topic": "Résumé"})
            self.assertEqual(output.read_bytes(), '{\n  "topic": "Résumé"\n}\n'.encode("utf-8"))
            checker.write_report(output, {"topic": "Updated"})
            self.assertEqual(output.read_text(encoding="utf-8"), '{\n  "topic": "Updated"\n}\n')
            self.assertEqual(list(output.parent.iterdir()), [output])
