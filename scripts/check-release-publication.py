#!/usr/bin/env python3
"""Check publication freshness, tag identity, and complete release readback."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import urllib.request

RELEASE_ASSET_NAMES = tuple(
    "INTA-online-toolbox-2026-11-26" + suffix
    for suffix in ("-source.zip", "-offline.html", "-manifest.json", "-SHA256SUMS.txt")
)


def require(value, message):
    if not value:
        raise RuntimeError(message)

def release_inventory(release, *, complete):
    rows = release["assets"]
    assets = {row["name"]: row for row in rows}
    require(len(assets) == len(rows) and assets.keys() <= set(RELEASE_ASSET_NAMES),
            "Unexpected or duplicate release asset")
    if complete:
        require(assets.keys() == set(RELEASE_ASSET_NAMES), "Complete release asset inventory is missing files")
    return assets


def publication_identity(release, assets):
    release_id = release.get("id")
    require(type(release_id) is int and release_id > 0,
            "Published release metadata lacks an exact release identity")
    identities = {}
    for name, asset in assets.items():
        asset_id = asset.get("id")
        require(type(asset_id) is int and asset_id > 0,
                "Published asset metadata lacks an exact asset identity: " + name)
        identities[name] = (asset_id, asset.get("size"), asset.get("updated_at"),
                            asset.get("digest"), asset.get("browser_download_url"))
    require(len({row[0] for row in identities.values()}) == len(identities),
            "Published assets have duplicate identity")
    return release_id, identities


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("freshness", "prepare", "before", "after"))
    args = parser.parse_args()
    repository = os.environ["GITHUB_REPOSITORY"]
    source = os.environ["SOURCE_COMMIT"]
    tag = os.environ["RELEASE_TAG"]
    require(re.fullmatch(r"[0-9a-f]{40}", source), "A complete source commit is required")
    def api(path, missing=False, *, require_draft_state=False):
        result = subprocess.run(["gh", "api", "repos/" + repository + "/" + path],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if result.returncode:
            if missing and "(HTTP 404)" in result.stderr:
                return None
            raise RuntimeError("GitHub API read failed for " + path)
        metadata = json.loads(result.stdout)
        if require_draft_state:
            require(isinstance(metadata, dict) and type(metadata.get("draft")) is bool,
                    "Release metadata lacks an explicit boolean draft state")
        return metadata
    def output(key, value):
        with open(os.environ["GITHUB_OUTPUT"], "a") as stream:
            stream.write(key + "=" + str(value).lower() + "\n")
    current = api("git/ref/heads/main")["object"]["sha"]
    if args.phase == "freshness":
        output("current", current == source)
        print(json.dumps({"sourceCommit": source, "currentMain": current, "current": current == source}))
        return
    if args.phase in ("prepare", "before"):
        require(current == source, "A newer main revision exists; this publication was stopped")
    release = api("releases/tags/" + tag, missing=True, require_draft_state=True)
    def tagged_source():
        reference = api("git/ref/tags/" + tag, missing=True)
        target = reference["object"] if reference else None
        for _ in range(8):
            if not target or target["type"] == "commit":
                break
            require(target["type"] == "tag", "Release tag points to an unsupported Git object")
            target = api("git/tags/" + target["sha"])["object"]
        require(not target or target["type"] == "commit", "Annotated tag chain is too deep")
        return target["sha"] if target else None

    tagged_commit = tagged_source()
    if args.phase == "prepare" and release and not release["draft"]:
        require(tagged_commit is not None, "Published release has no Git tag")
        output("pending", False)
        print(json.dumps({"pending": False, "releaseUrl": release["html_url"],
                          "sourceCommit": source, "publishedCommit": tagged_commit,
                          "releaseAssetReadback": "skipped",
                          "reason": "Dated release is already published"}))
        return
    if args.phase in ("prepare", "before"):
        require(tagged_commit in (None, source), "Existing tag points to a different source commit")
        if release:
            require(release["draft"], "Release became public before this publication step")
            require(release["target_commitish"] == source, "Existing draft belongs to a different source commit")
            if args.phase == "before":
                release_inventory(release, complete=False)
        if args.phase == "prepare":
            output("pending", True)
        print(json.dumps({"pending": True, "sourceCommit": source, "tag": tag, "existingTag": tagged_commit}))
        return
    require(release and not release["draft"] and tagged_commit == source,
            "Published release/tag identity does not match the verified source")
    assets = release_inventory(release, complete=True)
    urls = {name: f"https://github.com/{repository}/releases/download/{tag}/{name}"
            for name in RELEASE_ASSET_NAMES}
    for name, url in urls.items():
        require(assets[name].get("browser_download_url") == url,
                "Release download URL does not match the exact tagged asset: " + name)
    initial_identity = publication_identity(release, assets)
    report = {"status": "success", "sourceCommit": source, "tag": tag, "releaseUrl": release["html_url"], "assets": []}
    for name in RELEASE_ASSET_NAMES:
        local = Path("dist/release") / name
        # Hash the local asset in bounded reads, including its exact measured size.
        # Large source archives should not be buffered in Python memory.
        local_digest, expected_size = hashlib.sha256(), 0
        with local.open("rb") as stream:
            while chunk := stream.read(1024 * 1024):
                local_digest.update(chunk)
                expected_size += len(chunk)
        expected = local_digest.hexdigest()
        # GitHub's asset size is an integer byte count; its SHA-256 digest
        # may be unavailable. Neither may contradict the independently
        # hashed local bytes when the server provides a value.
        metadata_size = assets[name].get("size")
        require(type(metadata_size) is int and metadata_size >= 0
                and metadata_size == expected_size,
                "Release asset size metadata differs: " + name)
        metadata_digest = assets[name].get("digest")
        require(metadata_digest is None or (
                isinstance(metadata_digest, str)
                and re.fullmatch(r"sha256:[0-9a-fA-F]{64}", metadata_digest)
                and metadata_digest[7:].lower() == expected),
                "Release asset digest metadata differs: " + name)
        url = urls[name]
        digest, size = hashlib.sha256(), 0
        with urllib.request.urlopen(url, timeout=60) as response:
            while chunk := response.read(min(1024 * 1024, expected_size - size + 1)):
                size += len(chunk)
                require(size <= expected_size, "Downloaded release bytes differ: " + name)
                digest.update(chunk)
        require(digest.hexdigest() == expected and size == expected_size
                and local.stat().st_size == expected_size,
                "Downloaded release bytes differ: " + name)
        report["assets"].append({"name": name, "bytes": size, "sha256": expected, "url": url})
    # Each download is a separate request. Verify the same public release,
    # asset identities, and tag again before recording a successful readback.
    final_release = api("releases/tags/" + tag, missing=True, require_draft_state=True)
    final_commit = tagged_source()
    require(final_release and not final_release["draft"] and final_commit == source,
            "Published release/tag identity changed during asset readback")
    final_assets = release_inventory(final_release, complete=True)
    require(publication_identity(final_release, final_assets) == initial_identity,
            "Published release asset identity changed during asset readback")
    Path("reports").mkdir(exist_ok=True)
    Path("reports/release-publish.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))

if __name__ == "__main__":
    main()
