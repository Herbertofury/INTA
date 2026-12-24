import os
import re
from pathlib import Path


# GitHub Wiki resolves bare page slugs, but an offline Markdown viewer needs
# the real filename. Skip inline code, escaped examples and image destinations.
_WIKI_LINK = re.compile(
    r"(?P<code>`+)[^\n]*?(?P=code)"
    r"|(?<![!\\])\[[^\]\n]*\]\((?P<slug>[A-Za-z0-9_-]+)(?=(?:#[^)\s]*)?\))"
)


def _local_wiki_pages(content, slugs):
    # Most packaged pages have only explicit URLs; avoid parsing all their lines.
    if not re.search(r"\]\([\w-]+[)#]", content):
        return content

    def localize(match):
        return match[0] + ".md" if match["slug"] in slugs else match[0]

    return _prose_links(content, _WIKI_LINK, localize)


def _prose_links(content, pattern, localize):
    lines = content.splitlines(keepends=True)
    fence = None
    for index, line in enumerate(lines):
        marker = re.match(r"^[ >\t]*(`{3,}|~{3,})(.*)$", line)
        if fence:
            if marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = None
        elif marker:
            fence = marker[1]
        elif "](" in line and not line.startswith(("    ", "\t")):
            lines[index] = pattern.sub(localize, line)
    return "".join(lines)


# The source README is copied from native/capabilities to base/examples.
# These reviewed source files aren't in either Desktop distribution.
_CAPABILITY_SOURCES = {
    "../../data/tools.json": "data/tools.json",
    "../workbench/data/additional-tools.json": "native/workbench/data/additional-tools.json",
    "evidence/windows-x64.json": "native/capabilities/evidence/windows-x64.json",
    "../../docs/cli-control-standard.md": "docs/cli-control-standard.md",
    "../../agent/INTA.LocalAgent/PowerPlans.cs": "agent/INTA.LocalAgent/PowerPlans.cs",
    "../../agent/INTA.LocalAgent/StartupInventory.cs": "agent/INTA.LocalAgent/StartupInventory.cs",
    "evidence/forge-local-model.json": "native/capabilities/evidence/forge-local-model.json",
    "tests/contracts.rs": "native/capabilities/tests/contracts.rs",
    "../../data/tool-cli-coverage.json": "data/tool-cli-coverage.json",
    "../../agent/INTA.LocalAgent/Models.cs": "agent/INTA.LocalAgent/Models.cs",
}
_CAPABILITY_LINK = re.compile(
    r"(?P<code>`+)[^\n]*?(?P=code)"
    r"|(?<![!\\])\[(?P<label>[^\]\n]+)\]\((?P<target>[^)\s]+)\)"
)


def _capability_guide(page):
    if page.is_symlink() or not page.is_file():
        return
    recipe = page.with_name("verify-workstation-basics.json")

    def localize(match):
        target = match["target"]
        if target == "examples/" + recipe.name and not recipe.is_symlink() and recipe.is_file():
            return f"[{match['label']} (bundled)]({recipe.name})"
        if target in _CAPABILITY_SOURCES:
            url = "https://github.com/Herbertofury/INTA/blob/main/" + _CAPABILITY_SOURCES[target]
            return f"[{match['label']} (online)]({url})"
        return match[0]

    content = page.read_text(encoding="utf8")
    rendered = _prose_links(content, _CAPABILITY_LINK, localize)
    if rendered != content:
        heading = "# Native capability CLI\n"
        note = (
            "\n> **Desktop package:** Build and test commands assume a source checkout, not this folder. "
            "Links marked online open the INTA repository on GitHub.\n"
        )
        if rendered.startswith(heading) and not rendered.startswith(heading + note):
            rendered = heading + note + rendered[len(heading):]
        page.write_text(rendered, encoding="utf8", newline="\n")


def offline_guides(out):
    _capability_guide(out / "examples/capabilities.md")
    wiki = out / "wiki"
    slugs = {
        page.stem for page in wiki.glob("*.md")
        if page.is_file() and not page.is_symlink() and not (wiki / page.stem).exists()
    }
    # The maintainer reference is a source file, not part of the offline payload.
    # Keep it local if bundled in the future; otherwise make the online link explicit.
    reputation_source = out / "data/reputation-sources.json"

    def source_reference(match):
        if match["target"] == "../data/reputation-sources.json":
            return (f"[{match['label']} (online)]"
                    "(https://github.com/Herbertofury/INTA/blob/main/data/reputation-sources.json)")
        return match[0]

    hub = out / "site/index.html"
    wiki_url = "https://github.com/Herbertofury/INTA/wiki"
    hub_url = "https://herbertofury.github.io/INTA/"
    destinations = re.compile(r"(?<=\]\()(https://[^)\s]+)(?=\))")
    for folder in (wiki, out / "docs/runbooks"):
        for page in folder.glob("*.md"):

            def local_link(match):
                url = match.group(0)
                if url == hub_url or url.startswith(hub_url + "#"):
                    target = hub
                    fragment = url[len(hub_url) :]
                elif url == wiki_url or url.startswith(wiki_url + "/"):
                    slug, separator, anchor = (
                        url[len(wiki_url) :].strip("/").partition("#")
                    )
                    if not re.fullmatch(r"[A-Za-z0-9_-]*", slug):
                        return url
                    target = wiki / ((slug or "Home") + ".md")
                    if not target.is_file():
                        return url
                    fragment = separator + anchor
                elif url.startswith(
                    (
                        "https://github.com/Herbertofury/INTA/raw/main/docs/",
                        "https://github.com/Herbertofury/INTA/blob/main/docs/",
                    )
                ):
                    rel, separator, anchor = url.split("/main/", 1)[1].partition("#")
                    target = (out / rel).resolve()
                    if not target.is_relative_to(out.resolve()) or not target.is_file():
                        return url
                    fragment = separator + anchor
                else:
                    return url
                return Path(os.path.relpath(target, page.parent)).as_posix() + fragment

            content = destinations.sub(local_link, page.read_text(encoding="utf8"))
            if folder == wiki:
                content = _local_wiki_pages(content, slugs)
                if not reputation_source.is_file():
                    content = _prose_links(content, _CAPABILITY_LINK, source_reference)
            page.write_text(content, encoding="utf8", newline="\n")
