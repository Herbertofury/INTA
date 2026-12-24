#!/usr/bin/env python3
"""Read-only Android APK release preflight. Does not sign, install or fetch."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree as XML

HERE = Path(__file__).resolve().parent
ANDROID = "{http://schemas.android.com/apk/res/android}"
SHA = re.compile(r"[a-f0-9]{64}")
PREVIEW = re.compile(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)-preview\.([1-9][0-9]*)")
META = ("package", "versionCode", "versionName", "minSdk", "targetSdk")
MAX_APK = 64 * 1024 * 1024


class Refused(ValueError):
    """A stage-safe contract message; never raw inspection output."""


def require(stable, reason):
    if not stable:
        raise Refused(reason)


def baseline():
    result = json.loads((HERE / "upgrade-baseline.json").read_text(encoding="utf-8"))
    require(set(result) == {*META, "tag", "sourceRevision", "apkSha256", "signerSha256"}
            and result["tag"] == "mobile-" + result["versionName"]
            and re.fullmatch("[a-f0-9]{40}", result["sourceRevision"])
            and all(SHA.fullmatch(result[key]) for key in ("apkSha256", "signerSha256")),
            "Invalid checked-in upgrade baseline.")
    return result


def manifest():
    root = XML.parse(HERE / "AndroidManifest.xml").getroot()
    sdk = root.find("uses-sdk")
    require(root.tag == "manifest" and sdk is not None and root.get(ANDROID + "versionCodeMajor") is None,
            "Unexpected checked-in Android manifest.")
    return dict(package=root.get("package"), versionCode=int(root.get(ANDROID + "versionCode")),
                versionName=root.get(ANDROID + "versionName"), minSdk=int(sdk.get(ANDROID + "minSdkVersion")),
                targetSdk=int(sdk.get(ANDROID + "targetSdkVersion")))


def release_increment(candidate, previous):
    require(candidate["package"] == previous["package"]
            and candidate["minSdk"] == previous["minSdk"] and candidate["targetSdk"] == previous["targetSdk"],
            "Candidate package or reviewed SDK range differs from the baseline.")
    require(type(candidate["versionCode"]) is int and previous["versionCode"] < candidate["versionCode"] <= 2100000000,
            "Candidate versionCode must strictly exceed the public upgrade baseline.")
    labels = [PREVIEW.fullmatch(obj["versionName"]) for obj in (candidate, previous)]
    require(all(labels) and tuple(map(int, labels[0].groups())) > tuple(map(int, labels[1].groups())),
            "Candidate preview label must advance the public preview label.")


def single(pattern, text, field):
    matches = re.findall(pattern, text, re.MULTILINE)
    require(len(matches) == 1, "APK inspection did not return exactly one " + field + ".")
    return matches[0]


def parse_badging(text):
    package = single(r"^package: name='([a-zA-Z0-9.]+)' versionCode='([0-9]+)' versionName='([^'\r\n]+)'(?: [^\r\n]*)?$",
                     text, "package identity")
    return dict(package=package[0], versionCode=int(package[1]), versionName=package[2],
                minSdk=int(single(r"^(?:minSdkVersion|sdkVersion):'([0-9]+)'$", text, "minimum SDK")),
                targetSdk=int(single(r"^targetSdkVersion:'([0-9]+)'$", text, "target SDK")))


def verify_manifest_tree(text, metadata):
    require(not re.search(r"\bversionCodeMajor\b", text), "Unreviewed Android versionCodeMajor is not permitted.")
    # AAPT2 prints namespace rows, then each element's attributes before its children.
    # Reach the first child before treating a missing versionCodeMajor as evidence.
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    elements = [i for i, line in enumerate(lines) if line.startswith("E: ")]
    reason = "APK inspection did not return a complete Android manifest root."
    require(len(elements) >= 2, reason)
    root, child = elements[:2]
    require(all(line.startswith("N: ") for line in lines[:root])
            and re.fullmatch(r"E: manifest \(line=[0-9]+\)", lines[root])
            and not any(lines[i].startswith("E: manifest ") for i in elements[1:])
            and re.fullmatch(r"E: \S+ \(line=[0-9]+\)", lines[child]), reason)
    attributes = lines[root + 1:child]
    require(all(re.fullmatch(r"A: [^\s=]+=.+", line) for line in attributes), reason)

    def value(name):
        prefix = "" if name == "package" else r"(?:android|http://schemas\.android\.com/apk/res/android):"
        pattern = "^A: " + prefix + name + r"(?:\(0x[0-9a-fA-F]+\))?=(.+)$"
        return single(pattern, "\n".join(attributes), "manifest " + name).partition(" (Raw: ")[0]

    code = metadata["versionCode"]
    require(value("package") == '"' + metadata["package"] + '"'
            and value("versionName") == '"' + metadata["versionName"] + '"'
            and value("versionCode") in (str(code), f"0x{code:08x}"),
            "Android manifest root differs from the reviewed APK identity.")


def parse_signer(text):
    require(single(r"^Number of signers: ([0-9]+)$", text, "signer count") == "1",
            "Expected exactly one Android signer.")
    lines = text.splitlines()
    for version in ("v2", "v3"):
        require(lines.count(f"Verified using {version} scheme (APK Signature Scheme {version}): true") == 1,
                "The required Android signature schemes did not verify.")
    return single(r"^Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})$", text, "signing certificate hash")


def inspect(command):
    result = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", timeout=35)
    require(result.returncode == 0 and len(result.stdout) <= 512 * 1024, "Official Android APK inspection failed.")
    return result.stdout


def measure(apk):
    require(apk.is_file() and 0 < apk.stat().st_size <= MAX_APK, "APK is missing or outside the reviewed size bound.")
    with apk.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify(mode, tools, apk, digest, signer, disposable):
    published = baseline()
    old = mode == "baseline"
    if old and not disposable:
        require(digest is None and signer is None, "Use the immutable checksum and signer for the public APK.")
        digest, signer = published["apkSha256"], published["signerSha256"]
    require(isinstance(digest, str) and SHA.fullmatch(digest) and isinstance(signer, str) and SHA.fullmatch(signer),
            "An exact APK checksum and signer fingerprint are required.")
    require(disposable or signer == published["signerSha256"], "Signer does not match the public update identity.")
    require(not disposable or signer != published["signerSha256"], "Disposable proof cannot use the public signing identity.")
    require(measure(apk) == digest, "APK bytes differ from the exact approved checksum.")

    expected = {k: published[k] for k in META} if old else manifest()
    if not old:
        release_increment(expected, published)
    aapt = str(tools / ("aapt2.exe" if os.name == "nt" else "aapt2"))
    actual = parse_badging(inspect([aapt, "dump", "badging", str(apk)]))
    require(actual == expected, "APK metadata differs from the exact reviewed package, version or SDK.")
    tree = inspect([aapt, "dump", "xmltree", "--file", "AndroidManifest.xml", str(apk)])
    verify_manifest_tree(tree, actual)
    if mode != "unsigned":
        observed = parse_signer(inspect(["java", "-jar", str(tools / "lib" / "apksigner.jar"), "verify",
                                        "--verbose", "--print-certs", "--min-sdk-version", str(expected["minSdk"]), str(apk)]))
        require(observed == signer, "Verified APK signer differs from the required update identity.")
    require(measure(apk) == digest, "APK bytes changed during metadata verification.")
    return dict(actual, apkSha256=digest, signerSha256=signer, signatureVerified=mode != "unsigned",
                fixtureOnly=disposable)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("baseline", "unsigned", "signed"))
    parser.add_argument("build_tools", type=Path)
    parser.add_argument("apk", type=Path)
    parser.add_argument("--digest")
    parser.add_argument("--signer")
    parser.add_argument("--disposable-proof", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.mode, args.build_tools.resolve(), args.apk.resolve(), args.digest,
                                args.signer, args.disposable_proof), sort_keys=True))
    except Refused as err:
        print(f"Android release preflight refused: {err}", file=sys.stderr)
        return 1
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, KeyError, XML.ParseError):
        print("Android release preflight could not read a verified APK or pin.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
