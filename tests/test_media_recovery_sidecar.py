"""Stable Recovery checksum handling, with an inert stream and no device or network."""
import errno
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock


spec = importlib.util.spec_from_file_location(
    "creator_sidecar", Path(__file__).resolve().parents[1] / "media/inta-media.py")
media = importlib.util.module_from_spec(spec)
spec.loader.exec_module(media)


class RecoverySidecarTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.sums = self.folder / media.SUMS
        self.image = self.folder / "fixture.bin"
        self.data = b"synthetic bytes, not an image"
        self.digest = hashlib.sha256(self.data).hexdigest()
        self.entry = f"{self.digest}  {self.image.name}\n".encode()
        self.listing = b"0" * 64 + b"  inventory.json\r\n" + self.entry.replace(b"\n", b"\r\n")
        self.enterContext(mock.patch.object(media, "RECOVERY_ISO", self.image.name))
        self.enterContext(mock.patch.dict(media.STABLE_RECOVERY, sha256=self.digest))
        self.open = self.enterContext(mock.patch.object(media.urllib.request, "urlopen", side_effect=self.reply))

    def reply(self, url, timeout):
        tag = media.STABLE_RECOVERY["tag"]
        base = media.ASSET_ROOT + tag + "/"
        files = {media.SUMS: self.entry, self.image.name: self.data}
        if url == media.RELEASE_API + tag:
            assets = [dict(name=k, size=len(v), browser_download_url=base + k) for k, v in files.items()]
            return io.BytesIO(json.dumps(dict(tag_name=tag, draft=False, prerelease=False, assets=assets)).encode())
        return io.BytesIO(files[url.removeprefix(base)])

    def download(self):
        media.download_release(self.folder, media.STABLE_RECOVERY)

    def test_new_file_then_preserve_complete_matching_lists(self):
        self.download()
        self.assertEqual(self.sums.read_text(encoding="ascii"), self.entry.decode())
        for data in [self.listing, self.listing.replace(b"  fixture", b" *fixture")]:
            self.image.write_bytes(b"previous")
            self.sums.write_bytes(data)
            before = self.sums.stat()
            self.download()
            self.assertEqual(self.sums.read_bytes(), data)
            self.assertEqual(self.sums.stat().st_mtime_ns, before.st_mtime_ns)
            self.assertEqual(self.image.read_bytes(), self.data)
            self.assertEqual(set(self.folder.iterdir()), {self.image, self.sums})

    def test_unusable_lists_refused_before_network_or_replacement(self):
        self.image.write_bytes(b"previous")
        for data in [b"", b"not a checksum", self.entry * 2, b"f" * 64 + b"  fixture.bin\n",
                     self.entry + b"A" * 64 + b"  fixture.bin\n", b"\xff" + self.entry, self.entry + b" " * 65536]:
            with self.subTest(length=len(data)):
                self.open.reset_mock()
                self.sums.write_bytes(data)
                with self.assertRaisesRegex(ValueError, "SHA256SUMS"):
                    self.download()
                self.open.assert_not_called()
                self.assertEqual(self.sums.read_bytes(), data)
                self.assertEqual(self.image.read_bytes(), b"previous")

    def test_directory_refused_before_network(self):
        self.sums.mkdir()
        with self.assertRaisesRegex(ValueError, "SHA256SUMS"):
            self.download()
        self.open.assert_not_called()

    @unittest.skipUnless(os.name == "posix", "POSIX link and FIFO fixture")
    def test_link_and_fifo_refused_without_opening(self):
        self.open.side_effect = AssertionError("Unexpected network access")
        other = self.folder / "other"
        other.write_bytes(self.listing)
        self.sums.symlink_to(other)
        with self.assertRaisesRegex(ValueError, "SHA256SUMS"):
            self.download()
        self.assertEqual(other.read_bytes(), self.listing)
        self.sums.unlink()
        os.mkfifo(self.sums)
        with self.assertRaisesRegex(ValueError, "SHA256SUMS"):
            self.download()
        self.open.assert_not_called()

    def test_unpaired_existing_image_refused_before_network(self):
        self.image.write_bytes(b"previous")
        with self.assertRaisesRegex(ValueError, "empty folder"):
            self.download()
        self.open.assert_not_called()
        self.assertEqual(self.image.read_bytes(), b"previous")
        self.assertFalse(self.sums.exists())

    def test_late_sidecar_never_overwritten_before_move(self):
        stream = media.stream_verified

        def intervening_save(*args):
            stream(*args)
            self.sums.write_bytes(b"new evidence")

        for existed in [False, True]:
            if existed:
                self.sums.write_bytes(self.listing)
                self.image.write_bytes(b"previous")
            with mock.patch.object(media, "stream_verified", side_effect=intervening_save):
                with self.assertRaisesRegex(ValueError, "SHA256SUMS"):
                    self.download()
            self.assertEqual(self.sums.read_bytes(), b"new evidence")
            if existed:
                self.assertEqual(self.image.read_bytes(), b"previous")
            else:
                self.assertFalse(self.image.exists())

    def test_failed_final_replace_preserves_image_and_never_removes_a_list(self):
        replace = Path.replace
        self.image.write_bytes(b"previous")

        def fail_publish(path, target):
            if target != self.image:
                return replace(path, target)
            if race == "edited":
                self.sums.write_bytes(b"other evidence")
            elif race == "recreated":
                self.sums.unlink()
                self.sums.write_bytes(self.entry)
            elif race == "replaced":
                other = self.folder / "other"
                other.write_bytes(self.entry)
                replace(other, self.sums)
            raise PermissionError("destination busy")

        for race, remaining in [("none", self.listing), ("edited", b"other evidence"),
                                ("replaced", self.entry), ("recreated", self.entry)]:
            with self.subTest(race=race):
                self.open.reset_mock()
                self.sums.write_bytes(self.listing)
                with mock.patch.object(Path, "replace", fail_publish):
                    with self.assertRaisesRegex(PermissionError, "destination busy"):
                        self.download()
                self.assertEqual(self.open.call_count, 3)
                self.assertEqual(self.image.read_bytes(), b"previous")
                self.assertEqual(self.sums.read_bytes(), remaining)
                self.assertEqual(set(self.folder.iterdir()), {self.image, self.sums})
        # Only an explicit retry reuses the now-valid list.
        self.download()
        self.assertEqual(self.image.read_bytes(), self.data)
        self.assertEqual(self.sums.read_bytes(), self.entry)

    @unittest.skipUnless(os.name == "posix", "POSIX hard link preflight")
    def test_unsupported_folder_refused_before_network(self):
        with mock.patch.object(os, "link", side_effect=OSError(errno.EOPNOTSUPP, "unsupported")):
            with self.assertRaisesRegex(ValueError, "verify a direct Recovery download"):
                self.download()
        self.open.assert_not_called()
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_unwritable_folder_refused_before_network(self):
        for paired in [False, True]:
            if paired:
                self.image.write_bytes(b"previous")
                self.sums.write_bytes(self.listing)
            with mock.patch.object(tempfile, "TemporaryDirectory", side_effect=PermissionError("read only")):
                with self.assertRaisesRegex(ValueError, "empty local folder"):
                    self.download()
            self.open.assert_not_called()
        self.assertEqual(self.image.read_bytes(), b"previous")
        self.assertEqual(self.sums.read_bytes(), self.listing)

    def test_new_image_publish_failure_creates_no_sidecar(self):
        owner, name = (Path, "rename") if os.name == "nt" else (os, "link")
        publish = getattr(owner, name)

        def denied(source, target):
            if target == self.image:
                raise PermissionError("destination busy")
            return publish(source, target)

        with mock.patch.object(owner, name, denied):
            with self.assertRaisesRegex(ValueError, "empty local folder"):
                self.download()
        self.assertEqual(self.open.call_count, 3)
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_racing_image_creation_cannot_be_overwritten(self):
        owner, name = (Path, "rename") if os.name == "nt" else (os, "link")
        publish = getattr(owner, name)

        def raced(source, target):
            if target == self.image:
                self.image.write_bytes(b"other image")
            return publish(source, target)

        with mock.patch.object(owner, name, raced):
            with self.assertRaisesRegex(ValueError, "empty local folder"):
                self.download()
        self.assertEqual(self.image.read_bytes(), b"other image")
        self.assertFalse(self.sums.exists())

    def test_conflict_after_move_reports_incomplete_pair_without_rollback(self):
        original = Path.open

        def raced(path, mode="r", *args, **kwargs):
            if path == self.sums and mode == "xb":
                self.sums.write_bytes(b"later evidence")
            return original(path, mode, *args, **kwargs)

        with mock.patch.object(Path, "open", raced):
            with self.assertRaisesRegex(ValueError, "Do not use this pair"):
                self.download()
        self.assertEqual(self.sums.read_bytes(), b"later evidence")
        self.assertEqual(self.image.read_bytes(), self.data)
        self.assertEqual(set(self.folder.iterdir()), {self.image, self.sums})

    def test_changed_image_after_move_cannot_report_success(self):
        original = Path.open

        def raced(path, mode="r", *args, **kwargs):
            if path == self.sums and mode == "xb":
                other = self.folder / "other"
                other.write_bytes(b"other image")
                other.replace(self.image)
            return original(path, mode, *args, **kwargs)

        with mock.patch.object(Path, "open", raced):
            with self.assertRaisesRegex(ValueError, "Do not use this pair"):
                self.download()
        self.assertEqual(self.image.read_bytes(), b"other image")
        self.assertEqual(self.sums.read_bytes(), self.entry)

    def test_bad_transfer_leaves_no_new_sidecar(self):
        self.data = b"failed verification"
        with self.assertRaisesRegex(ValueError, "Verification failed"):
            self.download()
        self.assertEqual(list(self.folder.iterdir()), [])
