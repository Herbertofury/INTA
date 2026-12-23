"""Exercise Rescue candidate staging through the actual CLI entry point."""
import hashlib
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/stage-rescue-candidate-iso.py"
SPEC = importlib.util.spec_from_file_location("stage_candidate", SCRIPT)
STAGE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(STAGE)


class RescueCandidateStagingTransaction(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.archive = self.root / "candidate.zip"
        self.destination = self.root / "staged"
        self.iso = b"synthetic candidate only" * 100000
        self.creator = b"synthetic creator only"
        self.iso_sha = hashlib.sha256(self.iso).hexdigest()
        with zipfile.ZipFile(self.archive, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr(STAGE.ISO, self.iso)
            archive.writestr(STAGE.CREATOR, self.creator)
            archive.writestr(STAGE.SUMS, f"{self.iso_sha}  {STAGE.ISO}\n"
                             f"{hashlib.sha256(self.creator).hexdigest()}  {STAGE.CREATOR}\n")
        self.archive_sha = hashlib.sha256(self.archive.read_bytes()).hexdigest()

    def invoke(self, archive_sha=None):
        args = [str(SCRIPT), str(self.archive), str(self.destination),
                archive_sha or self.archive_sha, self.iso_sha, str(len(self.iso))]
        with patch.object(sys, "argv", args):
            STAGE.main()

    def assert_retry(self):
        self.assertFalse(self.destination.exists())
        self.invoke()
        self.assertEqual(list(self.destination.iterdir()), [self.destination / STAGE.ISO])
        self.assertEqual((self.destination / STAGE.ISO).read_bytes(), self.iso)

    def test_bad_archive_does_not_block_corrected_retry(self):
        with self.assertRaises(SystemExit):
            self.invoke("0" * 64)
        self.assert_retry()

    def test_written_bytes_must_match_even_when_archive_verification_succeeds(self):
        original = STAGE.verify_and_copy

        def corrupt(archive, archive_sha, iso_sha, iso_bytes, write):
            def corrupted_write(block):
                return write(bytes([block[0] ^ 1]) + block[1:])
            original(archive, archive_sha, iso_sha, iso_bytes, corrupted_write)

        with patch.object(STAGE, "verify_and_copy", side_effect=corrupt):
            with self.assertRaises(SystemExit):
                self.invoke()
        self.assert_retry()

    def test_existing_destination_is_never_changed(self):
        self.destination.mkdir()
        sentinel = self.destination / "unrelated"
        sentinel.write_bytes(b"preserve")
        with self.assertRaises(SystemExit):
            self.invoke()
        self.assertEqual(list(self.destination.iterdir()), [sentinel])
        self.assertEqual(sentinel.read_bytes(), b"preserve")
