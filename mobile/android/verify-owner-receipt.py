#!/usr/bin/env python3
"""Check receipt consistency against independently supplied Android release evidence.

Does not fetch a tag, obtain CI approval, verify the APK signature, or sign/install.
The caller must resolve the immutable tag and supply the accepted CI input digest
and already independently pinned signed APK digest, not values copied from receipt.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import runpy
import sys

HERE = Path(__file__).resolve().parent
RECEIPT_LIMIT = 128 * 1024
SUMS_LIMIT = 1024
APK = "INTA-Mobile-Android.apk"
RECEIPT = "verification.txt"

class Refused(ValueError):
    pass


def require(ok, reason):
    if not ok:
        raise Refused(reason)


def hex_pin(value, size, name):
    require(isinstance(value, str) and re.fullmatch(r"[a-fA-F0-9]{%d}" % size, value),
            "Missing or malformed " + name + ".")
    return value.lower()


def one_line(lines, prefix):
    matches = [line[len(prefix):] for line in lines if line.startswith(prefix)]
    require(len(matches) == 1 and matches[0], "Missing or duplicate " + prefix.rstrip(": ") + ".")
    return matches[0]


def unique_json(text):
    def unique(rows):
        value = {}
        for key, item in rows:
            require(key not in value, "Duplicate qualification metadata.")
            value[key] = item
        return value

    def bad_constant(_):
        raise Refused("Invalid qualification metadata.")

    return json.loads(text, object_pairs_hook=unique, parse_constant=bad_constant)


def exact_json(actual, expected):
    return (isinstance(actual, dict) and actual.keys() == expected.keys()
            and all(type(actual[key]) is type(value) and actual[key] == value for key, value in expected.items()))


def validate(receipt, sums, *, tag, checkout, tag_commit, approved_unsigned, signed_digest, metadata, signer):
    checkout = hex_pin(checkout, 40, "approved checkout")
    tag_commit = hex_pin(tag_commit, 40, "resolved tag commit")
    approved_unsigned = hex_pin(approved_unsigned, 64, "accepted native CI unsigned digest")
    signed_digest = hex_pin(signed_digest, 64, "approved signed APK digest")
    signer = hex_pin(signer, 64, "approved signer")
    require(checkout == tag_commit and tag == "mobile-" + metadata["versionName"],
            "Candidate tag does not identify the approved source and version.")
    require(0 < len(receipt) <= RECEIPT_LIMIT and 0 < len(sums) <= SUMS_LIMIT,
            "Missing or oversized signed bundle receipt.")
    receipt_hash = hashlib.sha256(receipt).hexdigest()
    expected_sums = {APK: signed_digest, RECEIPT: receipt_hash}
    observed = {}
    for line in sums.decode("ascii").splitlines():
        match = re.fullmatch(r"([a-fA-F0-9]{64})  (INTA-Mobile-Android[.]apk|verification[.]txt)", line)
        require(match is not None, "Unexpected signed bundle checksum entry.")
        digest, name = match.groups()
        require(name not in observed, "Duplicate signed bundle checksum entry.")
        observed[name] = digest.lower()
    require(observed == expected_sums, "Bundle checksum entries do not match the approved APK and receipt bytes.")
    lines = receipt.decode("utf-8").splitlines()
    require(hex_pin(one_line(lines, "Source revision: "), 40, "receipt source") == checkout,
            "Signed receipt source differs from the approved checkout.")
    require(hex_pin(one_line(lines, "Verified input SHA-256: "), 64, "receipt unsigned digest") == approved_unsigned,
            "Signed receipt input differs from the accepted native CI artifact.")
    for prefix, digest, verified in (("Release preflight: ", approved_unsigned, False),
                                     ("Signed APK qualification: ", signed_digest, True)):
        expected = dict(metadata, apkSha256=digest, signerSha256=signer,
                        signatureVerified=verified, fixtureOnly=False)
        require(exact_json(unique_json(one_line(lines, prefix)), expected),
                "Signed bundle qualification differs from approved metadata or identity.")
    return dict(tag=tag, sourceRevision=checkout, unsignedSha256=approved_unsigned,
                signedSha256=signed_digest, receiptSha256=receipt_hash, receiptConsistencyVerified=True)


def read_bounded(path, limit):
    require(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= limit,
            "Missing or oversized signed bundle evidence.")
    return path.read_bytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path)
    parser.add_argument("checksums", type=Path)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--checkout", required=True, help="Exact accepted native CI checkout commit")
    parser.add_argument("--tag-commit", required=True, help="Independently resolved immutable release tag target")
    parser.add_argument("--approved-unsigned-sha256", required=True, help="Checksum from the accepted native CI run")
    parser.add_argument("--signed-sha256", required=True, help="Independently pinned candidate APK digest")
    args = parser.parse_args()
    try:
        preflight = runpy.run_path(str(HERE / "verify-release.py"))
        receipt = validate(read_bounded(args.receipt, RECEIPT_LIMIT), read_bounded(args.checksums, SUMS_LIMIT),
                           tag=args.tag, checkout=args.checkout, tag_commit=args.tag_commit,
                           approved_unsigned=args.approved_unsigned_sha256, signed_digest=args.signed_sha256,
                           metadata=preflight["manifest"](), signer=preflight["baseline"]()["signerSha256"])
        print(json.dumps(receipt, sort_keys=True))
        return 0
    except (OSError, UnicodeError, ValueError, KeyError, TypeError):
        print("Android owner receipt consistency refused.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
