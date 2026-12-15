#!/usr/bin/env python3
"""Check every generated Wiki page for links, navigation, and diagram coverage."""
from __future__ import annotations

import argparse
from html.parser import HTMLParser
import importlib.util
import json
from pathlib import Path
import re
import string
import unicodedata
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parents[1]
WIKI = "https://github.com/Herbertofury/INTA/wiki"


def load_module(filename):
    spec = importlib.util.spec_from_file_location(filename.replace("-", "_"), ROOT / "scripts" / filename)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


links = load_module("wiki_links.py")


def without_code(text, *, keep_inline=False):
    lines, marker, length = [], None, 0
    for line in text.splitlines(keepends=True):
        fence = re.match(r"^[ >\t]*(`{3,}|~{3,})(.*)$", line.rstrip("\r\n"))
        if marker:
            if fence and fence[1][0] == marker and len(fence[1]) >= length and not fence[2].strip():
                marker = None
            lines.append("\n")
        elif fence:
            marker, length = fence[1][0], len(fence[1])
            lines.append("\n")
        elif line.startswith(("    ", "\t")):
            lines.append("\n")
        else:
            lines.append(line)
    prose = "".join(lines)
    return prose if keep_inline else re.sub(r"(`+).*?\1", "", prose, flags=re.S)


_LINK_SPACE = re.compile(r"[ \t\r\n]*")
_ANGLE_DESTINATION = re.compile(r"<((?:\\[<>\\]|[^<>\r\n])*)>")
_LINK_TITLE = re.compile(r"""(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\))""")
_ESCAPED_PUNCTUATION = re.compile(r"\\([" + re.escape(string.punctuation) + "])")


def inline_destination(text, opening):
    """Read the URL and optional title separately, returning the end of the link."""
    start = _LINK_SPACE.match(text, opening + 1).end()
    if text.startswith("<", start):
        angle = _ANGLE_DESTINATION.match(text, start)
        if not angle:
            return None
        url, end = angle[1], angle.end()
    else:
        end = start
        while end < len(text):
            char = text[end]
            if char.isspace() or ord(char) < 32 or char == ")":
                break
            if char == "\\" and end + 1 < len(text) and text[end + 1] in string.punctuation:
                end += 2
            elif char == "(":
                nested = links._balanced(text, end, "(", ")")
                if nested is None or any(c.isspace() or ord(c) < 32 for c in text[end:nested]):
                    return None
                end = nested
            else:
                end += 1
        url = text[start:end]
    tail = _LINK_SPACE.match(text, end).end()
    if tail > end and not text.startswith(")", tail):
        title = _LINK_TITLE.match(text, tail)
        if not title or re.search(r"\n[ \t\r]*\n", text[end:title.end()]):
            return None
        tail = _LINK_SPACE.match(text, title.end()).end()
    if not text.startswith(")", tail):
        return None
    return _ESCAPED_PUNCTUATION.sub(r"\1", url), tail + 1


def destinations(text):
    """Extract inline destinations without misreading balanced URL parentheses."""
    result, index = [], 0
    while index < len(text):
        if text[index] == "[":
            end = links._balanced(text, index, "[", "]")
            if end and end < len(text) and text[end] == "(":
                destination = inline_destination(text, end)
                if destination is not None:
                    url, index = destination
                    result.append(url)
                    continue
        index += 1
    result.extend(re.findall(r"^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)", text, flags=re.M))
    return result


class AnchorDestinations(HTMLParser):
    """Read clickable HTML links, including linked tool icons, not image srcs."""

    def __init__(self):
        super().__init__()
        self.urls = []
        self.names = set()

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            href = next((value for key, value in attrs if key == "href"), None)
            if href is not None:
                self.urls.append(href.strip())
            self.names.update(value for key, value in attrs if key in ("id", "name") and value)


def html_anchors(text):
    parser = AnchorDestinations()
    parser.feed(text)
    parser.close()
    return parser


def visible_prose(text):
    return re.sub(r"<!--.*?(?:-->|\Z)", "", text, flags=re.S)


def anchors(text):
    # Explicit HTML anchors must be rendered, not literal markup in code.
    result = html_anchors(visible_prose(without_code(text))).names
    seen = {}
    # Heading slugs include visible inline command text.
    headings = visible_prose(without_code(text, keep_inline=True))
    for title in re.findall(r"^#{1,6}\s+(.+)$", headings, flags=re.M):
        title = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", title).lower()
        title = re.sub(r"<[^>]+>", "", title)
        slug = "".join(c for c in title if unicodedata.category(c)[0] in "LNM" or c in "_ -")
        slug = slug.replace(" ", "-")
        count = seen.get(slug, 0)
        seen[slug] = count + 1
        result.add(slug if not count else f"{slug}-{count}")
    return result


def inspect(pages, registry, jobs):
    errors, count_links, count_html_links, count_diagrams = [], 0, 0, 0
    wiki = urlparse(WIKI)
    _, wiki_owner, wiki_repo, wiki_segment = wiki.path.split("/")
    page_names = {Path(path).stem: text for path, text in pages.items()}
    page_anchors = {name: anchors(text) for name, text in page_names.items()}
    for name, text in page_names.items():
        if links.link_markdown(text, registry) != text:
            errors.append(f"{name}: unlinked registered names: {', '.join(links.plain_mentions(text, registry)[:12])}")
        stripped = visible_prose(without_code(text))
        markdown_urls = destinations(stripped)
        html_urls = html_anchors(stripped).urls
        count_links += len(markdown_urls)
        count_html_links += len(html_urls)
        for url in markdown_urls + html_urls:
            try:
                parsed = urlparse(url)
            except ValueError:
                errors.append(f"{name}: malformed destination {url}")
                continue
            if (parsed.scheme and parsed.scheme != "https") or (parsed.netloc and not parsed.scheme):
                errors.append(f"{name}: non-HTTPS destination {url}")
                continue
            if any(x in parsed.query.lower() for x in ("utm_", "fbclid=", "gclid=")):
                errors.append(f"{name}: tracking destination {url}")
            target = None
            # GitHub owner and repository names are case-insensitive. The
            # Wiki route is a whole path segment, never a string prefix.
            route = parsed.path.split("/", 4)
            own_origin = (
                (parsed.scheme == wiki.scheme and parsed.netloc.lower() == wiki.netloc)
                or (not parsed.scheme and not parsed.netloc)
            )
            if own_origin and len(route) >= 4 and not route[0] and (
                route[1].casefold() == wiki_owner.casefold()
                and route[2].casefold() == wiki_repo.casefold()
                and route[3] == wiki_segment
            ):
                target = unquote(route[4]) if len(route) == 5 and route[4] else "Home"
            elif not parsed.scheme and not parsed.netloc:
                if parsed.path and "/" not in parsed.path:
                    target = unquote(parsed.path).removesuffix(".md")
                elif not parsed.path and parsed.fragment:
                    target = name
            if target is not None:
                if target not in page_names:
                    errors.append(f"{name}: missing Wiki page {target}")
                elif parsed.fragment and unquote(parsed.fragment) not in page_anchors[target]:
                    errors.append(f"{name}: missing anchor {target}#{parsed.fragment}")
        diagrams = re.findall(r"^```mermaid\s*\n(.*?)^```\s*$", text, flags=re.M | re.S)
        count_diagrams += len(diagrams)
        for diagram in diagrams:
            if re.search(r"^\s*click\s|%%\{|<\/?(?:br|a)\b", diagram, flags=re.M | re.I):
                errors.append(f"{name}: unsupported interactive/configuration/HTML diagram syntax")
        for diagram in re.finditer(r"^```mermaid\s*\n.*?^```\s*$", text, flags=re.M | re.S):
            following = text[diagram.end():].lstrip().split("\n##", 1)[0]
            if not destinations(following[:1600]):
                errors.append(f"{name}: decision diagram needs an immediately following linked legend")
    for job in jobs:
        title = "Job-" + job["id"]
        text = page_names.get(title, "")
        if "```mermaid" not in text:
            errors.append(f"{title}: no decision diagram")
        if not re.search(r"\{[^\n]+\}", text):
            errors.append(f"{title}: decision diagram has no branch")
        if not re.search(r"^- \[ \]", text, flags=re.M):
            errors.append(f"{title}: no actionable checklist")
    return {"wikiFiles": len(pages), "wikiPages": len([x for x in page_names if not x.startswith("_")]),
            "registeredNames": len(registry), "inlineLinks": count_links,
            "htmlLinks": count_html_links, "mermaidDiagrams": count_diagrams, "playbooks": len(jobs), "errors": errors}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    build = load_module("build-hub.py")
    tools, jobs = build.records(ROOT / "data/tools.json", "tools"), build.records(ROOT / "data/jobs.json", "jobs")
    registry = links.build_registry(tools, jobs)
    pages = {str(path.relative_to(ROOT)): path.read_text(encoding="utf-8") for path in sorted((ROOT / "wiki").glob("*.md"))}
    result = inspect(pages, registry, jobs)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))
    raise SystemExit(bool(result["errors"]))


if __name__ == "__main__":
    main()
