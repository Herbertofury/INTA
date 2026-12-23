"""Host-only check of exported declarations in the checked-in Mobile manifest."""

import re
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path


ANDROID = "{http://schemas.android.com/apk/res/android}"
PACKAGE = "com.inta.mobile"
LAUNCHER = PACKAGE + ".JobActivity"
COMPONENTS = {"activity", "activity-alias", "provider", "receiver", "service"}
MAX_XML = 64 * 1024


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def name_in_package(name):
    part = r"(?:[^\W\d]|\$)[\w$]*"
    require(isinstance(name, str) and re.fullmatch(rf"\.?{part}(?:\.{part})*", name),
            "missing or invalid component identity")
    if name.startswith("."):
        return PACKAGE + name
    return name if "." in name else PACKAGE + "." + name


def check_manifest(data):
    require(0 < len(data) <= MAX_XML, "manifest size outside host bound")
    try:
        text = data.decode("utf-8")
        require(not re.search(r"<!\s*(?:DOCTYPE|ENTITY)\b", text, re.IGNORECASE),
                "manifest declarations are not allowed")
        manifest = ET.fromstring(text)
    except (UnicodeError, ET.ParseError):
        raise ValueError("invalid manifest XML") from None
    require(manifest.tag == "manifest" and manifest.get("package") == PACKAGE, "wrong manifest identity")
    apps = [child for child in manifest if child.tag.rsplit("}", 1)[-1] == "application"]
    require(len(apps) == 1 and apps[0].tag == "application", "expected one standard application")
    found = {}
    for element in apps[0]:
        kind = element.tag.rsplit("}", 1)[-1]
        if kind not in COMPONENTS:
            continue
        require(element.tag == kind and "exported" not in element.attrib, "wrong component namespace")
        name = name_in_package(element.get(ANDROID + "name"))
        require(name not in found, "duplicate component identity")
        found[name] = element
        expected = "true" if name == LAUNCHER else "false"
        require(element.get(ANDROID + "exported") == expected, "unexpected or implicit component export")
    launch = found.get(LAUNCHER)
    require(launch is not None and launch.tag == "activity", "expected the Mobile launcher activity")
    require(any(
        any(a.get(ANDROID + "name") == "android.intent.action.MAIN" for a in f.findall("action"))
        and any(c.get(ANDROID + "name") == "android.intent.category.LAUNCHER" for c in f.findall("category"))
        for f in launch.findall("intent-filter")
    ), "expected a MAIN/LAUNCHER filter on the Mobile launcher activity")
    for alias in (element for element in found.values() if element.tag == "activity-alias"):
        target = found.get(name_in_package(alias.get(ANDROID + "targetActivity")))
        require(target is not None and target.tag == "activity", "activity alias target is not declared")


FILTER = ('<intent-filter><action android:name="android.intent.action.MAIN"/>'
          '<category android:name="android.intent.category.LAUNCHER"/></intent-filter>')
DEFAULT_LAUNCHER = '<activity android:name=".JobActivity" android:exported="true">' + FILTER + '</activity>'


def fixture(body):
    return (f'<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{PACKAGE}">'
            f'<application>{body}</application></manifest>').encode("utf-8")


class ManifestDeclarationTest(unittest.TestCase):
    def test_checked_in_manifest(self):
        source = Path(__file__).resolve().parent.parent / "AndroidManifest.xml"
        with source.open("rb") as stream:
            check_manifest(stream.read(MAX_XML + 1))

    def test_accepts_private_extensions_and_alternate_prefix(self):
        body = (DEFAULT_LAUNCHER.replace(".JobActivity", LAUNCHER)
                + '<activity android:name="LocalHelp" android:exported="false"/>'
                + '<activity-alias android:name=".Alias" android:exported="false" android:targetActivity=".LocalHelp"/>'
                + '<provider android:name=".Source" android:exported="false" android:authorities="com.inta.mobile.local"/>'
                + '<receiver android:name=".Receiver" android:exported="false"/>'
                + '<service android:name=".Worker" android:exported="false"/>')
        for xml in (fixture(DEFAULT_LAUNCHER), fixture(body).replace(b"android:", b"m:").replace(b"xmlns:android", b"xmlns:m")):
            with self.subTest(length=len(xml)):
                check_manifest(xml)

    def test_refuses_other_or_implicit_exports(self):
        for kind in sorted(COMPONENTS):
            for flag in (' android:exported="true"', "", ' exported="false"'):
                with self.subTest(kind=kind, flag=flag), self.assertRaisesRegex(ValueError, "export|namespace"):
                    check_manifest(fixture(DEFAULT_LAUNCHER + f'<{kind} android:name=".Second"{flag}/>'))
        with self.assertRaisesRegex(ValueError, "namespace"):
            check_manifest(fixture(DEFAULT_LAUNCHER + '<x:service xmlns:x="urn:fixture" android:name=".Other" android:exported="false"/>'))

    def test_refuses_wrong_identity_and_launcher(self):
        for body in (
            "",
            DEFAULT_LAUNCHER.replace('android:exported="true"', 'android:exported="false"'),
            DEFAULT_LAUNCHER.replace('android:exported="true"', ""),
            DEFAULT_LAUNCHER.replace(FILTER, ""),
            DEFAULT_LAUNCHER.replace('<category', '</intent-filter><intent-filter><category'),
            DEFAULT_LAUNCHER.replace("activity ", "service ", 1).replace("</activity>", "</service>"),
            DEFAULT_LAUNCHER + f'<activity android:name="{LAUNCHER}" android:exported="false"/>',
            DEFAULT_LAUNCHER + '<service android:exported="false"/>',
            DEFAULT_LAUNCHER + '<service android:name=".123" android:exported="false"/>',
            DEFAULT_LAUNCHER + '<activity-alias android:name=".Alias" android:exported="false" android:targetActivity=".Missing"/>',
        ):
            with self.subTest(body=body), self.assertRaises(ValueError):
                check_manifest(fixture(body))

    def test_refuses_invalid_xml_or_namespace(self):
        good = fixture(DEFAULT_LAUNCHER)
        for xml in (
            b"<manifest>", b"\xff", bytes(MAX_XML + 1),
            b'<!DOCTYPE manifest []>' + good,
            good.replace(PACKAGE.encode(), b"com.example.fixture", 1),
            good.replace(b"http://schemas.android.com/apk/res/android", b"urn:wrong"),
            good.replace(b"</manifest>", b"<application/></manifest>"),
        ):
            with self.subTest(length=len(xml)), self.assertRaises(ValueError):
                check_manifest(xml)


if __name__ == "__main__":
    unittest.main()
