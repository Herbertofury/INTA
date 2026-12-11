"""Check the real Guided Help entry and ARM-to-standard reset without a printer."""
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
    page.locator("#home-problem-text").fill("My Brother HL-L2350DW installer fails on Windows 11 ARM64")
    page.locator("#home-problem button").click()
    help_dialog = page.locator("#help-dialog")
    expect(help_dialog.locator("#help-guide-title")).to_have_text("Add the printer from Windows first.")
    expect(help_dialog.locator(".help-current")).to_contain_text("Bluetooth & devices")
    expect(help_dialog.locator(".help-current")).to_contain_text("scanning")
    expect(help_dialog.get_by_role("link", name="Microsoft: Add a printer in Windows")).to_have_attribute(
        "href", "https://support.microsoft.com/en-us/windows/hardware/printer/add-or-install-a-printer-in-windows"
    )
    help_dialog.get_by_role("button", name="That fixed it").click()
    expect(help_dialog.locator(".help-success")).to_be_visible()
    help_dialog.locator("[name=helpIssue]").fill("My Brother HL-L2350DW installer fails on Windows 11 x64")
    help_dialog.get_by_role("button", name="Find my next step").click()
    expect(help_dialog.locator("#help-step-title")).to_have_text("Check the printer itself")
    expect(help_dialog.locator(".help-success")).to_have_count(0)
    assert not errors, errors
    assert not writes, writes
    print(f"PASS {width}px: built-in Windows ARM setup, exact links, x64 reset, no writes", flush=True)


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
