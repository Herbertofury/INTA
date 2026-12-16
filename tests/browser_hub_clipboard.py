#!/usr/bin/env python3
"""Exercise Hub clipboard states without running any copied commands."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


OVERRIDE = """mode => {
    window.copyAttempts = [];
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: mode === 'missing' ? undefined : {writeText: async value => {
            window.copyAttempts.push(['modern', value]);
            if (mode !== 'modern') throw new DOMException('Denied', 'NotAllowedError');
        }},
    });
    document.execCommand = command => {
        window.copyAttempts.push([command, document.activeElement.value]);
        if (mode === 'throw') throw new Error('Clipboard blocked');
        return mode !== 'false';
    };
}"""


def check(browser, url, width, mode):
    offline = url.startswith("file:")
    page = browser.new_page(viewport={"width": width, "height": 840}, offline=offline)
    errors, external = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def route_request(route):
        request_url = route.request.url
        if request_url.startswith(("http://", "https://")) and not (
            not offline and request_url.startswith(url.rsplit("/", 1)[0] + "/")
        ):
            external.append(request_url)
            route.abort()
        else:
            route.continue_()

    page.route("**/*", route_request)
    try:
        page.add_init_script(f"({OVERRIDE})({mode!r})")
        page.goto(url + "#command-center?q=Collect%20a%20Windows%20technician%20baseline")
        button = page.locator('#command-center-list [data-copy-center-command="win-baseline"]')
        snippet = button.locator("xpath=ancestor::div[contains(@class,'command-snippet')]").locator("code")
        content = snippet.text_content()
        assert content and "\n" in content
        temp = page.locator("body > textarea")
        original_count = temp.count()
        button.press("Enter")
        expect(page.locator("#toast")).to_contain_text(
            "Clipboard access is unavailable" if mode in ("throw", "false") else "Command copied.")
        expect(button).to_be_focused()
        expect(temp).to_have_count(original_count)
        actions = (["modern"] if mode != "missing" else []) + (["copy"] if mode != "modern" else [])
        assert page.evaluate("window.copyAttempts") == [[action, content] for action in actions]
        assert not errors, errors
        if offline:
            assert not external, external
    finally:
        page.close()


def check_native_clipboard(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 840},
                            permissions=["clipboard-read", "clipboard-write"])
    try:
        page.route("**/*", lambda route: route.continue_() if
                   route.request.url.startswith(url.rsplit("/", 1)[0] + "/") else route.abort())
        page.goto(url + "#command-center?q=Collect%20a%20Windows%20technician%20baseline")
        button = page.locator('#command-center-list [data-copy-center-command="win-baseline"]')
        content = button.locator("xpath=ancestor::div[contains(@class,'command-snippet')]").locator("code").text_content()
        button.press("Enter")
        expect(page.locator("#toast")).to_contain_text("Command copied.")
        assert page.evaluate("navigator.clipboard.readText()") == content
        expect(button).to_be_focused()
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=Path("site/index.html"))
    parser.add_argument("--browser")
    args = parser.parse_args()
    html = args.html.resolve()
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=html.parent)) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/{html.name}"
            with sync_playwright() as runtime:
                browser = runtime.chromium.launch(executable_path=args.browser)
                try:
                    for width in (390, 1440):
                        for mode in ("modern", "denied", "false", "throw"):
                            check(browser, url, width, mode)
                        check(browser, html.as_uri(), width, "missing")
                        check_native_clipboard(browser, url, width)
                finally:
                    browser.close()
        finally:
            server.shutdown()
            thread.join()
    print("PASS 12 Hub clipboard scenarios: connected, denied, offline, errors and focus.")


if __name__ == "__main__":
    main()
