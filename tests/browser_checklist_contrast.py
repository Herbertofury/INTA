#!/usr/bin/env python3
"""Verify the offline checklist mark in Chromium's forced-colors mode."""
import argparse
import base64
import json
import sys
from pathlib import Path

from playwright.sync_api import Error, expect, sync_playwright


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


def reload_probe(page):
    """Read only fixed synthetic keys and bounded status categories."""
    try:
        return page.evaluate(
            """() => {
              const note = document.querySelector('#progress-note')?.textContent || '';
              const storage = note.startsWith('Progress stays on this browser.')
                ? 'available'
                : /^(Browser storage is unavailable|Progress lasts for this visit)/.test(note)
                  ? 'unavailable' : 'unknown';
              const keys = ['step:anchor:step-closeout-protect',
                'step:anchor:step-closeout-drivers', 'step:anchor:step-closeout-billing'];
              const inputs = [0, 3, 7].map(index =>
                document.querySelectorAll('.mission-check > input')[index]?.checked ?? null);
              const result = { storage, read: 'ok', marks: [null, null, null], inputs };
              let raw;
              try {
                raw = localStorage.getItem('inta:job-checklists:v1');
              } catch (error) {
                result.read = error?.name === 'SecurityError' ? 'security-error' : 'read-error';
                return result;
              }
              if (raw === null) { result.read = 'missing-key'; return result; }
              let saved;
              try { saved = JSON.parse(raw); }
              catch (_) { result.read = 'invalid-json'; return result; }
              if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
                result.read = 'invalid-shape'; return result;
              }
              const job = saved['client-handoff'];
              if (job == null) { result.read = 'missing-job'; return result; }
              if (typeof job !== 'object' || Array.isArray(job)) {
                result.read = 'invalid-shape'; return result;
              }
              result.marks = keys.map(key => typeof job[key] === 'boolean' ? job[key] : null);
              return result;
            }"""
        )
    except Error:
        return {"storage": "unknown", "read": "evaluation-error", "marks": [None] * 3, "inputs": [None] * 3}


def check_marks(page, touch, inspect=mark_is_painted, *, theme=None):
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
        original_url = page.url
        before = reload_probe(page)
        page.reload()
        try:
            expect(count).to_have_text(f"{len(marks)} of 9 checks")
        except AssertionError:
            print(
                "CHECKLIST_RELOAD_DIAGNOSTIC " + json.dumps({
                    "phase": ("initial", "selected", "cleared")[phase],
                    "width": (page.viewport_size or {}).get("width"),
                    "theme": theme if theme in ("light", "dark") else "unknown",
                    "same_url": page.url == original_url,
                    "before": before,
                    "after": reload_probe(page),
                }, sort_keys=True),
                file=sys.stderr,
            )
            raise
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
        check_marks(page, touch, theme=theme)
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
