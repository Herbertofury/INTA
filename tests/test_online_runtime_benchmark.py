"""Check that paired Hub benchmark timings describe the same rendered rows."""
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "inta_online_runtime_benchmark", ROOT / "scripts/check-online-runtime.py")
runtime = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(runtime)


class FakePage:
    def __init__(self, candidate, baseline, *, other_catalog=False):
        self.rows = (candidate, baseline)
        self.other_catalog = other_catalog
        self.index = -1

    def goto(self, _url):
        self.index += 1

    def wait_for_selector(self, _selector):
        pass

    def evaluate(self, script):
        if "window.INTA_DATA" in script:
            return {"tools": ["alpha", "beta", "gamma"] if not self.index or not self.other_catalog
                    else ["alpha", "beta"]}
        if "eventsPerSample: 12" not in script:
            raise AssertionError("Unexpected page evaluation")
        ids = self.rows[self.index]
        row = {"tools": len(ids), "eventsPerSample": 12, "runs": [
            {"elapsedMs": value, "replacements": 0, "removedRows": 0} for value in (3, 1, 2)
        ]}
        if "orderedToolIds: expected" in script:
            row["orderedToolIds"] = ids
        return row


class OnlineRuntimeBenchmarkTests(unittest.TestCase):
    def report(self, candidate, baseline, *, paired=True, other_catalog=False):
        page = FakePage(candidate, baseline, other_catalog=other_catalog)
        with patch.object(runtime, "hashlib", SimpleNamespace(sha256=lambda data:
                SimpleNamespace(hexdigest=lambda: data.decode("ascii")))):
            report = runtime.benchmark_report(
                page, ROOT / "candidate.html", ROOT / "baseline.html" if paired else None)
        self.assertEqual(page.index + 1, 2 if paired else 1)
        return report

    def test_equal_rows_keep_same_report_shape_and_measurements(self):
        rows = ["alpha", "beta"]
        report = self.report(rows, rows)
        self.assertEqual(list(report), ["candidate", "baseline", "medianMs"])
        self.assertEqual(report["candidate"], report["baseline"])
        self.assertEqual(list(report["candidate"]), ["tools", "eventsPerSample", "runs", "catalogSha256"])
        self.assertEqual(report["medianMs"], {"candidate": 2, "baseline": 2})
        self.assertEqual(self.report(rows, [], paired=False), {"candidate": report["candidate"]})

    def test_equal_count_is_not_enough_for_paired_results(self):
        for baseline in (["beta", "alpha"], ["alpha", "gamma"]):
            with self.subTest(baseline=baseline), self.assertRaisesRegex(
                    AssertionError, "identical rendered tool IDs in order"):
                self.report(["alpha", "beta"], baseline)

    def test_catalog_mismatch_still_fails_first(self):
        with self.assertRaisesRegex(AssertionError, "identical complete catalog"):
            self.report(["alpha", "beta"], ["beta", "alpha"], other_catalog=True)


if __name__ == "__main__":
    unittest.main()
