"""Verify printer-side versus app-side guidance without using a printer."""
import argparse
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(page, url, width):
    writes, errors = [], []
    page.on("request", lambda request: writes.append(request.method) if request.method not in {"GET", "HEAD"} else None)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.locator("#home-problem-text").fill("My Epson ET-2850 prints blank pages on Windows 11")
    page.locator("#home-problem button").click()
    guide = page.locator("#help-dialog")
    expect(guide.locator("#help-guide-title")).to_have_text("Find why the printed pages are blank.")
    expect(guide.locator(".help-first li")).to_have_count(3)
    expect(guide.locator(".help-current")).to_contain_text("different app")
    expect(guide.locator(".help-current")).to_contain_text("not the same check")
    expect(guide.get_by_role("link", name="Epson ET-2850 blank-page guidance")).to_have_attribute(
        "href", "https://epson.com/faq/SPT_C11CJ63202~faq-0000491-et2850?faq_cat=faq-topFaqs"
    )
    guide.get_by_role("button", name="That fixed it").click()
    expect(guide.locator(".help-success")).to_be_visible()
    guide.locator("[name=helpIssue]").fill("My Epson ET-2850 is offline on Windows 11")
    guide.get_by_role("button", name="Find my next step").click()
    expect(guide.locator("#help-step-title")).to_have_text("Check the printer itself")
    expect(guide.locator(".help-success")).to_have_count(0)
    assert not errors, errors
    assert not writes, writes
    print(f"PASS {width}px: exact Epson link, built-in/app comparison, offline edit clears prior result", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", required=True)
    parser.add_argument("--served-root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    http = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(args.served_root)))
    threading.Thread(target=http.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser, headless=True)
            for width, height, touch in [(390, 844, True), (1440, 960, False)]:
                with browser.new_context(viewport={"width": width, "height": height}, has_touch=touch, reduced_motion="reduce") as ctx:
                    check(ctx.new_page(), f"http://127.0.0.1:{http.server_port}/", width)
            browser.close()
    finally:
        http.shutdown()
        http.server_close()


if __name__ == "__main__":
    main()
