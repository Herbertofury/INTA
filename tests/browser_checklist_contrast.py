#!/usr/bin/env python3
"""Verify the offline checklist mark in Chromium's forced-colors mode."""
import argparse
import base64
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def mark_is_painted(tick):
    png = base64.b64encode(tick.screenshot(animations="disabled", scale="css")).decode()
    return tick.page.evaluate(
        """async png => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + png;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width; canvas.height = image.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0);
          const x = Math.floor(image.width / 2), y = Math.floor(image.height / 2);
          const ground = ctx.getImageData(x - 7, y - 7, 1, 1).data;
          const ink = ctx.getImageData(x - 2, y - 2, 5, 5).data;
          let strong = 0;
          for (let i = 0; i < ink.length; i += 4) {
            if (Math.max(...[0, 1, 2].map(c => Math.abs(ink[i + c] - ground[c]))) >= 96) strong++;
          }
          return strong >= 2;
        }""",
        png,
    )


def check_marks(page, touch, inspect=mark_is_painted):
    boxes = page.locator(".mission-check > input")
    labels = page.locator(".mission-check")
    ticks = labels.locator(".mission-tick")
    count = page.locator("#progress-count")
    expect(boxes).to_have_count(9)
    selected = {0, 3, 7}
    for phase, marks in enumerate((set(), selected, set())):
        if phase:
            for i in sorted(selected):
                box = boxes.nth(i)
                if touch:
                    labels.nth(i).tap()
                else:
                    box.focus()
                    page.keyboard.press("Space")
                    expect(box).to_be_focused()
                assert box.is_checked() == bool(marks), i
        expect(count).to_have_text(f"{len(marks)} of 9 checks")
        # Reload the real saved checklist before sampling. Mobile tap paint
        # can briefly cover a control independent of its SVG mark.
        page.reload()
        expect(count).to_have_text(f"{len(marks)} of 9 checks")
        for i in range(9):
            assert boxes.nth(i).is_checked() == (i in marks), i
            assert inspect(ticks.nth(i)) == (i in marks), (
                page.viewport_size,
                i,
                i in marks,
                "checklist glyph and native state disagree",
            )


def check(browser, uri, width, touch, theme):
    ctx = browser.new_context(
        viewport={"width": width, "height": 844}, has_touch=touch, is_mobile=touch,
        offline=True, service_workers="block", forced_colors="active",
        color_scheme=theme, reduced_motion="reduce", accept_downloads=False,
    )
    try:
        ctx.add_init_script(f"localStorage.setItem('inta:theme:v1', '\"{theme}\"')")
        page = ctx.new_page()
        errors, external = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: external.append(request.url)
                if request.url.startswith(("https://", "http://")) else None)
        page.goto(uri)
        expect(page.locator("html")).to_have_attribute("data-theme", theme)
        assert page.evaluate("matchMedia('(forced-colors: active)').matches")
        check_marks(page, touch)
        assert not external and not errors, (external, errors)
    finally:
        ctx.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser", help="Chromium executable; defaults to Playwright's browser")
    args = parser.parse_args()
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=args.browser)
        try:
            for width, touch in ((390, True), (1280, False)):
                for theme in ("light", "dark"):
                    check(browser, args.html.resolve().as_uri() + "#checklist", width, touch, theme)
        finally:
            browser.close()
    print("PASS forced-colors checklist: visible marks follow keyboard and touch state after reload.")


if __name__ == "__main__":
    main()
