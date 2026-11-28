"""Offline qualification of exact metadata and identity refusals."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "verify-release.py"
spec = importlib.util.spec_from_file_location("release_preflight", SCRIPT)
preflight = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preflight)

V23 = ("Verified using v2 scheme (APK Signature Scheme v2): true\n"
       "Verified using v3 scheme (APK Signature Scheme v3): true\n")
TEST_SIGNER = "f" * 64


def badging(version=5, label="0.2-preview.4", package="com.inta.mobile", sdk=36):
    return (f"package: name='{package}' versionCode='{version}' versionName='{label}'\n"
            f"sdkVersion:'26'\ntargetSdkVersion:'{sdk}'\n")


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
            with patch.object(preflight, "inspect", side_effect=[badging(), "", signer()]):
                self.assertTrue(call()["signatureVerified"])
            for responses in ([badging(4), "", signer()],
                              [badging(label="0.2-preview.3"), "", signer()],
                              [badging(package="different.package"), "", signer()],
                              [badging(sdk=35), "", signer()],
                              [badging(), "A: android:versionCodeMajor", signer()],
                              [badging(), "", signer("a"*64)]):
                with patch.object(preflight, "inspect", side_effect=responses), self.assertRaises(preflight.Refused):
                    call()
            with patch.object(preflight, "inspect") as inspect:
                with self.assertRaises(preflight.Refused):
                    preflight.verify("signed", Path("."), apk, digest, TEST_SIGNER, False)
                apk.write_bytes(b"changed")
                with self.assertRaises(preflight.Refused):
                    call()
                inspect.assert_not_called()

    def test_public_baseline_cannot_be_replaced_by_caller_pin(self):
        with patch.object(preflight, "inspect") as inspect, self.assertRaises(preflight.Refused):
            preflight.verify("baseline", Path("."), Path("fixture.apk"), "f"*64, TEST_SIGNER, False)
        inspect.assert_not_called()


if __name__ == "__main__":
    unittest.main()
