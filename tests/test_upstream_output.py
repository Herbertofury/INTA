import contextlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Thread
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("upstream_output", ROOT / "scripts/check-upstreams.py")
upstream = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(upstream)


class UpstreamOutput(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.catalog = self.root / "catalog.json"
        self.original = b'[{"id":"a"},{"id":"b"}]\n'
        self.catalog.write_bytes(self.original)
        self.output = self.root / "report.json"

    def invoke(self, output):
        args = ["check-upstreams", "--catalog", str(self.catalog), "--output", str(output)]
        with patch.object(sys, "argv", args), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return upstream.main()

    def test_catalog_aliases_are_rejected_before_inspection(self):
        sym = self.root / "symlink.json"
        hard = self.root / "hardlink.json"
        sym.symlink_to(self.catalog.name)
        hard.hardlink_to(self.catalog)
        for output in (self.catalog, sym, hard):
            self.catalog.write_bytes(self.original)
            with self.subTest(output=output), patch.object(upstream, "inspect", return_value={"status": "manual-version-review"}) as inspect:
                with self.assertRaises(SystemExit) as outcome:
                    self.invoke(output)
                self.assertEqual(outcome.exception.code, 2)
                inspect.assert_not_called()
                self.assertEqual(self.catalog.read_bytes(), self.original)
        self.assertTrue(sym.is_symlink())

    def test_custom_catalog_cannot_overwrite_default_catalog(self):
        default = self.root / "default.json"
        default.write_bytes(self.original)
        with patch.object(upstream, "CATALOG", default), patch.object(upstream, "inspect") as inspect:
            with self.assertRaises(SystemExit) as outcome:
                self.invoke(default)
            self.assertEqual(outcome.exception.code, 2)
            inspect.assert_not_called()
        self.assertEqual(default.read_bytes(), self.original)

    def test_real_cli_writes_an_empty_fixture_without_network(self):
        self.catalog.write_text("[]", encoding="utf-8")
        self.output.write_text("previous", encoding="utf-8")
        result = subprocess.run(
            [sys.executable, str(ROOT / "scripts/check-upstreams.py"),
             "--catalog", str(self.catalog), "--output", str(self.output)],
            capture_output=True, text=True, check=True,
        )
        self.assertIn("Reported 0/0 tools", result.stdout)
        self.assertEqual(json.loads(self.output.read_bytes())["results"], [])
        self.assertEqual(self.catalog.read_text(encoding="utf-8"), "[]")

    def test_real_cli_replaces_stale_report_with_both_vendor_results(self):
        class Fixture(BaseHTTPRequestHandler):
            def do_HEAD(self):
                self.send_response(200 if self.path == "/ok" else 503)
                self.end_headers()

            def log_message(self, *_args):
                pass

        with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
            server_thread = Thread(target=server.serve_forever, daemon=True)
            server_thread.start()
            try:
                base = f"http://127.0.0.1:{server.server_port}"
                catalog = json.dumps([
                    dict(id=name, name=name, reviewedAt="2026-12-15",
                         sourceUrl=base, homepage=base, downloadUrl=f"{base}/{name}")
                    for name in ("retry", "ok")
                ])
                self.catalog.write_text(catalog, encoding="utf-8")
                self.output.write_text("stale report", encoding="utf-8")
                process = subprocess.run(
                    [sys.executable, str(ROOT / "scripts/check-upstreams.py"),
                     "--catalog", str(self.catalog), "--output", str(self.output),
                     "--workers", "2", "--timeout", "3"],
                    capture_output=True, text=True, timeout=10,
                )
            finally:
                server.shutdown()
                server_thread.join()
        self.assertEqual(process.returncode, 2, process.stderr)
        self.assertIn("Reported 2/2 tools; 1 unresolved", process.stdout)
        report = json.loads(self.output.read_bytes())
        self.assertEqual([(r["id"], r["httpStatus"], r["status"]) for r in report["results"]],
                         [("retry", 503, "unresolved"), ("ok", 200, "manual-version-review")])
        self.assertFalse(report["installed"])
        self.assertEqual(self.catalog.read_text(encoding="utf-8"), catalog)
        self.assertEqual(set(self.root.iterdir()), {self.catalog, self.output})

    def test_failed_promotion_keeps_previous_report_and_cleans_staging_file(self):
        self.output.write_bytes(b'{"previous":true}\n')
        with patch.object(upstream, "inspect", return_value={"status": "release-observed"}), patch("os.replace", side_effect=OSError("fixture: promotion failed")):
            with self.assertRaisesRegex(OSError, "promotion failed"):
                self.invoke(self.output)
        self.assertEqual(self.output.read_bytes(), b'{"previous":true}\n')
        self.assertEqual(set(self.root.iterdir()), {self.catalog, self.output})

    def test_unresolved_run_still_replaces_report_with_complete_results(self):
        self.output.write_text("old", encoding="utf-8")
        def inspect(tool, timeout):
            return {"id": tool["id"], "status": "unresolved" if tool["id"] == "a" else "manual-version-review"}
        with patch.object(upstream, "inspect", side_effect=inspect), self.assertRaises(SystemExit) as outcome:
            self.invoke(self.output)
        self.assertEqual(outcome.exception.code, 2)
        report = json.loads(self.output.read_bytes())
        self.assertEqual((report["reported"], report["unresolved"], report["installed"]), (2, 1, False))
        self.assertEqual([row["id"] for row in report["results"]], ["a", "b"])
        self.assertEqual(self.catalog.read_bytes(), self.original)
        self.assertEqual(set(self.root.iterdir()), {self.catalog, self.output})
