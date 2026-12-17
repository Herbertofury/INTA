"""Verify that Guided Help selection stays visible after keyboard focus moves."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def check(page, url, forced):
    page.route("**/*", lambda route: route.continue_() if
               route.request.method == "GET" and route.request.url.startswith(url)
               else route.abort())
    page.goto(url, wait_until="domcontentloaded")
    page.locator("#home-problem-text").fill("Windows 11 printer is offline")
    page.locator("#home-problem button[type=submit]").press("Enter")
    dialog = page.locator("#help-dialog")
    printer = dialog.locator('[data-help-category="printer"]')
    wifi = dialog.locator('[data-help-category="wifi"]')
    assert page.evaluate("matchMedia('(forced-colors: active)').matches") == forced

    def capture(item, pressed):
        item.press("Enter")
        # The help body rerenders on Enter; refocus the current live node.
        item.focus()
        expect(item).to_be_focused()
        assert item.evaluate("""e => e.matches(':focus-visible')
            && getComputedStyle(e).outlineStyle !== 'none'
            && parseFloat(getComputedStyle(e).outlineWidth) > 0""")
        item.press("Tab")
        expect(item).not_to_be_focused()
        page.mouse.move(0, 0)
        expect(printer).to_have_attribute("aria-pressed", pressed)
        assert not printer.evaluate("e => e.matches(':focus,:hover')")
        decoration = printer.evaluate("e => getComputedStyle(e).textDecorationLine")
        return printer.screenshot(animations="disabled"), decoration

    selected, selected_decoration = capture(printer, "true")
    unselected, unselected_decoration = capture(wifi, "false")
    assert selected != unselected, "Pressed topic visually matches the same unpressed button"
    assert selected_decoration == ("underline" if forced else "none")
    assert unselected_decoration == "none"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", required=True)
    parser.add_argument("--served-root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    root = args.served_root.resolve()
    if not (root / "index.html").is_file():
        parser.error(f"missing customer index at {root}")
    with ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(root))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/"
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=args.browser, headless=True)
                for width in (390, 1440):
                    for forced, palette in ((False, "light"), (False, "dark"),
                                            (True, "light"), (True, "dark")):
                        with browser.new_context(
                            viewport={"width": width, "height": 1050},
                            forced_colors="active" if forced else "none",
                            color_scheme=palette, reduced_motion="reduce", service_workers="block"
                        ) as context:
                            check(context.new_page(), url, forced)
                        print(f"PASS {width}px {palette}, forced colors {forced}", flush=True)
                browser.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
