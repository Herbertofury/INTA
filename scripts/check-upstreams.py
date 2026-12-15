#!/usr/bin/env python3
"""Produce an honest, on-demand freshness report; never install or auto-promote tools."""
from __future__ import annotations
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data/tools.json"


def github_repo(tool):
    # Use only explicit publisher/repository URLs, never infer an unrelated owner from a docs URL.
    for key in ("sourceUrl", "homepage", "downloadUrl"):
        parsed = urlparse(tool[key])
        parts = parsed.path.strip("/").split("/")
        if parsed.hostname == "github.com" and len(parts) >= 2:
            owner, repo = parts[:2]
            if re.fullmatch(r"[\w.-]+", owner) and re.fullmatch(r"[\w.-]+", repo):
                return owner + "/" + repo.removesuffix(".git")
    return None


def release_fields(response):
    """Return a stable public observation, or None for an explicit draft/prerelease."""
    try:
        release = json.load(response)
    except (ValueError, RecursionError):
        raise ValueError("GitHub did not return readable release metadata.") from None
    if not isinstance(release, dict) or any(type(release.get(key)) is not bool for key in ("draft", "prerelease")):
        raise ValueError("GitHub returned an incomplete or unexpected release record.")
    if release["draft"] or release["prerelease"]:
        return None
    tag, published, url = (release.get(key) for key in ("tag_name", "published_at", "html_url"))
    if (not isinstance(tag, str) or not tag.strip() or not isinstance(published, str)
            or not isinstance(url, str)):
        raise ValueError("GitHub release metadata lacks a version, publication date, or release page.")
    try:
        date = datetime.fromisoformat(published)
        link = urlparse(url)
        valid = (date.utcoffset() is not None and "T" in published and link.scheme == "https"
                 and link.netloc.lower() == "github.com" and not link.query and not link.fragment
                 and re.fullmatch(r"/[^/]+/[^/]+/releases/tag/.+", link.path) is not None)
    except ValueError:
        valid = False
    if not valid:
        raise ValueError("GitHub release metadata has an invalid publication date or release page.")
    return dict(version=tag, publishedAt=published, releaseUrl=url)


def inspect(tool, timeout=15, opener=urlopen):
    result = {"id": tool["id"], "name": tool["name"], "editorialReview": tool["reviewedAt"],
              "downloadUrl": tool["downloadUrl"]}
    repo = github_repo(tool)
    url = f"https://api.github.com/repos/{repo}/releases/latest" if repo else tool["downloadUrl"]
    request = Request(url, headers={"User-Agent": "INTA-Technician-Hub/1.0", "Accept": "application/vnd.github+json" if repo else "text/html,*/*;q=0.5"}, method="GET" if repo else "HEAD")
    try:
        try:
            response = opener(request, timeout=timeout)
        except HTTPError as error:
            if not repo and error.code in {405, 501}:
                response = opener(Request(url, headers={"User-Agent": "INTA-Technician-Hub/1.0"}), timeout=timeout)
            else:
                raise
        with response:
            result["httpStatus"] = response.status
            result["resolvedUrl"] = response.geturl()
            if repo:
                release = release_fields(response)
                if release is None:
                    result.update(status="review-required", detail="The returned release is not a stable public release.")
                else:
                    result.update(status="release-observed", **release,
                                  detail="Upstream metadata only. Review, test and verify the download before adopting.")
            else:
                result.update(status="manual-version-review", detail="Official link responded. A version has not been inferred from reachability.")
    except HTTPError as error:
        if repo and error.code == 404:
            result.update(status="manual-version-review", httpStatus=404, detail="No latest stable GitHub release is visible. Check the official download source manually.")
        else:
            result.update(status="unresolved", httpStatus=error.code, detail=str(error))
    except (URLError, TimeoutError, OSError, ValueError) as error:
        result.update(status="unresolved", detail=str(error))
    return result


def shares_file(left, right):
    if left.resolve() == right.resolve():
        return True
    try:
        return left.samefile(right)
    except FileNotFoundError:
        return False


def write_report(output, report):
    output.parent.mkdir(parents=True, exist_ok=True)
    staged = None
    try:
        # Same directory keeps replacement on one filesystem. Close before
        # replacing so the report is never visible partially written.
        with NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n",
                                dir=output.parent, prefix=".upstreams-", suffix=".tmp",
                                delete=False) as stream:
            staged = Path(stream.name)
            json.dump(report, stream, indent=2, ensure_ascii=False)
            stream.write("\n")
        os.replace(staged, output)
    finally:
        if staged is not None:
            staged.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=CATALOG)
    parser.add_argument("--output", type=Path, default=ROOT / "reports/upstreams.json")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--timeout", type=int, default=15)
    args = parser.parse_args()
    if not 1 <= args.workers <= 16 or not 1 <= args.timeout <= 60:
        parser.error("Use 1-16 workers and a 1-60 second request timeout")
    if any(shares_file(args.output, source) for source in (args.catalog, CATALOG)):
        parser.error("Choose a report output path separate from the tool catalog")
    tools = json.loads(args.catalog.read_text(encoding="utf-8"))
    if isinstance(tools, dict):
        tools = tools["tools"]
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(lambda t: inspect(t, args.timeout), tools))
    unresolved = sum(x["status"] == "unresolved" for x in results)
    report = {"checkedAt": datetime.now(timezone.utc).isoformat(), "expected": len(tools), "reported": len(results),
              "unresolved": unresolved, "installed": False, "results": results}
    write_report(args.output, report)
    print(f"Reported {len(results)}/{len(tools)} tools; {unresolved} unresolved. No software installed or catalog entries changed.")
    print(args.output)
    if unresolved:
        raise SystemExit(2)


if __name__ == "__main__":
    main()
