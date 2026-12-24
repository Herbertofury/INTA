#!/usr/bin/env python3
"""Verify the offline checklist mark in Chromium's forced-colors mode."""
import argparse
import base64
import json
import sys
import tempfile
import threading
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urlsplit

from playwright.sync_api import Error, expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def local_server(root):
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(root)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()


def context_options(uri, width, touch, theme):
    return dict(viewport={"width": width, "height": 844}, has_touch=touch, is_mobile=touch,
                offline=urlsplit(uri).scheme == "file", service_workers="block",
                forced_colors="active", color_scheme=theme, reduced_motion="reduce", accept_downloads=False)


def restrict_context(ctx, uri, external):
    target = urlsplit(uri)
    if target.scheme != "file":
        assert target.scheme == "http" and target.hostname == "127.0.0.1"
        def local_only(route):
            addressed = urlsplit(route.request.url)
            if (addressed.scheme, addressed.netloc) == (target.scheme, target.netloc) and route.request.method == "GET":
                return route.continue_()
            external.append("non-loopback or non-GET request")
            route.abort()
        ctx.route("**/*", local_only)
    return ctx


def isolated_context(browser, uri, width, touch, theme, external):
    return restrict_context(browser.new_context(**context_options(uri, width, touch, theme)), uri, external)


def plain_reload_control(browser, uri, width, touch, theme):
    """Synthetic storage only: compare plain rapid reloads independent of any Hub code."""
    external = []
    control = {"origin": urlsplit(uri).scheme, "width": width, "theme": theme,
               "rounds": 10, "retained": 0, "missing": 0, "other": 0, "error": 0,
               "session_missing": 0}
    with isolated_context(browser, uri, width, touch, theme, external) as ctx:
        page = ctx.new_page()
        page.goto(uri)
        page.evaluate("sessionStorage.setItem('inta-ci:plain-session', 'fixture')")
        for serial in range(control["rounds"]):
            before = page.evaluate("""value => {
              try {
                localStorage.setItem('inta-ci:plain-local', value);
                return localStorage.getItem('inta-ci:plain-local') === value;
              } catch (_) { return false; }
            }""", str(serial))
            page.reload()
            result = page.evaluate("""value => {
              let status = 'error', session = false;
              try {
                const item = localStorage.getItem('inta-ci:plain-local');
                status = item === value ? 'retained' : item === null ? 'missing' : 'other';
                session = sessionStorage.getItem('inta-ci:plain-session') === 'fixture';
              } catch (_) {}
              return {status,session};
            }""", str(serial))
            control[result["status"] if before else "error"] += 1
            control["session_missing"] += int(not result["session"])
        assert not external, external
    # This is a browser control, not an assertion that application persistence is fixed.
    # The real checklist assertion below remains strict for both origins.
    print("CHECKLIST_STORAGE_CONTROL " + json.dumps(control, sort_keys=True), flush=True)


def plain_persistent_control(browser_type, executable, uri, theme, settle_ms):
    """Independent file/HTTP storage control: clean close and reopen the same scratch profile."""
    with tempfile.TemporaryDirectory(prefix="inta-plain-disk-profile-") as profile:
        external = []
        def launch():
            ctx = browser_type.launch_persistent_context(
                profile, executable_path=executable, **context_options(uri, 1280, False, theme))
            return restrict_context(ctx, uri, external)
        ctx = launch()
        try:
            page = ctx.new_page()
            page.goto(uri)
            before = page.evaluate("""() => {
              try {
                localStorage.setItem('inta-ci:plain-reopen', 'fixture');
                return localStorage.getItem('inta-ci:plain-reopen') === 'fixture' ? 'retained' : 'other';
              } catch (_) { return 'error'; }
            }""")
            # Diagnostic only: compare fast shutdown with allowing Chromium's usual
            # delayed storage commit interval. Do not delay or relax the real test.
            if settle_ms:
                page.wait_for_timeout(settle_ms)
        finally:
            ctx.close()
        ctx = launch()
        try:
            page = ctx.new_page()
            page.goto(uri)
            after = page.evaluate("""() => {
              try {
                const value = localStorage.getItem('inta-ci:plain-reopen');
                return value === 'fixture' ? 'retained' : value === null ? 'missing' : 'other';
              } catch (_) { return 'error'; }
            }""")
            assert not external, external
            print("CHECKLIST_PLAIN_REOPEN_CONTROL " + json.dumps({
                "origin": urlsplit(uri).scheme, "theme": theme, "settle_ms": settle_ms,
                "before": before, "after": after,
            }, sort_keys=True), flush=True)
        finally:
            ctx.close()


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
              const storage = (note.startsWith('Progress stays on this browser.') ||
                note.startsWith('Local-file storage is not guaranteed.'))
                ? 'available'
                : /^(Browser storage is unavailable|Progress lasts for this visit)/.test(note)
                  ? 'unavailable' : 'unknown';
              const keys = ['step:anchor:step-closeout-protect',
                'step:anchor:step-closeout-drivers', 'step:anchor:step-closeout-billing'];
              const inputs = [0, 3, 7].map(index =>
                document.querySelectorAll('.mission-check > input')[index]?.checked ?? null);
              const result = { storage, read: 'ok', marks: [null, null, null], inputs,
                localProbe: 'unknown', sessionProbe: 'unknown' };
              try {
                result.localProbe = localStorage.getItem('inta-ci:checklist-local') === 'fixture'
                  ? 'retained' : 'missing';
              } catch (_) { result.localProbe = 'error'; }
              try {
                result.sessionProbe = sessionStorage.getItem('inta-ci:checklist-session') === 'fixture'
                  ? 'retained' : 'missing';
              } catch (_) { result.sessionProbe = 'error'; }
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


def check_marks(page, touch, inspect=mark_is_painted, *, theme=None, profile_kind='ephemeral'):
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
                    "origin": urlsplit(original_url).scheme,
                    "profile": profile_kind,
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


def open_checklist(ctx, uri, theme, external, errors):
    ctx.add_init_script(f"localStorage.setItem('inta:theme:v1', '\"{theme}\"')")
    page = ctx.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    if urlsplit(uri).scheme == "file":
        page.on("request", lambda request: external.append("remote request")
                if request.url.startswith(("https://", "http://")) else None)
    page.goto(uri)
    expect(page.locator("html")).to_have_attribute("data-theme", theme)
    assert page.evaluate("matchMedia('(forced-colors: active)').matches")
    return page


def seed_sentinels(page):
    # Seed unrelated fixed test sentinels once; never write a checklist key.
    page.evaluate("""() => {
      try { localStorage.setItem('inta-ci:checklist-local','fixture'); } catch (_) {}
      try { sessionStorage.setItem('inta-ci:checklist-session','fixture'); } catch (_) {}
    }""")


def check(browser, uri, width, touch, theme):
    external, errors = [], []
    ctx = isolated_context(browser, uri, width, touch, theme, external)
    try:
        page = open_checklist(ctx, uri, theme, external, errors)
        seed_sentinels(page)
        check_marks(page, touch, theme=theme)
        assert not external and not errors, (external, errors)
    finally:
        ctx.close()


def persistent_reopen(browser_type, executable, uri, theme):
    """Use a brand-new disposable disk-backed profile, never a user profile."""
    width, touch = 1280, False
    with tempfile.TemporaryDirectory(prefix="inta-checklist-disk-profile-") as profile:
        external, errors = [], []
        def launch():
            ctx = browser_type.launch_persistent_context(profile, executable_path=executable,
                                                        **context_options(uri, width, touch, theme))
            return restrict_context(ctx, uri, external)
        ctx = launch()
        try:
            page = open_checklist(ctx, uri, theme, external, errors)
            seed_sentinels(page)
            check_marks(page, touch, theme=theme, profile_kind='persistent')
            # Begin from the existing real cleared state; mark three real checkboxes,
            # then close normally while the selected state is current.
            boxes = page.locator(".mission-check > input")
            for i in (0, 3, 7):
                boxes.nth(i).focus()
                page.keyboard.press("Space")
                expect(boxes.nth(i)).to_be_checked()
            expect(page.locator("#progress-count")).to_have_text("3 of 9 checks")
            before = reload_probe(page)
            assert before["read"] == "ok" and before["marks"] == [True, True, True], before
        finally:
            ctx.close()
        ctx = launch()
        try:
            page = open_checklist(ctx, uri, theme, external, errors)
            try:
                expect(page.locator("#progress-count")).to_have_text("3 of 9 checks")
            except AssertionError:
                print("CHECKLIST_PERSISTENT_REOPEN_DIAGNOSTIC " + json.dumps({
                    "origin": urlsplit(uri).scheme, "theme": theme, "before": before,
                    "after": reload_probe(page),
                }, sort_keys=True), file=sys.stderr)
                raise
            boxes = page.locator(".mission-check > input")
            ticks = page.locator(".mission-check .mission-tick")
            for i in range(9):
                selected = i in (0, 3, 7)
                assert boxes.nth(i).is_checked() == selected, i
                assert mark_is_painted(ticks.nth(i)) == selected, i
            assert not external and not errors, (external, errors)
            print(f"PASS checklist persistent profile: {urlsplit(uri).scheme}, {theme}, immediate reload and clean reopen preserve exact three marks.", flush=True)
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
            html = args.html.resolve()
            scenarios = ((390, True, "light"), (390, True, "dark"),
                         (1280, False, "light"), (1280, False, "dark"))
            with tempfile.TemporaryDirectory(prefix="inta-storage-control-") as tmp:
                fixture = Path(tmp) / "plain.html"
                fixture.write_text("<!doctype html><title>INTA synthetic storage control</title>", encoding="utf8")
                with local_server(fixture.parent) as origin:
                    for uri in (fixture.as_uri(), origin + "/plain.html"):
                        for width, touch, theme in scenarios:
                            plain_reload_control(browser, uri, width, touch, theme)
                        for theme in ("light", "dark"):
                            for settle_ms in (0, 6000):
                                plain_persistent_control(runtime.chromium, args.browser, uri, theme, settle_ms)
            with local_server(html.parent) as origin:
                hosted = origin + "/" + quote(html.name) + "#checklist"
                for width, touch, theme in scenarios:
                    check(browser, hosted, width, touch, theme)
                print("PASS hosted checklist: visible marks and precise saved state after same-origin reload.", flush=True)
                # Compare a normal disk-backed disposable profile for both origins
                # before the strict ephemeral file gate, which may independently fail.
                for uri in (html.as_uri() + "#checklist", hosted):
                    for theme in ("light", "dark"):
                        persistent_reopen(runtime.chromium, args.browser, uri, theme)
            for width, touch, theme in scenarios:
                check(browser, html.as_uri() + "#checklist", width, touch, theme)
        finally:
            browser.close()
    print("PASS forced-colors checklist: visible marks follow keyboard and touch state after reload.")


if __name__ == "__main__":
    main()
