#!/usr/bin/env python3
"""Produce an honest, on-demand freshness report; never install or auto-promote tools."""
from __future__ import annotations
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]


def catalog_tools(value):
    tools = value.get("tools") if isinstance(value, dict) else value
    if not isinstance(tools, list) or not tools:
        raise ValueError("--catalog must contain a nonempty list of tools")
    seen = set()
    for position, tool in enumerate(tools, 1):
        if not isinstance(tool, dict):
            raise ValueError(f"--catalog tool {position} must be an object")
        for field in ("id", "name", "reviewedAt", "downloadUrl"):
            field_value = tool.get(field)
            if not isinstance(field_value, str) or not field_value.strip():
                raise ValueError(f"--catalog tool {position} requires a nonempty {field} string")
        identity = tool["id"]
        if identity in seen:
            raise ValueError(f"--catalog tool {position} has a duplicate id")
        seen.add(identity)
    return tools


def checked_https_url(raw):
    message = "Official source URL must be absolute HTTPS without credentials or unescaped whitespace."
    if not isinstance(raw, str) or any(c.isspace() or ord(c) < 32 or ord(c) == 127 for c in raw):
        raise ValueError(message)
    try:
        parsed = urlparse(raw)
        _ = parsed.port  # Reject malformed/out-of-range explicit ports.
        if (parsed.scheme != "https" or not parsed.hostname
                or parsed.username is not None or parsed.password is not None):
            raise ValueError(message)
    except ValueError:
        raise ValueError(message) from None
    return parsed


class HTTPSOnlyRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        checked_https_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def open_https(request, timeout):
    return build_opener(HTTPSOnlyRedirect()).open(request, timeout=timeout)


def github_repo(tool):
    # Use only explicit publisher/repository URLs, never infer an unrelated owner from a docs URL.
    for key in ("sourceUrl", "homepage", "downloadUrl"):
        raw = tool.get(key)
        if not isinstance(raw, str):
            continue
        try:
            parsed = urlparse(raw)
        except ValueError:
            continue
        parts = parsed.path.strip("/").split("/")
        if parsed.scheme == "https" and parsed.netloc.lower() == "github.com" and len(parts) >= 2:
            owner, repo = parts[:2]
            repo = repo.removesuffix(".git")
            if (re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]*", owner)
                    and re.fullmatch(r"[A-Za-z0-9_.-]+", repo)
                    and owner.lower() not in {"orgs", "users", "topics", "marketplace", "features",
                                              "search", "sponsors", "settings", "collections", "explore"}
                    and repo not in {".", ".."}):
                return owner + "/" + repo
    return None


def stable_release_url(release, repo):
    raw = release.get("html_url")
    if not isinstance(raw, str):
        return False
    try:
        parsed = urlparse(raw)
    except ValueError:
        return False
    owner, repository = repo.split("/")
    prefix = f"/{owner}/{repository}/releases/tag/"
    return (parsed.scheme == "https" and parsed.netloc.lower() == "github.com"
            and not parsed.query and not parsed.fragment and not parsed.params
            and parsed.path[:len(prefix)].lower() == prefix.lower()
            and unquote(parsed.path[len(prefix):]) == release["tag_name"])


def inspect(tool, timeout=15, opener=open_https):
    result = {"id": tool["id"], "name": tool["name"], "editorialReview": tool["reviewedAt"],
              "downloadUrl": tool["downloadUrl"]}
    repo = github_repo(tool)
    url = f"https://api.github.com/repos/{repo}/releases/latest" if repo else tool["downloadUrl"]
    try:
        checked_https_url(tool["downloadUrl"])
        request = Request(url, headers={"User-Agent": "INTA-Technician-Hub/1.0", "Accept": "application/vnd.github+json" if repo else "text/html,*/*;q=0.5"}, method="GET" if repo else "HEAD")
        try:
            response = opener(request, timeout=timeout)
        except HTTPError as error:
            if not repo and error.code in {405, 501}:
                response = opener(Request(url, headers={"User-Agent": "INTA-Technician-Hub/1.0"}), timeout=timeout)
            else:
                raise
        with response:
            result["httpStatus"] = response.status
            resolved_url = response.geturl()
            resolved = checked_https_url(resolved_url)
            result["resolvedUrl"] = resolved_url
            if repo:
                if response.status != 200 or resolved.scheme != "https" or resolved.netloc.lower() != "api.github.com":
                    raise ValueError("GitHub latest-release response is not a complete API response.")
                release = json.load(response)
                if not isinstance(release, dict):
                    raise ValueError("GitHub latest-release response is not an object.")
                if type(release.get("draft")) is not bool or type(release.get("prerelease")) is not bool:
                    raise ValueError("GitHub latest-release response lacks explicit release state.")
                if release["draft"] or release["prerelease"]:
                    result.update(status="review-required", detail="The returned release is not a stable public release.")
                elif not isinstance(release.get("tag_name"), str) or not release["tag_name"].strip():
                    raise ValueError("GitHub latest-release response has no version tag.")
                elif not stable_release_url(release, repo):
                    raise ValueError("GitHub latest-release URL does not match the requested repository and tag.")
                else:
                    result.update(status="release-observed", version=release.get("tag_name"),
                                  publishedAt=release.get("published_at"), releaseUrl=release.get("html_url"),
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=ROOT / "data/tools.json")
    parser.add_argument("--output", type=Path, default=ROOT / "reports/upstreams.json")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--timeout", type=int, default=15)
    args = parser.parse_args()
    if not 1 <= args.workers <= 16 or not 1 <= args.timeout <= 60:
        parser.error("Use 1-16 workers and a 1-60 second request timeout")
    try:
        value = json.loads(args.catalog.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        parser.error("--catalog must be a readable JSON file")
    try:
        tools = catalog_tools(value)
    except ValueError as error:
        parser.error(str(error))
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(lambda t: inspect(t, args.timeout), tools))
    unresolved = sum(x["status"] == "unresolved" for x in results)
    report = {"checkedAt": datetime.now(timezone.utc).isoformat(), "expected": len(tools), "reported": len(results),
              "unresolved": unresolved, "installed": False, "results": results}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Reported {len(results)}/{len(tools)} tools; {unresolved} unresolved. No software installed or catalog entries changed.")
    print(args.output)
    if unresolved:
        raise SystemExit(2)


if __name__ == "__main__":
    main()
