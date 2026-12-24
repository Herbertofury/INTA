"""Inert evidence fixtures for the documented Linux/Windows mobile receipt."""
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

TOOL = Path(__file__).resolve().parents[1] / "verify-owner-receipt.py"
SPEC = importlib.util.spec_from_file_location("owner_receipt", TOOL)
receipt_tool = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(receipt_tool)

SOURCE = "a1" * 20
OTHER = "b2" * 20
UNSIGNED = "c3" * 32
SIGNED = "d4" * 32
SIGNER = "e5" * 32
META = {"package": "com.inta.mobile", "versionCode": 5, "versionName": "0.2-preview.4",
        "minSdk": 26, "targetSdk": 36}


def fixture(*, upper=False, newline="\n", source=SOURCE, unsigned=UNSIGNED, signed=SIGNED,
            preflight=None, qualification=None, extra=()):
    before = dict(META, apkSha256=unsigned, signerSha256=SIGNER, signatureVerified=False, fixtureOnly=False)
    after = dict(META, apkSha256=signed, signerSha256=SIGNER, signatureVerified=True, fixtureOnly=False)
    if preflight:
        before.update(preflight)
    if qualification:
        after.update(qualification)
    if upper:
        source, unsigned = source.upper(), unsigned.upper()
    lines = ["Source revision: " + source, "Verified input SHA-256: " + unsigned,
             "Release preflight: " + json.dumps(before), "Signed APK qualification: " + json.dumps(after),
             "Number of signers: 1", "Verified using v2 scheme (APK Signature Scheme v2): true",
             "Verified using v3 scheme (APK Signature Scheme v3): true",
             "Signer #1 certificate SHA-256 digest: " + SIGNER, *extra]
    body = (newline.join(lines) + newline).encode("utf-8")
    return body, checksums(body, signed, newline)


def checksums(body, signed=SIGNED, newline="\n"):
    return (newline.join((signed + "  INTA-Mobile-Android.apk",
                           hashlib.sha256(body).hexdigest() + "  verification.txt")) + newline).encode("ascii")


class OwnerReceiptTest(unittest.TestCase):
    def exercise(self, body, sums, **overrides):
        approved = dict(tag="mobile-0.2-preview.4", checkout=SOURCE, tag_commit=SOURCE,
                        approved_unsigned=UNSIGNED, signed_digest=SIGNED, metadata=META, signer=SIGNER)
        return receipt_tool.validate(body, sums, **{**approved, **overrides})

    def test_linux_windows_receipts_match_independent_pins(self):
        for upper, newline in ((False, "\n"), (True, "\r\n")):
            with self.subTest(upper=upper, newline=newline):
                body, sums = fixture(upper=upper, newline=newline)
                result = self.exercise(body, sums)
                self.assertEqual(result["receiptSha256"], hashlib.sha256(body).hexdigest())
                self.assertEqual(result["sourceRevision"], SOURCE)
                self.assertEqual(result["unsignedSha256"], UNSIGNED)
                self.assertEqual(result["signedSha256"], SIGNED)
                self.assertIs(result["receiptConsistencyVerified"], True)
                self.assertNotIn("signatureVerified", result)

    def test_tag_and_accepted_source_are_not_inferred_from_version(self):
        body, sums = fixture()
        for overrides in ({"tag_commit": OTHER}, {"checkout": OTHER},
                          {"tag": "mobile-0.2-preview.3"}, {"tag_commit": ""}):
            with self.subTest(overrides=overrides), self.assertRaises(receipt_tool.Refused):
                self.exercise(body, sums, **overrides)
        with self.assertRaises(receipt_tool.Refused):
            self.exercise(*fixture(source=OTHER))

    def test_approved_unsigned_input_and_signed_digest_must_match(self):
        wrong = "f6" * 32
        for body, sums, overrides in ((*fixture(unsigned=wrong), {}),
                                     (*fixture(signed=wrong), {}),
                                     (*fixture(), {"approved_unsigned": wrong}),
                                     (*fixture(), {"signed_digest": wrong})):
            with self.subTest(overrides=overrides), self.assertRaises(receipt_tool.Refused):
                self.exercise(body, sums, **overrides)

    def test_receipt_and_checksum_inventory_is_exact(self):
        body, sums = fixture()
        for rejected in (sums + sums.splitlines(keepends=True)[0], sums + b"a"*64 + b"  extra\n",
                         sums.replace(b"verification.txt", b"../verification.txt"),
                         sums.replace(hashlib.sha256(body).hexdigest().encode(), b"0"*64),
                         sums.splitlines(keepends=True)[0], b""):
            with self.subTest(rejected=rejected), self.assertRaises(receipt_tool.Refused):
                self.exercise(body, rejected)
        with self.assertRaises(receipt_tool.Refused):
            self.exercise(body + b"altered", sums)

    def test_qualification_metadata_signer_and_fixture_status_are_checked(self):
        bad = ({"signatureVerified": True}, {"fixtureOnly": True}, {"signerSha256": "0"*64},
               {"versionCode": 6}, {"targetSdk": 35}, {"apkSha256": "1"*64}, {"signatureVerified": 0})
        for override in bad:
            with self.subTest(preflight=override), self.assertRaises(receipt_tool.Refused):
                self.exercise(*fixture(preflight=override))
        for override in ({"signatureVerified": False}, {"fixtureOnly": True}, {"signerSha256": "0"*64},
                         {"package": "other.app"}, {"minSdk": 27}, {"signatureVerified": 1}):
            with self.subTest(qualification=override), self.assertRaises(receipt_tool.Refused):
                self.exercise(*fixture(qualification=override))

    def test_duplicate_and_missing_receipt_fields_refused_even_with_new_checksum(self):
        body, _ = fixture()
        for prefix in (b"Source revision: ", b"Verified input SHA-256: ",
                       b"Release preflight: ", b"Signed APK qualification: "):
            row = next(line for line in body.splitlines(keepends=True) if line.startswith(prefix))
            for bad in (body + row, body.replace(row, b"")):
                with self.subTest(prefix=prefix), self.assertRaises(receipt_tool.Refused):
                    self.exercise(bad, checksums(bad))
        duplicate_json = body.replace(b'"fixtureOnly": false', b'"fixtureOnly": false, "fixtureOnly": true')
        with self.assertRaises(receipt_tool.Refused):
            self.exercise(duplicate_json, checksums(duplicate_json))


if __name__ == "__main__":
    unittest.main()
