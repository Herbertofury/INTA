"""Offline subprocess contract for exact published application downloads."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock


ROOT = Path(__file__).resolve().parents[1]
CHECK = Path("scripts/verify-product-download.py")
CATALOG = Path("data/product-releases.json")
ANDROID = Path("mobile/android/upgrade-baseline.json")
GUIDE = Path("docs/rescue.md")
CREATOR = "INTA-Media-Creator.pyz"
RECOVERY_ISO = "inta-rescue-recovery-amd64.iso"
RECOVERY_SHA256 = "c6cdce492702fa57c96d40f8a5e519c4c1f5458dfc669c607460ea0382e2b2bb"
RECOVERY = "rescue-recovery-20261128.2"
UPDATED = "rescue-media-20261207"
APK = "INTA-Mobile-Android.apk"
MSI = "INTA-Desktop-x64.msi"
ZIP = "INTA-Desktop-portable-x64.zip"


class CreatorCardTests(unittest.TestCase):
    def test_only_one_companion_link_on_the_card_before_checking_either_creator(self):
        main = runpy.run_path(str(ROOT / CHECK))["main"]
        catalog = (ROOT / CATALOG).read_text(encoding="utf-8")
        guide = (ROOT / GUIDE).read_text(encoding="utf-8")
        link = f"https://github.com/Herbertofury/INTA/releases/download/{RECOVERY}/{CREATOR}"
        updated = link.replace(RECOVERY, UPDATED)
        _, body = guide.split("<!-- INTA:PRODUCT-RELEASES:START -->")
        card, _ = body.split("<!-- INTA:PRODUCT-RELEASES:END -->")
        self.assertEqual(card.count(link), 1)

        def also(url):
            return guide.replace(card, card.replace(link, f"{link}) [Other]({url}"))

        for case, text, allowed in (
            ("canonical", guide, True), ("duplicate", also(link), False),
            ("competing", also(updated), False), ("query", also(updated + "?download=1"), False),
            ("backup", also(link + ".bak"), True),
            ("other file", also(link.replace(CREATOR, "Other-" + CREATOR)), True),
            ("outside", f"[Other]({updated})\n{guide}\n[Other]({updated})", True),
        ):
            records = {ROOT / CATALOG: catalog, ROOT / GUIDE: text}
            for tag in (RECOVERY, UPDATED):
                check = mock.Mock(return_value="unreadable-file")
                with (
                    self.subTest(case=case, tag=tag),
                    mock.patch.object(Path, "read_text", lambda path, **_: records[path]),
                    mock.patch.dict(main.__globals__, check=check),
                    mock.patch("builtins.print") as output,
                ):
                    self.assertEqual(main(["--creator", tag, CREATOR]), 2)
                    reason = json.loads(output.call_args.args[0])["reason"]
                    if allowed:
                        check.assert_called_once()
                        self.assertEqual(check.call_args.args[1]["tag"], tag)
                        self.assertEqual(reason, "unreadable-file")
                    else:
                        check.assert_not_called()
                        self.assertEqual(reason, "release-pins-inconsistent")


class RecoveryCardTests(unittest.TestCase):
    def test_channel_conflict_refuses_before_a_local_byte_check(self):
        main = runpy.run_path(str(ROOT / CHECK))["main"]
        catalog = json.loads((ROOT / CATALOG).read_text(encoding="utf-8"))
        guide = (ROOT / GUIDE).read_text(encoding="utf-8")
        recovery, = [product for product in catalog["products"] if product["id"] == "rescue"]
        for channel, reason in (("stable", "unreadable-file"),
                                ("preview", "release-pins-inconsistent")):
            recovery["channel"] = channel
            records = {ROOT / CATALOG: json.dumps(catalog), ROOT / GUIDE: guide}
            check = mock.Mock(return_value="unreadable-file")
            with (
                self.subTest(channel=channel),
                mock.patch.object(Path, "read_text", lambda path, **_: records[path]),
                mock.patch.dict(main.__globals__, check=check),
                mock.patch("builtins.print") as output,
            ):
                self.assertEqual(main(["--recovery", RECOVERY, RECOVERY_ISO]), 2)
                output.assert_called_once()
                self.assertEqual(json.loads(output.call_args.args[0]),
                                 {"status": "refused", "reason": reason})
                if channel == "stable":
                    check.assert_called_once()
                    path, pin = check.call_args.args
                    self.assertEqual((path.name, pin["tag"]), (RECOVERY_ISO, RECOVERY))
                else:
                    check.assert_not_called()


class ReleaseMetadataTests(unittest.TestCase):
    def test_schema_version_must_be_exact_integer_before_any_local_check(self):
        main = runpy.run_path(str(ROOT / CHECK))["main"]
        catalog = json.loads((ROOT / CATALOG).read_text(encoding="utf-8"))
        android = (ROOT / ANDROID).read_text(encoding="utf-8")
        for version, valid in ((1, True), (True, False), (1.0, False),
                               ("1", False), (None, False), (2, False)):
            catalog["schemaVersion"] = version
            records = {ROOT / CATALOG: json.dumps(catalog), ROOT / ANDROID: android}
            for arg in ("--list", MSI, ZIP, APK):
                check = mock.Mock(return_value="unreadable-file")
                with (
                    self.subTest(version=repr(version), arg=arg),
                    mock.patch.object(Path, "read_text", lambda path, **_: records[path]),
                    mock.patch.dict(main.__globals__, check=check),
                    mock.patch("builtins.print") as output,
                ):
                    self.assertEqual(main([arg]), 0 if valid and arg == "--list" else 2)
                    output.assert_called_once()
                    result = json.loads(output.call_args.args[0])
                    if valid and arg == "--list":
                        self.assertEqual(result["status"], "listed")
                        self.assertEqual([row["file"] for row in result["downloads"]], [MSI, ZIP, APK])
                        check.assert_not_called()
                    elif valid:
                        self.assertEqual(result, {"status": "refused", "reason": "unreadable-file"})
                        check.assert_called_once()
                        self.assertEqual(check.call_args.args[1]["file"], arg)
                    else:
                        self.assertEqual(result, {"status": "refused",
                                                  "reason": "release-pins-inconsistent"})
                        check.assert_not_called()

    def test_duplicate_json_fields_refuse_before_listing_or_checking(self):
        main = runpy.run_path(str(ROOT / CHECK))["main"]
        clean = {path: (ROOT / path).read_text(encoding="utf-8") for path in (CATALOG, ANDROID)}
        for path, field, ignored in (
            (CATALOG, '"schemaVersion":', '99'),
            (CATALOG, '"tag":', '"not-the-reviewed-release"'),
            (CATALOG, '"file":', '"wrong-file.msi"'),
            (ANDROID, '"apkSha256":', '"' + '0' * 64 + '"'),
            (ANDROID, '"package":', '"com.example.fixture"'),
            (ANDROID, '"tag":', '"not-the-reviewed-release"'),
        ):
            records = {ROOT / item: value for item, value in clean.items()}
            self.assertIn(field, records[ROOT / path])
            records[ROOT / path] = records[ROOT / path].replace(field, field + ignored + ', ' + field, 1)
            for arg in ("--list", MSI, ZIP, APK):
                check = mock.Mock(return_value="unreadable-file")
                with (
                    self.subTest(path=path, field=field, arg=arg),
                    mock.patch.object(Path, "read_text", lambda file, **_: records[file]),
                    mock.patch.dict(main.__globals__, check=check),
                    mock.patch("builtins.print") as output,
                ):
                    self.assertEqual(main([arg]), 2)
                    check.assert_not_called()
                    output.assert_called_once()
                    self.assertEqual(json.loads(output.call_args.args[0]),
                                     {"status": "refused", "reason": "release-pins-inconsistent"})


class DownloadTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.downloads = self.root / "private case name"
        self.downloads.mkdir()

    def invoke(self, *args, code, origin=ROOT):
        proc = subprocess.run([sys.executable, "-B", str(origin / CHECK), *map(str, args)],
                              cwd=self.downloads, capture_output=True, text=True, timeout=10)
        self.assertEqual(proc.returncode, code, proc.stdout + proc.stderr)
        self.assertEqual(proc.stderr, "")
        self.assertNotIn("private case name", proc.stdout)
        if args == ("--help",):
            self.assertIn("No download", proc.stdout)
            return
        self.assertEqual(len(proc.stdout.splitlines()), 1)
        return json.loads(proc.stdout)

    def fixture(self):
        for relative in (CHECK, CATALOG, ANDROID):
            (self.root / relative).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / relative, self.root / relative)

    def test_public_catalog_and_help(self):
        self.invoke("--help", code=0)
        rows = self.invoke("--list", code=0)["downloads"]
        self.assertEqual([r["file"] for r in rows], [MSI, ZIP, APK])
        self.assertEqual([r["bytes"] for r in rows], [56254464, 56506825, 115265])
        self.assertEqual(rows[-1]["sha256"], json.loads((ROOT / ANDROID).read_text())["apkSha256"])
        for row in rows:
            self.assertRegex(row["sha256"], r"^[a-f0-9]{64}$")
            self.assertEqual(row["url"], "https://github.com/Herbertofury/INTA/releases/download/"
                             + row["tag"] + "/" + row["file"])

    def test_match_then_same_size_tamper_with_replaced_sidecar(self):
        self.fixture()
        path = self.downloads / APK
        data = b"X" * 115265
        path.write_bytes(data)
        baseline = json.loads((self.root / ANDROID).read_text())
        baseline["apkSha256"] = hashlib.sha256(data).hexdigest()
        (self.root / ANDROID).write_text(json.dumps(baseline))
        ok = self.invoke(path, code=0, origin=self.root)
        self.assertEqual((ok["status"], ok["scope"]), ("match", "file-bytes-only"))
        self.assertEqual(ok["sha256"], baseline["apkSha256"])
        self.assertEqual(path.read_bytes(), data)
        wrong = data[:-1] + b"Y"
        path.write_bytes(wrong)
        (self.downloads / "SHA256SUMS").write_text(hashlib.sha256(wrong).hexdigest() + "  " + APK)
        result = self.invoke(path, code=1, origin=self.root)
        self.assertEqual(result["reason"], "sha256-mismatch")
        self.assertEqual(result["expected"]["sha256"], ok["sha256"])
        self.assertEqual(path.read_bytes(), wrong)

    def test_multiblock_and_wrong_length(self):
        check = runpy.run_path(str(ROOT / CHECK))["check"]
        data = b"A" * (1024 * 1024) + b"B"
        path = self.downloads / ZIP
        path.write_bytes(data)
        pin = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        self.assertIsNone(check(path, pin))
        path.write_bytes(data[:-1] + b"C")
        self.assertEqual(check(path, pin), "sha256-mismatch")
        for name in (MSI, ZIP, APK):
            (self.downloads / name).write_bytes(b"short")
            self.assertEqual(self.invoke(name, code=1)["reason"], "size-mismatch")

    def test_refuses_missing_renamed_directory_and_bad_arguments(self):
        self.assertEqual(self.invoke(MSI, code=2)["reason"], "unreadable-file")
        (self.downloads / MSI).mkdir()
        self.assertEqual(self.invoke(MSI, code=2)["reason"], "not-regular-file")
        for args in [(), ("--private case name",), (MSI, "private case name")]:
            self.assertEqual(self.invoke(*args, code=2)["reason"], "invalid-arguments")
        self.assertEqual(self.invoke("private case name.apk", code=2)["reason"], "unsupported-download")
        for name in ["inta-rescue-recovery-amd64.iso", "INTA-Media-Creator.pyz"]:
            self.assertEqual(self.invoke(name, code=2)["help"], "docs/rescue-media.md")

    @unittest.skipUnless(os.name == "posix", "POSIX link and FIFO fixture")
    def test_special_files_are_not_read(self):
        (self.downloads / ZIP).write_bytes(b"sample")
        (self.downloads / MSI).symlink_to(ZIP)
        os.mkfifo(self.downloads / APK)
        for name in (MSI, APK):
            self.assertEqual(self.invoke(name, code=2)["reason"], "not-regular-file")

    def test_changed_tag_duplicate_or_swapped_files_fail_closed(self):
        self.fixture()
        for change in ("tag", "duplicate", "cross-product", "android"):
            with self.subTest(change=change):
                obj = json.loads((ROOT / CATALOG).read_text())
                desktop, mobile = obj["products"][:2]
                if change == "tag":
                    desktop["tag"] = "desktop-0.2-preview.2"
                elif change == "duplicate":
                    obj["products"].append(desktop)
                elif change == "cross-product":
                    desktop["downloads"], mobile["downloads"] = mobile["downloads"], desktop["downloads"]
                else:
                    baseline = json.loads((self.root / ANDROID).read_text())
                    baseline["tag"] = "mobile-0.2-preview.4"
                    (self.root / ANDROID).write_text(json.dumps(baseline))
                (self.root / CATALOG).write_text(json.dumps(obj))
                self.assertEqual(self.invoke("--list", code=2, origin=self.root)["reason"],
                                 "release-pins-inconsistent")

    def creator_fixture(self):
        self.fixture()
        (self.root / GUIDE).parent.mkdir()
        shutil.copyfile(ROOT / GUIDE, self.root / GUIDE)

    def test_creator_exact_tag_and_bytes_not_neighboring_checksums(self):
        self.creator_fixture()
        path = self.downloads / CREATOR
        script = (ROOT / CHECK).read_text(encoding="utf-8")
        for tag, size, sha, other in (
            (RECOVERY, 22_879, "58b5285a04c0050a3dd53e42405014afa1891f1d4d381275e9f420174f2d6a72", UPDATED),
            (UPDATED, 986_909, "6349cb0cd08619d0b0183639dd6a3652e18775b638a4ed935ebff72f2cbfabaf", RECOVERY),
        ):
            with self.subTest(tag=tag):
                data = b"X" * size
                digest = hashlib.sha256(data).hexdigest()
                path.write_bytes(data)
                (self.downloads / "SHA256SUMS").write_text(f"{digest}  {CREATOR}\n")
                result = self.invoke("--creator", tag, path, code=1)
                self.assertEqual(result["reason"], "sha256-mismatch")
                self.assertEqual(result["expected"]["sha256"], sha)
                self.assertEqual(self.invoke("--creator", other, path, code=1)["reason"], "size-mismatch")
                # Substitute only the digest inside a private copy of the verifier.
                # No binary release asset is required or run by these tests.
                (self.root / CHECK).write_text(script.replace(sha, digest), encoding="utf-8")
                (self.downloads / "SHA256SUMS").write_text("not a checksum")
                (self.downloads / (CREATOR + ".bak")).write_bytes(b"backup")
                match = self.invoke("--creator", tag, path, code=0, origin=self.root)
                self.assertEqual((match["scope"], match["bytes"], match["sha256"]),
                                 ("file-bytes-only", size, digest))
                self.assertEqual(match["url"], f"https://github.com/Herbertofury/INTA/releases/download/{tag}/{CREATOR}")
                self.assertEqual(path.read_bytes(), data)
                self.assertEqual((self.downloads / (CREATOR + ".bak")).read_bytes(), b"backup")

    def test_creator_requires_exact_name_and_explicit_valid_tag(self):
        for name in [CREATOR + ".bak", "INTA-Media-Creator (1).pyz", CREATOR.lower(), APK, "anything.iso"]:
            self.assertEqual(self.invoke("--creator", UPDATED, name, code=2)["reason"], "unsupported-download")
        for args in [(), (CREATOR,), ("latest", CREATOR), ("private case name", CREATOR), (UPDATED, CREATOR, CREATOR)]:
            self.assertEqual(self.invoke("--creator", *args, code=2)["reason"], "invalid-arguments")
        self.assertEqual(self.invoke("--creator", RECOVERY, CREATOR, code=2)["reason"], "unreadable-file")
        (self.downloads / CREATOR).mkdir()
        self.assertEqual(self.invoke("--creator", RECOVERY, CREATOR, code=2)["reason"], "not-regular-file")

    def test_creator_refuses_conflicting_release_metadata(self):
        self.creator_fixture()
        catalog = (ROOT / CATALOG).read_text(encoding="utf-8")
        guide = (ROOT / GUIDE).read_text(encoding="utf-8")
        obj = json.loads(catalog)
        obj["products"].append(next(p for p in obj["products"] if p["id"] == "rescue"))
        swapped = guide.replace(RECOVERY, "@swap@").replace(UPDATED, RECOVERY).replace("@swap@", UPDATED)
        for bad_catalog, bad_guide in [
            (catalog.replace(RECOVERY, UPDATED), guide),
            (catalog.replace(CREATOR, CREATOR + ".bak"), guide),
            (json.dumps(obj), guide),
            (catalog.replace('"tag": "' + RECOVERY, '"tag": "other", "tag": "' + RECOVERY), guide),
            (catalog, swapped),
            (catalog, guide.replace(f"/{RECOVERY}/{CREATOR}", f"/{UPDATED}/{CREATOR}")),
            (catalog, guide.replace(UPDATED, "rescue-media-20261208")),
            (catalog, guide + "\n[Other](https://github.com/Herbertofury/INTA/releases/tag/rescue-media-20261208)"),
        ]:
            (self.root / CATALOG).write_text(bad_catalog, encoding="utf-8")
            (self.root / GUIDE).write_text(bad_guide, encoding="utf-8")
            result = self.invoke("--creator", UPDATED, CREATOR, code=2, origin=self.root)
            self.assertEqual(result["reason"], "release-pins-inconsistent")
        self.assertEqual(len(self.invoke("--list", code=0, origin=self.root)["downloads"]), 3)

    def test_recovery_requires_explicit_tag_and_original_filename(self):
        default = self.invoke(RECOVERY_ISO, code=2)
        self.assertEqual((default["reason"], default["help"]), ("unsupported-download", "docs/rescue-media.md"))
        for args in ((), (RECOVERY,), (UPDATED, RECOVERY_ISO), ("latest", RECOVERY_ISO),
                     ("rescue-45951274984.1", RECOVERY_ISO), (RECOVERY, RECOVERY_ISO, CREATOR)):
            self.assertEqual(self.invoke("--recovery", *args, code=2)["reason"], "invalid-arguments")
        for name in (CREATOR, "inta-rescue-amd64.iso", "inta-winpe-amd64.iso", RECOVERY_ISO + ".bak"):
            self.assertEqual(self.invoke("--recovery", RECOVERY, name, code=2)["reason"], "unsupported-download")
        self.assertEqual(self.invoke("--creator", RECOVERY, RECOVERY_ISO, code=2)["reason"], "unsupported-download")
        self.assertEqual(self.invoke("--recovery", RECOVERY, RECOVERY_ISO, code=2)["reason"], "unreadable-file")
        (self.downloads / RECOVERY_ISO).mkdir()
        self.assertEqual(self.invoke("--recovery", RECOVERY, RECOVERY_ISO, code=2)["reason"], "not-regular-file")

    def test_recovery_checks_pinned_bytes_without_trusting_a_sidecar(self):
        self.creator_fixture()
        path = self.downloads / RECOVERY_ISO
        data = b"plain synthetic text, not a disk image"
        path.write_bytes(data)
        args = ("--recovery", RECOVERY, path)
        size = self.invoke(*args, code=1)
        self.assertEqual(size["reason"], "size-mismatch")
        expected = size["expected"]
        self.assertEqual((expected["bytes"], expected["sha256"]), (635_254_784, RECOVERY_SHA256))
        self.assertEqual(expected["url"], f"https://github.com/Herbertofury/INTA/releases/download/{RECOVERY}/{RECOVERY_ISO}")

        # Use tiny fixture pins in a disposable script copy. Never require a real image.
        script = (ROOT / CHECK).read_text(encoding="utf-8")
        fixture = script.replace("635_254_784", str(len(data))).replace(RECOVERY_SHA256, hashlib.sha256(data).hexdigest())
        (self.root / CHECK).write_text(fixture, encoding="utf-8")
        match = self.invoke(*args, code=0, origin=self.root)
        self.assertEqual((match["scope"], match["tag"], match["file"]), ("file-bytes-only", RECOVERY, RECOVERY_ISO))
        self.assertEqual(list(self.downloads.iterdir()), [path])
        wrong = data[:-1] + b"!"
        path.write_bytes(wrong)
        sidecar = self.downloads / "SHA256SUMS"
        claims = f"{hashlib.sha256(wrong).hexdigest()}  {RECOVERY_ISO}\n"
        sidecar.write_text(claims, encoding="ascii")
        self.assertEqual(self.invoke(*args, code=1, origin=self.root)["reason"], "sha256-mismatch")
        self.assertEqual((path.read_bytes(), sidecar.read_text(encoding="ascii")), (wrong, claims))

    def test_recovery_refuses_conflicting_metadata_before_file_access(self):
        self.creator_fixture()
        catalog = (ROOT / CATALOG).read_text(encoding="utf-8")
        guide = (ROOT / GUIDE).read_text(encoding="utf-8")
        link = f"https://github.com/Herbertofury/INTA/releases/download/{RECOVERY}/{RECOVERY_ISO}"
        for bad_catalog, bad_guide in (
            (catalog.replace(RECOVERY, UPDATED), guide),
            (catalog.replace("2026-11-28.2", "2026-11-28.3"), guide),
            (catalog.replace(CREATOR, RECOVERY_ISO), guide),
            (catalog.replace(RECOVERY_ISO, RECOVERY_ISO + ".bak"), guide),
            (catalog, guide.replace(link, link.replace(RECOVERY, UPDATED))),
            (catalog, guide.replace(link, link + ") [Other](" + link.replace(RECOVERY, UPDATED))),
        ):
            (self.root / CATALOG).write_text(bad_catalog, encoding="utf-8")
            (self.root / GUIDE).write_text(bad_guide, encoding="utf-8")
            result = self.invoke("--recovery", RECOVERY, RECOVERY_ISO, code=2, origin=self.root)
            self.assertEqual(result["reason"], "release-pins-inconsistent")
