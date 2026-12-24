#!/usr/bin/env python3
"""Verify honest file-origin checklist guidance and an actual portable synthetic export."""
import argparse
import re
from pathlib import Path
from urllib.parse import quote, urlsplit

from playwright.sync_api import expect, sync_playwright
from browser_checklist_contrast import local_server

FILE_NOTE = ("Local-file storage is not guaranteed. Export your checklist after important checks "
             "and before reloading, closing or moving this file.")
UNAVAILABLE = ("Progress lasts for this visit because browser storage is unavailable. "
               "Export your checklist to keep it.")
DENY_CHECKLIST_WRITE = """(() => {
  const original = Storage.prototype.setItem;
  window.__intaChecklistDeniedWrites = 0;
  Storage.prototype.setItem = function (key, value) {
    if (key === 'inta:job-checklists:v1') {
      window.__intaChecklistDeniedWrites += 1;
      throw new DOMException('Synthetic unavailable storage', 'QuotaExceededError');
    }
    return original.call(this, key, value);
  };
})()"""


def check(browser, base, route, denied):
    is_file = urlsplit(base).scheme == "file"
    expected = (FILE_NOTE if is_file else
                "Progress stays on this browser. Export to retain a copy." if route == "#checklist" else
                "Progress stays in this browser. Start a fresh checklist for each new job.")
    with browser.new_context(offline=is_file, accept_downloads=True, service_workers="block",
                             reduced_motion="reduce", viewport={"width": 1280, "height": 844}) as ctx:
        remote = []
        origin = urlsplit(base)
        def filter_route(intercept):
            addressed = urlsplit(intercept.request.url)
            if (addressed.scheme, addressed.netloc) == (origin.scheme, origin.netloc):
                return intercept.continue_()
            remote.append("external request")
            return intercept.abort()
        if not is_file:
            ctx.route("**/*", filter_route)
        if denied:
            ctx.add_init_script(DENY_CHECKLIST_WRITE)
        page = ctx.new_page()
        if is_file:
            page.on("request", lambda req: remote.append("external request")
                    if req.url.startswith(("http:", "https:")) else None)
        page.goto(base + route)
        expect(page.locator("#progress-note")).to_have_text(expected)
        if denied:
            assert page.evaluate("window.__intaChecklistDeniedWrites") == 0, "write fault was not installed"
        count = page.locator("#progress-count")
        expect(count).to_have_text(re.compile(r"^0 of \d+ checks$"))
        selector = ".mission-check > input" if route == "#checklist" else "input[data-check-job]"
        box = page.locator(selector).first
        box.focus()
        page.keyboard.press("Space")
        expect(box).to_be_checked()
        expect(count).to_have_text(re.compile(r"^1 of \d+ checks$"))
        if denied:
            assert page.evaluate("window.__intaChecklistDeniedWrites") == 1, "expected one injected write denial"
            assert page.evaluate("localStorage.getItem('inta:job-checklists:v1')") is None, "failed write unexpectedly persisted"
        expect(page.locator("#progress-note")).to_have_text(UNAVAILABLE if denied else expected)
        with page.expect_download() as receipt:
            page.locator("[data-export-job]").first.click()
        download = receipt.value
        contents = Path(download.path()).read_text(encoding="utf-8")
        assert re.search(r"^Checklist: 1/\d+ checks$", contents, re.MULTILINE), "missing exported count"
        assert len(re.findall(r"^- \[x\] ", contents, re.MULTILINE)) == 1, "incorrect exported marks"
        assert not remote, remote
        print(f"PASS checklist storage guidance: {origin.scheme} {route} denied={denied}; current mark exported.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser")
    args = parser.parse_args()
    html = args.html.resolve()
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=args.browser)
        try:
            with local_server(html.parent) as origin:
                for base in (html.as_uri(), origin + "/" + quote(html.name)):
                    for route in ("#checklist", "#job/client-handoff"):
                        for denied in (False, True):
                            check(browser, base, route, denied)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
