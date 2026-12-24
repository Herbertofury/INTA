"""An ISO download card must name only its exact pinned Recovery asset."""
import json
from pathlib import Path
import runpy
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data/product-releases.json"
GUIDE = ROOT / "docs/rescue.md"
TAG = "rescue-recovery-20261128.2"
ISO = "inta-rescue-recovery-amd64.iso"
LINK = f"https://github.com/Herbertofury/INTA/releases/download/{TAG}/{ISO}"


class RecoveryDownloadCardBoundaries(unittest.TestCase):
    def test_exact_card_only_before_local_byte_check(self):
        main = runpy.run_path(str(ROOT / "scripts/verify-product-download.py"))["main"]
        catalog = CATALOG.read_text(encoding="utf-8")
        guide = GUIDE.read_text(encoding="utf-8")
        _, body = guide.split("<!-- INTA:PRODUCT-RELEASES:START -->")
        card, _ = body.split("<!-- INTA:PRODUCT-RELEASES:END -->")
        self.assertEqual(card.count(LINK), 1)
        other = LINK.replace(TAG, "rescue-recovery-fixture")

        def also(url):
            return guide.replace(card, card.replace(LINK, f"{LINK}) [Other]({url}"))

        for label, text, allowed in (
            ("canonical", guide, True),
            ("duplicate", also(LINK), False),
            ("competing", also(other), False),
            ("competing query", also(other + "?download=1"), False),
            ("competing fragment", also(other + "#download"), False),
            ("canonical query duplicate", also(LINK + "?download=1"), False),
            ("query only", guide.replace(LINK, LINK + "?download=1"), False),
            ("backup", also(LINK + ".bak"), True),
            ("different filename", also(LINK.replace(ISO, "other-" + ISO)), True),
            ("outside card", f"[Other]({other})\n{guide}\n[Other]({other})", True),
            ("missing card start", guide.replace("<!-- INTA:PRODUCT-RELEASES:START -->", ""), False),
        ):
            with self.subTest(label=label):
                records = {CATALOG: catalog, GUIDE: text}
                check = mock.Mock(return_value="unreadable-file")
                with (
                    mock.patch.object(Path, "read_text", lambda path, **_: records[path]),
                    mock.patch.dict(main.__globals__, check=check),
                    mock.patch("builtins.print") as output,
                ):
                    self.assertEqual(main(["--recovery", TAG, ISO]), 2)
                    output.assert_called_once()
                    expected = "unreadable-file" if allowed else "release-pins-inconsistent"
                    self.assertEqual(json.loads(output.call_args.args[0]),
                                     {"status": "refused", "reason": expected})
                    if allowed:
                        check.assert_called_once()
                        path, pin = check.call_args.args
                        self.assertEqual((path.name, pin["tag"], pin["url"]),
                                         (ISO, TAG, LINK))
                    else:
                        check.assert_not_called()
