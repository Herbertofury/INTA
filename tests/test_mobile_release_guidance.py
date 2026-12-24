"""Keep the Android preview download and source status distinct in the guide."""

from pathlib import Path
import re
import unittest


GUIDE = Path(__file__).resolve().parents[1] / "mobile/android/README.md"
PREVIEW = r"([0-9]+(?:\.[0-9]+)+)-preview\.([0-9]+)"
UPDATE_RELEASE_LINK = (
    r"(?<!!)\[[^]\n]*\]\(\s*<?https://github\.com/Herbertofury/INTA/releases/"
    r"(?:tag|download)/mobile-" + PREVIEW
    + r"(?:[/?#][^\s<>()]*)?>?(?:[ \t]+(?:\"[^\"\n]*\"|'[^'\n]*'))?[ \t]*\)"
)


def disclosure_error(guide):
    intro, heading, update = guide.partition("\n## Update without removing the existing app\n")
    public = re.findall(
        r"\]\(https://github\.com/Herbertofury/INTA/releases/tag/mobile-" + PREVIEW + r"\)",
        intro,
    )
    if len(public) != 1:
        return "Name exactly one published Android preview in the install link."
    if not heading:
        return "Keep the Android update section and its source preview status."
    update_section = update.split("\n## ", 1)[0]
    update = " ".join(update_section.replace("`", "").split())
    source = re.search(
        r"\bsource preview is " + PREVIEW
        + r"(?:, version code [0-9]+)?, ([^.]+)\.",
        update,
        flags=re.IGNORECASE,
    )
    if not source:
        return "State the source preview and its publication status in the update section."
    if source.group(1, 2) != public[0]:
        if source.group(3).lower() not in {"not a published download", "not published"}:
            return "Distinguish the unpublished source preview from the install download."
        if source.group(1, 2) in re.findall(
            UPDATE_RELEASE_LINK, update_section, flags=re.IGNORECASE
        ):
            return "Do not link to a release or download for the unpublished source preview."
    elif source.group(3).lower() not in {"available in the published release", "published"}:
        return "Do not describe the linked public preview as unpublished."
    return None


class MobileReleaseGuidanceTest(unittest.TestCase):
    def test_install_guide_discloses_source_preview_status(self):
        self.assertIsNone(disclosure_error(GUIDE.read_text(encoding="utf-8")))

    def test_later_previews_and_promotion_can_be_documented(self):
        # The guide can advance both versions, or explicitly say source is now public.
        intro = "[Download](https://github.com/Herbertofury/INTA/releases/tag/mobile-0.3-preview.12)"
        heading = "\n## Update without removing the existing app\n"
        for source, status in (("0.3-preview.13", "not published"),
                               ("0.3-preview.12", "published")):
            with self.subTest(source=source, status=status):
                self.assertIsNone(disclosure_error(
                    f"{intro}{heading}The source preview is `{source}`, {status}. "
                    "See [the published preview](https://github.com/Herbertofury/INTA/"
                    "releases/tag/mobile-0.3-preview.12) and the example URL "
                    f"https://github.com/Herbertofury/INTA/releases/tag/mobile-{source}."
                ))

    def test_published_install_link_does_not_replace_source_disclosure(self):
        intro = "[Download](https://github.com/Herbertofury/INTA/releases/tag/mobile-0.3-preview.12)"
        heading = "\n## Update without removing the existing app\n"
        disclosure = "The source preview is `0.3-preview.13`, not published."
        for tail in ("", disclosure.replace(", not published", ""),
                     disclosure.replace("not published", "published"),
                     "\n## Other instructions\n" + disclosure):
            with self.subTest(tail=tail):
                self.assertIsNotNone(disclosure_error(intro + heading + tail))

    def test_unpublished_source_must_not_have_a_direct_release_link(self):
        guide = (
            "[Download](https://github.com/Herbertofury/INTA/releases/tag/mobile-0.3-preview.12)"
            "\n## Update without removing the existing app\n"
            "The source preview is `0.3-preview.13`, not published. "
        )
        release = "https://github.com/Herbertofury/INTA/releases/"
        for target in ("tag/mobile-0.3-preview.13", "download/mobile-0.3-preview.13/sample.apk"):
            with self.subTest(target=target):
                self.assertIsNotNone(disclosure_error(f'{guide}See [this](<{release}{target}> "Preview").'))

        self.assertIsNone(disclosure_error(
            f"{guide}See [a different preview]({release}tag/mobile-0.3-preview.130)."
        ))
