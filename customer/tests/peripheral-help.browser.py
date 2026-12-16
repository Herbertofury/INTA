"""Check the three device guides together on source or generated customer pages."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


CASES = (
    ("My HP 9015e prints fine but won't scan on Windows 11", "scanner",
     "Check the scanner and its connection", "Exact scanner or all-in-one model",
     "Scanner connection", None),
    ("My Windows 11 webcam is black in Teams", "camera",
     "Check the shutter and connection", "Webcam or computer model",
     None, "For example: Teams or Zoom"),
    ("My Windows 11 laptop touchpad will not move the cursor", "touchpad",
     "Check the keyboard and another pointer", "Laptop model",
     None, None),
)


def check(page, origin):
    writes = []

    def route_request(route):
        request = route.request
        if request.method != "GET":
            writes.append(request.method)
        if request.method == "GET" and request.url.startswith(origin):
            route.continue_()
        else:
            route.abort()

    page.route("**/*", route_request)
    page.goto(origin, wait_until="domcontentloaded")
    page.locator("#home-problem-text").fill(CASES[0][0])
    page.locator("#home-problem button[type=submit]").press("Enter")
    dialog = page.locator("#help-dialog")
    for index, (issue, category, first_step, model, connection, app) in enumerate(CASES):
        if index:
            dialog.locator("#help-issue").fill(issue)
            dialog.locator(".help-issue-form button[type=submit]").press("Enter")
        expect(dialog.locator(f'[data-help-category="{category}"]')).to_have_attribute("aria-pressed", "true")
        expect(dialog.locator("#help-step-title")).to_have_text(first_step)
        expect(dialog.get_by_label(model)).to_be_visible()
        if connection:
            expect(dialog.get_by_label(connection)).to_be_visible()
        else:
            expect(dialog.locator('[data-help-detail="connection"]')).to_have_count(0)
        if app:
            choice = dialog.get_by_role("combobox", name="Video call app or site")
            expect(choice).to_be_visible()
            expect(choice).to_have_attribute("placeholder", app)
        expect(dialog.locator(".help-steps p")).to_have_text("0 of 3 checks recorded")
        dialog.locator('[data-help-outcome="done"]').press("Enter")
        expect(dialog.locator(".help-steps p")).to_have_text("1 of 3 checks recorded")
    dialog.locator("#help-issue").fill("My printer queue is stuck")
    dialog.locator('[data-help-action="message"]').press("Enter")
    request = page.locator("#request-dialog #request-message")
    expect(request).to_be_visible()
    draft = request.input_value()
    assert "My printer queue is stuck" in draft and "Checks:" not in draft, draft
    assert not writes, writes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", required=True)
    parser.add_argument("--served-root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    handler = functools.partial(QuietHandler, directory=args.served_root)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=args.browser)
                for width in (390, 1440):
                    with browser.new_context(viewport={"width": width, "height": 850},
                                             reduced_motion="reduce", service_workers="block") as context:
                        check(context.new_page(), f"http://127.0.0.1:{server.server_port}/")
                    print(f"PASS {width}px: all three device guides, separate checks, and unsent draft.")
                browser.close()
        finally:
            server.shutdown()
            worker.join()


if __name__ == "__main__":
    main()
