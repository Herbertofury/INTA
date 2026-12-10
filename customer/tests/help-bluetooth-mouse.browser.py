"""Verify Windows Bluetooth mouse guidance and private draft handoff."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(page, url, width, touch):
    writes, errors = [], []
    page.on('request', lambda request: writes.append(request.url) if request.method not in ('GET', 'HEAD') else None)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    guide = page.locator('#help-dialog')
    request = page.locator('#request-dialog')
    for issue in ['My Bluetooth mouse keeps disconnecting on Windows 11','My Bluetooth mouse keeps disconnecting on Windows 10']:
        page.locator('#home-problem-text').fill(issue)
        page.locator('#home-problem button').click()
        expect(guide).to_be_visible()
        expect(guide.locator('#help-guide-title')).to_have_text('Find why the Bluetooth mouse keeps dropping.')
        expect(guide.locator('.help-current')).to_contain_text('working touchpad')
        expect(guide.locator('.help-tools a').first).to_have_attribute('href', 'https://support.microsoft.com/en-us/windows/hardware/bluetooth/bluetooth-keeps-disconnecting-in-windows')
        guide.locator('[data-help-step="1"]').click()
        expect(guide.locator('.help-current')).to_contain_text('Bluetooth & devices' if '11' in issue else 'Bluetooth & other devices')
        guide.locator('[data-help-outcome="solved"]').click()
        expect(guide.locator('.help-success')).to_be_visible()
        guide.locator('[name=helpIssue]').fill('My Windows 11 mouse uses a USB receiver and it disconnects')
        control = guide.locator('.help-contact [data-help-action="schedule"]')
        control.tap() if touch else control.click()
        expect(request).to_be_visible()
        draft = request.locator('[name=message]').input_value()
        assert 'USB receiver' in draft and 'reported resolved' not in draft and 'Checks:' not in draft, draft
        page.keyboard.press('Escape')
        expect(request).to_be_hidden()
    assert not writes and not errors, (writes, errors)
    print(f'PASS {width}px: Bluetooth mouse safe first steps, version-specific Settings, fresh handoff', flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser, headless=True)
            for width, height in ((1440, 960), (390, 844)):
                context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=width < 400,
                                              reduced_motion='reduce', service_workers='block')
                context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(
                    f'http://127.0.0.1:{server.server_port}/') else route.abort())
                check(context.new_page(), f'http://127.0.0.1:{server.server_port}/', width, width < 400)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
