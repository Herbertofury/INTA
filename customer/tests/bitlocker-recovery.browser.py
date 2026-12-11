"""Exercise BitLocker help and an unsent handoff without opening external links."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def check(page, url, width):
    errors, outgoing = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route(re.compile(r"^https?://"), lambda route: route.continue_()
               if route.request.url.startswith(url) else route.abort())
    page.goto(url)
    page.wait_for_load_state("networkidle")
    page.on("request", lambda request: outgoing.append((request.method, request.url))
            if request.method != "GET" or not request.url.startswith(url) else None)
    guide = page.locator("#help-dialog")
    home = page.locator("#home-problem-text")
    home.fill("Windows 11 storage is almost full")
    page.locator("#home-problem button").click()
    expect(guide).to_be_visible()
    guide.locator('[data-help-outcome="solved"]').click()
    expect(guide.get_by_text("You reported this issue resolved.", exact=False)).to_be_visible()

    issue = "Windows 11 asks for my BitLocker recovery key after startup"
    guide.locator("[name=helpIssue]").fill(issue)
    guide.get_by_role("button", name="Message INTA", exact=True).click()
    request = page.locator("#request-dialog")
    draft = request.locator("[name=message]")
    expect(request).to_be_visible()
    expect(draft).to_have_value(issue + "\nDevice: Windows 11")
    expect(draft).not_to_have_value(re.compile("reported resolved", re.I))
    tip = request.locator("#request-issue-tip")
    expect(tip).to_contain_text("Do not share the 48-digit recovery key.")
    tip.get_by_role("button", name="See all steps").click()
    expect(guide).to_be_visible()
    expect(guide.locator("#help-step-title")).to_have_text("Match the recovery key ID")
    expect(guide.locator(".help-current")).to_contain_text("first eight characters")
    expect(guide.locator(".help-current").get_by_role("link", name=re.compile("Find your BitLocker recovery key"))).to_have_attribute(
        "href", "https://support.microsoft.com/en-us/windows/security/encryption/find-your-bitlocker-recovery-key")
    expect(guide.locator(".help-success")).to_have_count(0)
    assert not outgoing, outgoing
    assert not errors, errors
    print(f"PASS {width}px: safe source, key ID, and corrected draft without stale checks", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", required=True)
    parser.add_argument("--served-root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    handler = functools.partial(QuietHandler, directory=args.served_root)
    service = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=service.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.browser)
            for width, height, touch in [(1440, 960, False), (390, 844, True)]:
                ctx = browser.new_context(viewport={"width": width, "height": height},
                                          has_touch=touch, reduced_motion="reduce")
                check(ctx.new_page(), f"http://127.0.0.1:{service.server_port}/", width)
                ctx.close()
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__ == "__main__":
    main()
