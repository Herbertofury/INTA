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
            lines[index] = _WIKI_LINK.sub(localize, line)
    return "".join(lines)


def offline_guides(out):
    wiki = out / "wiki"
    slugs = {
        page.stem for page in wiki.glob("*.md")
        if page.is_file() and not page.is_symlink() and not (wiki / page.stem).exists()
    }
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
            page.write_text(content, encoding="utf8", newline="\n")
