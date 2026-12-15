import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]


class KnowledgeReportOutput(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        for name in ("data", "scripts"):
            shutil.copytree(ROOT / name, self.root / name, ignore=shutil.ignore_patterns("__pycache__"))

    def run_report(self, output):
        return subprocess.run(
            [sys.executable, str(self.root / "scripts/check-knowledge.py"),
             "--as-of", "2026-12-15", "--output", str(output)],
            cwd=self.root, capture_output=True, text=True, timeout=30,
        )

    def test_rejects_canonical_paths_and_aliases_without_changing_any_input(self):
        source = self.root / "data/tools.json"
        other = self.root / "data/news-sources.json"
        original, other_original = source.read_bytes(), other.read_bytes()
        direct = self.root / "data/../data/tools.json"
        sym, hard = self.root / "input-link.json", self.root / "input-hard.json"
        sym.symlink_to(source)
        os.link(other, hard)
        try:
            for output in (direct, sym, hard, self.root / "data/new-report.json"):
                source.write_bytes(original)
                other.write_bytes(other_original)
                with self.subTest(output=output.name):
                    result = self.run_report(output)
                    self.assertEqual(result.returncode, 2, result.stderr)
                    self.assertIn("outside canonical data", result.stderr)
                    self.assertEqual(source.read_bytes(), original)
                    self.assertEqual(other.read_bytes(), other_original)
        finally:
            self.assertTrue(sym.is_symlink())
        self.assertFalse((self.root / "data/new-report.json").exists())

    def test_documented_report_path_replaces_stale_report_and_preserves_source_bytes(self):
        sources = {p: p.read_bytes() for p in (self.root / "data").glob("*.json")}
        output = self.root / "reports/knowledge-health.json"
        output.parent.mkdir()
        output.write_text("stale", encoding="utf-8")
        result = self.run_report(output)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Knowledge organization passed", result.stdout)
        report = json.loads(output.read_bytes())
        self.assertEqual(report["asOf"], "2026-12-15")
        self.assertGreater(report["counts"]["tools"], 0)
        self.assertEqual({p: p.read_bytes() for p in sources}, sources)
        self.assertEqual(list(output.parent.iterdir()), [output])

    def test_invalid_catalog_leaves_existing_report_intact(self):
        output = self.root / "knowledge-health.json"
        output.write_text('{"previous":true}', encoding="utf-8")
        (self.root / "data/research-queue.json").write_text("{", encoding="utf-8")
        result = self.run_report(output)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(output.read_text(encoding="utf-8"), '{"previous":true}')

    def test_failed_report_replacement_cleans_staging_file(self):
        output = self.root / "reports/knowledge-health.json"
        output.mkdir(parents=True)
        marker = output / "keep.txt"
        marker.write_text("unrelated", encoding="utf-8")
        result = self.run_report(output)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn("Could not save knowledge report", result.stderr)
        self.assertEqual(marker.read_text(encoding="utf-8"), "unrelated")
        self.assertEqual(list(output.parent.iterdir()), [output])
