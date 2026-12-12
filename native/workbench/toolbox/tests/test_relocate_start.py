"""Exercise interruptions before the first verified file is copied."""

from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import manage
import relocate


class RelocationStartup(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory(prefix="INTA copy "))
        self.base = Path(temp).resolve()
        self.source = self.base / "source"
        self.destination = self.base / "@工具 backup"
        key = manage.init(self.source)["toolboxId"]
        self.staging = self.base / f".{self.destination.name}.{key}.inta-copy"
        self.receipt = self.base / (self.staging.name + ".json")
        self.owner_file = self.source / "technician notes.txt"
        self.owner_file.write_bytes(b"preserve this file")
        self.source_inventory = relocate.inventory(self.source, skip_lock=True)

    def verify_retry(self):
        self.assertFalse(self.destination.exists())
        self.assertEqual(relocate.inventory(self.source, skip_lock=True), self.source_inventory)
        result = relocate.copy(self.source, self.destination)
        self.assertEqual(result["state"], "verified")
        self.assertEqual(relocate.inventory(self.destination), self.source_inventory)
        self.assertEqual(relocate.inventory(self.source, skip_lock=True), self.source_inventory)
        self.assertFalse(self.receipt.exists())
        self.assertFalse(self.staging.exists())

    def test_receipt_write_failure_leaves_no_unowned_stage_and_can_retry(self):
        original = manage.dump

        def interrupt(path, value):
            if path == self.receipt:
                raise OSError("interrupted before receipt was saved")
            return original(path, value)

        with patch.object(manage, "dump", side_effect=interrupt):
            with self.assertRaisesRegex(OSError, "interrupted"):
                relocate.copy(self.source, self.destination)
        self.assertFalse(self.receipt.exists())
        self.assertFalse(self.staging.exists())
        self.verify_retry()

    def test_valid_receipt_without_stage_is_resumable(self):
        original = Path.mkdir

        def interrupt(path, *args, **kwargs):
            if path == self.staging:
                raise OSError("interrupted before stage directory was created")
            return original(path, *args, **kwargs)

        with patch.object(Path, "mkdir", interrupt):
            with self.assertRaisesRegex(OSError, "interrupted"):
                relocate.copy(self.source, self.destination)
        self.assertTrue(self.receipt.is_file())
        self.assertFalse(self.staging.exists())
        self.verify_retry()

    def test_unowned_stage_and_mismatched_receipt_are_never_adopted(self):
        self.staging.mkdir()
        (self.staging / "unrelated.txt").write_bytes(b"do not adopt")
        with self.assertRaises(manage.Failure):
            relocate.copy(self.source, self.destination)
        self.assertFalse(self.receipt.exists())
        self.assertEqual((self.staging / "unrelated.txt").read_bytes(), b"do not adopt")
        manage.dump(self.receipt, {"schemaVersion": 1, "toolboxId": "not-the-current-toolbox"})
        with self.assertRaises(manage.Failure):
            relocate.copy(self.source, self.destination)
        self.assertFalse(self.destination.exists())
        self.assertEqual((self.staging / "unrelated.txt").read_bytes(), b"do not adopt")
        self.assertEqual(relocate.inventory(self.source, skip_lock=True), self.source_inventory)
