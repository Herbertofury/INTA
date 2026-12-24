#!/usr/bin/env python3
"""Open the real Hub companion on a short viewport, then repeat disconnected."""
import argparse
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from browser_hub_offline import HubHandler, TYPES


def check_panel(page):
    panel = page.locator("#inta-public-companion-panel")
    toggle = page.locator("#inta-public-companion-toggle")
    close = panel.get_by_role("button", name="Close companion", exact=True)
    more = panel.get_by_role("button", name="More", exact=True)

    def reachable(control):
        expect(control).to_be_in_viewport(ratio=1)
        assert control.evaluate("""el => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }"""), control

    toggle.tap()
    expect(panel.locator(".inta-companion[data-loaded=true]")).to_be_visible()
    expect(close).to_be_focused()
    reachable(close)
    # Opening on a phone and rotating must not leave focus above the viewport.
    for width, height in ((390, 844), (600, 320), (601, 320), (844, 390), (640, 320)):
        page.set_viewport_size({"width": width, "height": height})
        expect(close).to_be_focused()
        reachable(close)
        reachable(toggle)
    close.tap()
    expect(panel).to_be_hidden()
    expect(toggle).to_be_focused()

    toggle.press("Enter")
    reachable(more)
    more.tap()
    items = panel.get_by_role("menu").get_by_role("menuitem")
    expect(items.first).to_be_focused()
    page.keyboard.press("End")
    expect(items.last).to_be_focused()
    reachable(items.last)
    page.keyboard.press("Escape")
    expect(more).to_be_focused()
    field = panel.get_by_role("textbox", name="Describe your computer problem")
    field.tap()
    expect(field).to_be_focused()
    reachable(field)
    # Check the native hit target without submitting a question or a request.
    panel.get_by_role("button", name="Ask", exact=True).tap(trial=True)
    close.tap()
    expect(toggle).to_be_focused()
    toggle.tap()
    reachable(close)
    page.keyboard.press("Escape")
    expect(panel).to_be_hidden()
    expect(toggle).to_be_focused()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser", help="Chromium executable")
    args = parser.parse_args()
    customer = Path(__file__).resolve().parents[1] / "customer"
    files = {"/INTA/" + name: (mime, (args.html if name == "index.html" else args.html.parent / name).read_bytes())
             for name, mime in TYPES.items()}
    files["/INTA/"] = files["/INTA/index.html"]
    types = {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
             ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png"}
    for name in ("mascot.css", "mascot.js", "domain.mjs", "mascot-atlas.mjs", "companion-layout.mjs",
                 "help-data.mjs", "agent-voice.mjs", "agent-truvoice.mjs", "assets/mascots/companion-core.wasm",
                 "assets/mascots/clippy/agent.json", "assets/mascots/clippy/map.png"):
        source = customer / name
        files["/INTA/customer/" + name] = (types[source.suffix], source.read_bytes())

    with sync_playwright() as runtime:
        with runtime.chromium.launch(executable_path=args.browser) as browser:
            page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True,
                                    has_touch=True, reduced_motion="reduce")
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            with ThreadingHTTPServer(("127.0.0.1", 0), HubHandler) as server:
                server.resources = files
                root = f"http://127.0.0.1:{server.server_port}/INTA/"
                thread = Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    page.goto(root + "#home")
                    page.wait_for_function("navigator.serviceWorker.controller !== null")
                    check_panel(page)
                finally:
                    server.shutdown()
                    thread.join()
            page.context.set_offline(True)
            page.set_viewport_size({"width": 640, "height": 320})
            assert page.goto(root + "index.html#home").from_service_worker
            check_panel(page)
            assert not errors, errors
    print("PASS Hub companion: mounted focus, touch, rotation, More, Ask and offline reopen.")


if __name__ == "__main__":
    main()
