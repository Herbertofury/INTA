"""Exercise the real Guided Help request path without printing or sending."""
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
    errors, writes = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: writes.append(request.method) if request.method not in {"GET", "HEAD"} else None)
    page.goto(url)
    page.locator("#home-problem-text").fill("My printer stopped printing double-sided on Windows 11")
    page.locator("#home-problem button").click()
    guide = page.locator("#help-dialog")
    expect(guide.locator("#help-guide-title")).to_have_text("Check double-sided printing.")
    expect(guide.locator(".help-first li")).to_have_count(3)
    expect(guide.locator(".help-current")).to_contain_text("desktop Word")
    expect(guide.locator(".help-current")).to_contain_text("paper size and type")
    expect(guide.get_by_role("link", name="Microsoft Word double-sided printing")).to_have_attribute(
        "href", "https://support.microsoft.com/en-us/word/print-on-both-sides-of-the-paper-duplex-printing-in-word"
    )
    guide.get_by_role("button", name="That fixed it").click()
    expect(guide.locator(".help-success")).to_be_visible()
    guide.locator("[name=helpIssue]").fill("My printer is offline on Windows 11")
    guide.get_by_role("button", name="Find my next step").click()
    expect(guide.locator("#help-step-title")).to_have_text("Check the printer itself")
    expect(guide.locator(".help-success")).to_have_count(0)
    guide.locator("[name=helpIssue]").fill("My printer prints the second side upside down on Mac")
    guide.get_by_role("button", name="Find my next step").click()
    expect(guide.locator("#help-step-title")).to_have_text("Check two-sided settings and the flip edge")
    # The existing guide can retain an explicitly selected device while editing.
    device = guide.get_by_role("combobox", name="Device with the problem")
    device.click()
    guide.get_by_role("option", name="macOS", exact=False).click()
    expect(guide.locator(".help-current")).to_contain_text("Double-sided")
    expect(guide.get_by_role("link", name="Apple Mac double-sided print settings")).to_have_attribute(
        "href", "https://support.apple.com/en-ie/guide/mac-help/prtct002/27/mac/27"
    )
    assert not errors, errors
    assert not writes, writes
    print(f"PASS {width}px: Windows and Mac duplex guidance, old result cleared, offline path preserved", flush=True)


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
