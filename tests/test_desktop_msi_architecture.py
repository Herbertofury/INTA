"""Exercise the MSI builder up to, but never through, database creation."""

import json
from pathlib import Path
import runpy
import sys
import tempfile
from types import ModuleType
import unittest
from unittest.mock import Mock, patch


BUILDER = Path(__file__).resolve().parents[1] / "native/release/make-msi.py"


class DatabaseBoundary(Exception):
    pass


class InstallerArchitectureTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.payload = Path(work.name).resolve() / "synthetic payload"
        self.output = self.payload.parent / "INTA-Desktop-x64.msi"
        manifest = self.payload / "base/manifest.json"
        manifest.parent.mkdir(parents=True)
        manifest.write_text(json.dumps({"generation": 7, "sourceDigest": "a" * 64}), encoding="utf8")
        self.msi = ModuleType("msilib")
        self.msi.schema = object()
        self.msi.sequence = object()
        self.msi.init_database = Mock(side_effect=DatabaseBoundary)

    def invoke(self):
        args = [str(BUILDER), str(self.payload), str(self.output)]
        with patch.dict(sys.modules, msilib=self.msi), patch.object(sys, "argv", args):
            runpy.run_path(str(BUILDER), run_name="__main__")

    def test_missing_or_non_x64_platform_refused_before_open(self):
        for flag in (None, False, "unknown"):
            with self.subTest(flag=flag):
                if flag is not None:
                    self.msi.AMD64 = flag
                with self.assertRaisesRegex(ValueError, "x64 Python"):
                    self.invoke()
                self.msi.init_database.assert_not_called()
                self.assertFalse(self.output.exists())

    def test_x64_reaches_original_database_boundary(self):
        self.msi.AMD64 = True
        with self.assertRaises(DatabaseBoundary):
            self.invoke()
        self.msi.init_database.assert_called_once()
        args = self.msi.init_database.call_args.args
        self.assertEqual(args[:3], (str(self.output), self.msi.schema, "INTA Desktop"))
        self.assertEqual(args[4], "0.2.7")
        self.assertFalse(self.output.exists())

    def test_existing_destination_is_still_rejected(self):
        self.msi.AMD64 = True
        self.output.write_bytes(b"existing fixture")
        with self.assertRaises(FileExistsError):
            self.invoke()
        self.msi.init_database.assert_not_called()
        self.assertEqual(self.output.read_bytes(), b"existing fixture")
