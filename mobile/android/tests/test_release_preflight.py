"""Offline qualification of metadata, identity and upgrade evidence."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from xml.etree import ElementTree

SCRIPT = Path(__file__).resolve().parents[1] / "verify-release.py"
spec = importlib.util.spec_from_file_location("release_preflight", SCRIPT)
preflight = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preflight)

upgrade_spec = importlib.util.spec_from_file_location("owner_upgrade", SCRIPT.with_name("verify-owner-upgrade.py"))
upgrade = importlib.util.module_from_spec(upgrade_spec)
upgrade_spec.loader.exec_module(upgrade)

V23 = ("Verified using v2 scheme (APK Signature Scheme v2): true\n"
       "Verified using v3 scheme (APK Signature Scheme v3): true\n")
TEST_SIGNER = "f" * 64


def badging(version=5, label="0.2-preview.4", package="com.inta.mobile", sdk=36):
    return (f"package: name='{package}' versionCode='{version}' versionName='{label}'\n"
            f"sdkVersion:'26'\ntargetSdkVersion:'{sdk}'\n")


def manifest_tree(version=5, label="0.2-preview.4"):
    ns = "http://schemas.android.com/apk/res/android"
    return (f"N: android={ns} (line=2)\n"
            "  E: manifest (line=2)\n"
            f"    A: {ns}:versionCode(0x0101021b)={version}\n"
            f'    A: {ns}:versionName(0x0101021c)="{label}" (Raw: "{label}")\n'
            '    A: package="com.inta.mobile" (Raw: "com.inta.mobile")\n'
            "      E: uses-sdk (line=4)\n"
            f"        A: {ns}:minSdkVersion(0x0101020c)=26\n"
            "      E: application (line=5)\n")


def signer(value=TEST_SIGNER):
    return f"{V23}Number of signers: 1\nSigner #1 certificate SHA-256 digest: {value}\n"


class PreflightTest(unittest.TestCase):
    def test_checked_in_manifest_strictly_advances(self):
        candidate, old = preflight.manifest(), preflight.baseline()
        preflight.release_increment(candidate, old)
        self.assertGreater(candidate["versionCode"], old["versionCode"])
        for fields in (
            {"versionCode": 4}, {"versionCode": 3}, {"versionName": "0.2-preview.3"},
            {"minSdk": 25}, {"targetSdk": 35}, {"package": "wrong.package"},
        ):
            with self.subTest(fields=fields), self.assertRaises(preflight.Refused):
                preflight.release_increment(dict(candidate, **fields), old)

    def test_refuses_ambiguous_metadata_or_signer(self):
        for data in (badging() + badging(), badging().replace("sdkVersion", "unknown"),
                     badging() + "targetSdkVersion:'36'\n"):
            with self.assertRaises(preflight.Refused):
                preflight.parse_badging(data)
        for data in (signer() + signer(), signer().replace("signers: 1", "signers: 2"),
                     signer().replace(V23, ""), signer() + "Number of signers: 1\n"):
            with self.assertRaises(preflight.Refused):
                preflight.parse_signer(data)

    def test_candidate_requires_exact_metadata_digest_and_signer(self):
        with tempfile.TemporaryDirectory() as directory:
            apk = Path(directory) / "fixture.apk"
            apk.write_bytes(b"synthetic metadata inspection input, no real APK parsing")
            digest = preflight.measure(apk)
            call = lambda: preflight.verify("signed", Path("."), apk, digest, TEST_SIGNER, True)
            with patch.object(preflight, "inspect", side_effect=[badging(), manifest_tree(), signer()]):
                self.assertTrue(call()["signatureVerified"])
            for responses in ([badging(4), manifest_tree(), signer()],
                              [badging(label="0.2-preview.3"), manifest_tree(), signer()],
                              [badging(package="different.package"), manifest_tree(), signer()],
                              [badging(sdk=35), manifest_tree(), signer()],
                              [badging(), "A: android:versionCodeMajor", signer()],
                              [badging(), manifest_tree(), signer("a"*64)]):
                with patch.object(preflight, "inspect", side_effect=responses), self.assertRaises(preflight.Refused):
                    call()
            with patch.object(preflight, "inspect") as inspect:
                with self.assertRaises(preflight.Refused):
                    preflight.verify("signed", Path("."), apk, digest, TEST_SIGNER, False)
                apk.write_bytes(b"changed")
                with self.assertRaises(preflight.Refused):
                    call()
                inspect.assert_not_called()

    def test_manifest_tree_requires_the_reviewed_root_before_the_first_child(self):
        tree = manifest_tree()
        lines = tree.splitlines(keepends=True)
        header, attributes, children = "".join(lines[:2]), lines[2:5], "".join(lines[5:])
        metadata = preflight.manifest()
        reordered = header + "".join(reversed(attributes)) + children
        preflight.verify_manifest_tree(reordered, metadata)
        short = reordered.replace("http://schemas.android.com/apk/res/android:", "android:")
        preflight.verify_manifest_tree(short.replace("(0x0101021b)=5", "=0x00000005"), metadata)
        preflight.verify_manifest_tree(manifest_tree(4, "0.2-preview.3"), preflight.baseline())
        for bad in ("", " \n", "no manifest", tree.replace("E: manifest", "E: resources"),
                    tree + tree, header, header + "".join(attributes),
                    header + children + "".join(attributes), header + attributes[0] + children,
                    header + attributes[0] + "".join(attributes) + children,
                    tree.replace("com.inta.mobile", "other.package"), manifest_tree(4),
                    manifest_tree(label="0.2-preview.3"), tree.replace("A: package", "not an attribute"),
                    header + "    A: android:versionCodeMajor=1\n" + "".join(attributes) + children):
            with self.subTest(tree=bad), self.assertRaises(preflight.Refused):
                preflight.verify_manifest_tree(bad, metadata)

    def test_missing_manifest_evidence_stops_before_any_signature_check(self):
        with tempfile.TemporaryDirectory() as directory:
            apk = Path(directory) / "fixture.apk"
            apk.write_bytes(b"inert fixture")
            digest = preflight.measure(apk)
            for mode in ("baseline", "unsigned", "signed"):
                badge = badging(4, "0.2-preview.3") if mode == "baseline" else badging()
                with self.subTest(mode=mode), patch.object(preflight, "inspect", side_effect=[badge, ""]) as inspect:
                    with self.assertRaisesRegex(preflight.Refused, "manifest root"):
                        preflight.verify(mode, Path("."), apk, digest, TEST_SIGNER, True)
                    self.assertEqual(inspect.call_count, 2)

    def test_public_baseline_cannot_be_replaced_by_caller_pin(self):
        with patch.object(preflight, "inspect") as inspect, self.assertRaises(preflight.Refused):
            preflight.verify("baseline", Path("."), Path("fixture.apk"), "f"*64, TEST_SIGNER, False)
        inspect.assert_not_called()


def checklist_frame(*overrides):
    root = ElementTree.Element("hierarchy")
    for row in overrides:
        attrs = {"text": "Confirm scope and back up", "package": "com.inta.mobile",
                 "class": "android.widget.CheckBox", "checkable": "true", "checked": "true",
                 "enabled": "true", "bounds": "[2,4][20,30]", **row}
        ElementTree.SubElement(root, "node", {k: v for k, v in attrs.items() if v is not None})
    return ElementTree.tostring(root)


class UpgradeSnapshotTest(unittest.TestCase):
    def setUp(self):
        self.files = {}
        self.directories = set()
        self.dumps = []
        self.taps = []
        self.swipes = []
        self.guest = {"ro.boot.qemu.avd_name": b"inta-test-owner\r\n",
                      "ro.hardware": b"ranchu\r\n", "ro.build.version.sdk": b"36\r\n"}
        self.adb = self.enterContext(patch.object(upgrade.subprocess, "check_output", side_effect=self.respond))
        self.enterContext(patch.object(upgrade.time, "sleep"))

    def respond(self, cmd, timeout):
        self.assertEqual(cmd[:3], ["fixture", "-s", "emulator-5584"])
        self.assertEqual(timeout, 25)
        match cmd[3:]:
            case ["shell", "getprop", prop]:
                return self.guest.get(prop, b"")
            case ["shell", "am", "force-stop" | "start", *_]:
                pass
            case ["shell", "input", "tap", x, y]:
                self.taps.append((x, y))
            case ["shell", "wm", "size"]:
                return b"Physical size: 1080x1920"
            case ["shell", "input", "swipe", *coords]:
                self.swipes.append(coords)
            case ["shell", "mkdir", folder]:
                self.assertRegex(folder, r"^/sdcard/inta-upgrade-[0-9a-f]{32}$")
                if folder in self.directories:
                    raise FileExistsError
                self.directories.add(folder)
            case ["shell", "uiautomator", "dump", path]:
                self.dumps.append(path)
                state = next(self.frames)
                if state is None:
                    return b"ERROR: could not get idle state."
                self.files[path] = state if isinstance(state, bytes) else checklist_frame({"checked": state})
            case ["exec-out", "cat", path]:
                return self.files.get(path, b"")
            case ["shell", "rm", "-f", path]:
                self.assertEqual(path, self.dumps[-1])
                self.files.pop(path, None)
            case ["shell", "rmdir", folder]:
                self.directories.remove(folder)
            case _:
                self.fail(f"Unexpected command: {cmd}")
        return b""

    def exercise(self, action, *frames):
        self.frames = iter(frames)
        upgrade.main("fixture", "emulator-5584", action)

    def test_fresh_record_and_check(self):
        self.exercise("record", "false", "true")
        self.exercise("check", "true")
        self.assertEqual(self.taps, [("11", "17")])
        self.assertEqual(len(set(self.dumps)), 3)
        self.assertFalse(self.files or self.directories)

    def test_wrong_identity_cannot_tap_or_confirm(self):
        for wrong in ({"package": "other.app"}, {"package": None}, {"class": "android.widget.TextView"},
                      {"class": None}, {"checkable": "false"}, {"checkable": None},
                      {"checked": None}, {"checked": "unknown"}):
            for action in ("record", "check"):
                state = "false" if action == "record" else "true"
                frame = checklist_frame({"checked": state, **wrong})
                with self.subTest(action=action, wrong=wrong), self.assertRaisesRegex(RuntimeError, "INTA checklist"):
                    self.exercise(action, frame, "true")
        self.assertFalse(self.taps or self.swipes or self.files or self.directories)

    def test_duplicate_label_is_never_upgrade_evidence(self):
        for first, second in (({}, {}), ({}, {"checked": "false"}), ({"checked": "false"}, {}),
                              ({"package": "other.app"}, {"checked": "false"})):
            with self.subTest(first=first, second=second), self.assertRaisesRegex(RuntimeError, "INTA checklist"):
                self.exercise("check", checklist_frame(first, second), "true")
        with self.assertRaisesRegex(RuntimeError, "INTA checklist"):
            self.exercise("record", checklist_frame({"checked": "false"}, {}), "true")
        with self.assertRaisesRegex(RuntimeError, "INTA checklist"):
            self.exercise("check", checklist_frame({}).replace(b"hierarchy", b"other"))
        self.assertFalse(self.taps or self.swipes or self.files or self.directories)

    def test_scroll_only_with_app_present_and_never_confirm_absent_label(self):
        foreign = checklist_frame({"package": "other.app", "text": "Elsewhere"})
        with self.assertRaisesRegex(RuntimeError, "did not retain"):
            self.exercise("check", *([foreign] * 8))
        self.assertFalse(self.taps or self.swipes)
        other = checklist_frame({"text": "Another item"})
        self.exercise("check", foreign, other, "true")
        self.assertEqual(len(self.swipes), 1)
        with self.assertRaisesRegex(RuntimeError, "did not retain"):
            self.exercise("check", *([other] * 8))
        self.assertEqual(len(self.swipes), 9)
        self.assertFalse(self.taps or self.files or self.directories)

    def test_no_write_cannot_reuse_checked_baseline(self):
        self.exercise("record", "false", "true")
        with self.assertRaisesRegex(RuntimeError, "upgrade UI snapshot"):
            self.exercise("check", None)
        self.assertFalse(self.files or self.directories)

    def test_unchecked_candidate_never_tapped(self):
        with self.assertRaisesRegex(RuntimeError, "did not retain"):
            self.exercise("check", *(["false"] * 8))
        self.assertEqual(len(set(self.dumps)), 8)
        self.assertFalse(self.taps or self.files or self.directories)

    def test_reused_serial_wrong_guest_cannot_touch_apps_or_ui(self):
        clean = dict(self.guest)
        for prop, value in (("ro.boot.qemu.avd_name", b"inta-test-ci"),
                            ("ro.boot.qemu.avd_name", b"personal-device"),
                            ("ro.boot.qemu.avd_name", b""),
                            ("ro.hardware", b"other"),
                            ("ro.hardware", b""),
                            ("ro.build.version.sdk", b"26"),
                            ("ro.build.version.sdk", b""),
                            ("ro.build.version.sdk", b"36\n36")):
            for action in ("record", "check"):
                with self.subTest(prop=prop, value=value, action=action):
                    self.guest = {**clean, prop: value}
                    self.adb.reset_mock()
                    self.frames = iter(["false", "true"] if action == "record" else ["true"])
                    with self.assertRaisesRegex(ValueError, "dedicated API 36 owner acceptance emulator"):
                        upgrade.main("fixture", "emulator-5584", action)
                    calls = [c.args[0][3:] for c in self.adb.call_args_list]
                    self.assertTrue(calls)
                    self.assertTrue(all(command[:2] == ["shell", "getprop"] for command in calls), calls)
                    self.assertFalse(self.taps or self.swipes or self.dumps or self.files or self.directories)
        self.guest = clean

    def test_refuse_unclean_record_and_unowned_paths(self):
        for serial, action in (("other", "record"), ("emulator-5584", "other")):
            with self.assertRaises(ValueError):
                upgrade.main("fixture", serial, action)
        self.adb.assert_not_called()
        with self.assertRaisesRegex(ValueError, "already populated"):
            self.exercise("record", "true")
        self.assertFalse(self.taps or self.files or self.directories)
        folder = "/sdcard/inta-upgrade-" + "1" * 32
        self.directories.add(folder)
        self.files[folder + "/ui.xml"] = b"untouched"
        with patch.object(upgrade.secrets, "token_hex", return_value="1" * 32), self.assertRaises(FileExistsError):
            self.exercise("check", "true")
        self.assertEqual(self.directories, {folder})
        self.assertEqual(self.files, {folder + "/ui.xml": b"untouched"})


if __name__ == "__main__":
    unittest.main()
