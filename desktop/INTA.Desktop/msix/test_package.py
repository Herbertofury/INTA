import base64
import hashlib
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import package


def block_map(files):
    ns = "{http://schemas.microsoft.com/appx/2010/blockmap}"
    root = ET.Element(ns + "BlockMap", HashMethod="http://www.w3.org/2001/04/xmlenc#sha256")
    for name, payload in files.items():
        item = ET.SubElement(root, ns + "File", Name=name, Size=str(len(payload)))
        for offset in range(0, len(payload), 65536):
            chunk = payload[offset:offset + 65536]
            ET.SubElement(item, ns + "Block", Hash=base64.b64encode(hashlib.sha256(chunk).digest()).decode())
    return root


def content_types():
    root = ET.Element("Types", xmlns="http://schemas.openxmlformats.org/package/2006/content-types")
    for ext, kind in (("png", "image/png"), ("exe", "application/x-msdownload"), ("xml", "application/vnd.ms-appx.manifest+xml")):
        ET.SubElement(root, "Default", Extension=ext, ContentType=kind)
    ET.SubElement(root, "Override", PartName="/AppxBlockMap.xml", ContentType="application/vnd.ms-appx.blockmap+xml")
    return root


class InstallerMetadataTests(unittest.TestCase):
    def test_blockmap_covers_every_byte_and_member(self):
        payload = b"a" * 65536 + b"tail"
        root = block_map({"app.exe": payload})
        item = root[0]

        def check(content):
            stream = io.BytesIO()
            with ZipFile(stream, "w") as bundle:
                bundle.writestr("AppxBlockMap.xml", ET.tostring(root))
                bundle.writestr("app.exe", content)
            with ZipFile(stream) as bundle:
                package.verify_blocks(bundle, {"app.exe"})
        check(payload)
        with self.assertRaisesRegex(ValueError, "checksum"):
            check(payload[:-1] + b"s")
        item.remove(item[-1])
        with self.assertRaisesRegex(ValueError, "omits"):
            check(payload)

    def test_content_type_override_cannot_reclassify_the_entry_point(self):
        root = content_types()

        def check():
            stream = io.BytesIO()
            with ZipFile(stream, "w") as bundle:
                bundle.writestr("[Content_Types].xml", ET.tostring(root))
            with ZipFile(stream) as bundle:
                package.verify_content_types(bundle, False)
        check()
        ET.SubElement(root, "Override", PartName="/INTA.Desktop.exe", ContentType="text/plain")
        with self.assertRaisesRegex(ValueError, "Incorrect installer content type"):
            check()


class InstallerVersionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.template = self.folder / package.MANIFEST
        self.source = (package.HERE / package.MANIFEST).read_bytes()
        for name in package.LOGOS:
            (self.folder / name).write_bytes((package.HERE / name).read_bytes())
        fixture = patch.object(package, "HERE", self.folder)
        fixture.start()
        self.addCleanup(fixture.stop)

    def test_only_identity_version_changes_even_with_alternate_xml_spacing(self):
        self.template.write_bytes(self.source)
        requested = "0.1.7.0"
        canonical = self.source.replace(b'Version="0.1.0.0"', b'Version="0.1.7.0"')
        self.assertEqual(package.manifest(requested), canonical)
        spaced = self.source.replace(b'Version="0.1.0.0"', b"Version = '0.1.0.0'")
        spaced = spaced.replace(b'MinVersion="10.0.19041.0"', b'MinVersion="0.1.0.0"')
        self.template.write_bytes(spaced)
        self.assertEqual(package.manifest(requested), spaced.replace(b"Version = '0.1.0.0'", b"Version = '0.1.7.0'"))

    def test_missing_duplicate_wrong_namespace_and_drifted_identity_are_rejected(self):
        ns = "{http://schemas.microsoft.com/appx/manifest/foundation/windows10}"
        for defect in ("missing", "duplicate", "nested", "namespace", "no-version", "drift"):
            with self.subTest(defect=defect):
                root = ET.fromstring(self.source)
                app = root.find(ns + "Identity")
                if defect == "missing":
                    root.remove(app)
                elif defect == "duplicate":
                    root.append(ET.fromstring(ET.tostring(app)))
                elif defect == "nested":
                    root.remove(app)
                    root.find(ns + "Properties").append(app)
                elif defect == "namespace":
                    app.tag = "{urn:fixture}Identity"
                elif defect == "no-version":
                    del app.attrib["Version"]
                else:
                    app.set("Version", "0.2.0.0")
                self.template.write_bytes(ET.tostring(root))
                with self.assertRaisesRegex(ValueError, "Identity"):
                    package.manifest("0.1.7.0")

    def test_receipt_reads_the_archive_identity_not_just_the_template(self):
        # An inert text fixture: exercise the complete unsigned metadata check, never install it.
        self.template.write_bytes(self.source.replace(b'Version="0.1.0.0"', b'Version = "0.1.0.0"'))
        path = self.folder / "fixture.zip"
        content = b"non-executable fixture"
        pin = hashlib.sha256(content).hexdigest()

        def write(manifest):
            files = {package.EXE: content, package.MANIFEST: manifest}
            files.update({"Assets/" + name: (self.folder / name).read_bytes() for name in package.LOGOS})
            with ZipFile(path, "w") as bundle:
                for name, payload in files.items():
                    bundle.writestr(name, payload)
                bundle.writestr("AppxBlockMap.xml", ET.tostring(block_map(files)))
                bundle.writestr("[Content_Types].xml", ET.tostring(content_types()))

        write(self.template.read_bytes())
        with self.assertRaisesRegex(ValueError, r"requested 0\.1\.7\.0, actual '0\.1\.0\.0'"):
            package.verify(path, pin, "0.1.7.0")
        correct = package.manifest("0.1.7.0")
        for bad in (correct.replace(b"<Identity ", b"<Other "),
                    correct.replace(b"</Package>", b'<Identity Version="0.1.7.0"/></Package>')):
            write(bad)
            with self.assertRaisesRegex(ValueError, "one direct MSIX Package/Identity"):
                package.verify(path, pin, "0.1.7.0")
        write(correct)
        receipt = package.verify(path, pin, "0.1.7.0")
        self.assertEqual(receipt["version"], "0.1.7.0")
        self.assertFalse(receipt["publisherVerified"])
