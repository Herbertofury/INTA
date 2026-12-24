import hashlib
import importlib.util
from pathlib import Path
import re
import struct
import tempfile
import unittest
import xml.etree.ElementTree as ET


spec = importlib.util.spec_from_file_location("verify_preview", Path(__file__).with_name("verify-preview.py"))
preview = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preview)


class PreviewWorkflowTests(unittest.TestCase):
    def test_linked_inputs_select_preview_on_pull_request_and_push(self):
        desktop = Path(__file__).resolve().parent
        root = desktop.parents[1]
        project = ET.parse(desktop / "INTA.Desktop.csproj")
        inputs = [node.attrib["Include"] for node in project.findall(".//Compile[@Include]")]
        inputs.append(project.findtext(".//ApplicationIcon"))
        paths = [(desktop / name.replace("\\", "/")).resolve() for name in inputs]
        shared = {p.relative_to(root).as_posix() for p in paths if not p.is_relative_to(desktop)}

        # Keep external files explicit; unrelated agent/native edits need not build the preview.
        workflow = (root / ".github/workflows/inta-desktop-preview.yml").read_text(encoding="utf-8")
        for event in ("pull_request", "push"):
            with self.subTest(event=event):
                block = re.search(rf"^  {event}:\n(?:    .*\n)*?    paths:\n((?:      - .*\n)+)",
                                  workflow, re.MULTILINE)
                self.assertIsNotNone(block)
                filters = {line[8:].strip("'\"") for line in block[1].splitlines()}
                self.assertEqual(shared - filters, set())


class StorageStatusTests(unittest.TestCase):
    def test_live_name_is_current_when_storage_text_changes(self):
        source = Path(__file__).with_name("StorageWindow.cs").read_text(encoding="utf-8")
        source = re.sub(r"//[^\n]*|/\*.*?\*/", "", source, flags=re.DOTALL)
        self.assertRegex(source, r"\bLabel\s+_status\s*=[^;]*\bLiveSetting\s*=\s*AutomationLiveSetting\.Polite\b")
        setter = re.search(r"\bvoid\s+SetStatus\s*\(\s*string\s+(\w+)\s*\)\s*\{([^{}]*)\}", source)
        self.assertIsNotNone(setter)
        parameter, body = setter.groups()
        write = re.compile(r"_status\s*\.\s*(Text|AccessibleName)\s*=\s*" + re.escape(parameter) + r"\s*;")
        self.assertEqual(write.sub("", body).strip(), "", "Expected direct status label assignments")
        order = write.findall(body)
        self.assertCountEqual(order, ["Text", "AccessibleName"])

        # WinForms raises a live-region event inside the Text setter. Replay the
        # two writes on a fake label; checking only the final name misses stale events.
        label = {"Text": "Ready", "AccessibleName": "Ready"}
        names = []
        for message in ("Reading", "Reading", "Complete", "Ready"):
            for field in order:
                previous = label["Text"]
                label[field] = message
                if label["Text"] != previous:
                    names.append(label["AccessibleName"])
        self.assertEqual(names, ["Reading", "Complete", "Ready"])


class PreviewPackageTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.exe = self.directory / preview.EXE
        self.sums = self.directory / preview.SUMS
        self.data = bytearray(512)
        self.data[:2] = b"MZ"
        struct.pack_into("<I", self.data, 60, 128)
        struct.pack_into("<4sHHIIIHH", self.data, 128, b"PE\0\0", 0x8664, 1, 0, 0, 0, 240, 0x22)
        struct.pack_into("<H", self.data, 152, 0x20B)
        struct.pack_into("<H", self.data, 220, 2)
        self.pin = self.write_package(self.data)

    def write_package(self, data):
        self.exe.write_bytes(data)
        pin = hashlib.sha256(data).hexdigest()
        self.sums.write_bytes(f"{pin}  {preview.EXE}\n".encode("ascii"))
        return pin

    def test_matching_gui_pe_and_exact_inventory(self):
        self.assertEqual(preview.verify(self.directory, self.pin.upper()),
                         {"file": preview.EXE, "bytes": len(self.data), "sha256": self.pin, "target": "win-x64"})
        (self.directory / "companion.dll").write_bytes(b"unused")
        with self.assertRaisesRegex(ValueError, "Expected exactly"):
            preview.verify(self.directory, self.pin)

    def test_tampered_exe_and_replacement_receipt(self):
        self.exe.write_bytes(self.data + b"modified")
        with self.assertRaisesRegex(ValueError, "Downloaded executable"):
            preview.verify(self.directory, self.pin)
        self.write_package(self.data + b"modified")
        with self.assertRaisesRegex(ValueError, "receipt"):
            preview.verify(self.directory, self.pin)

    def test_bad_headers_still_rejected_with_matching_digest(self):
        for offset, value in [(0, b"ZZ"), (60, b"\xff" * 4), (128, b"XE"),
                              (132, b"\x64\xaa"), (148, b"\xff\xff"),
                              (150, b"\x22\x20"), (152, b"\x0b\x01"), (220, b"\x03\0")]:
            with self.subTest(offset=offset):
                image = self.data.copy()
                image[offset:offset + len(value)] = value
                pin = self.write_package(image)
                with self.assertRaises(ValueError):
                    preview.verify(self.directory, pin)

    def test_manifest_cannot_redirect_or_hide_a_second_path(self):
        for receipt in (f"{self.pin}  ../outside.exe\n", f"{self.pin}  {preview.EXE}\n\nextra"):
            with self.subTest(receipt=receipt):
                self.sums.write_bytes(receipt.encode("ascii"))
                with self.assertRaises(ValueError):
                    preview.verify(self.directory, self.pin)
