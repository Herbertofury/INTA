"""Verify Apple storage quotas and private draft handoff."""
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
    page.locator('#home-problem-text').fill('My iPhone says iPhone Storage Full')
    page.locator('#home-problem button').click()
    expect(guide).to_be_visible()
    expect(guide.locator('#help-guide-title')).to_have_text('Check which Apple storage is full.')
    expect(guide.locator('.help-current')).to_contain_text('Settings → General → iPhone Storage')
    expect(guide.locator('.help-tools a').first).to_have_attribute('href','https://support.apple.com/en-us/102670')
    guide.locator('[data-help-outcome="solved"]').click()
    expect(guide.locator('.help-success')).to_be_visible()
    corrected='My iPhone says iCloud storage is full and backup paused'
    guide.locator('[name=helpIssue]').fill(corrected)
    control=guide.locator('.help-contact [data-help-action="schedule"]')
    control.tap() if touch else control.click()
    expect(request).to_be_visible()
    draft=request.locator('[name=message]').input_value()
    assert 'iCloud storage is full' in draft and 'reported resolved' not in draft and 'Checks:' not in draft, draft
    page.keyboard.press('Escape')
    expect(request).to_be_hidden()
    page.locator('#home-problem-text').fill(corrected)
    page.locator('#home-problem button').click()
    expect(guide.locator('.help-current')).to_contain_text('Settings → your name → iCloud')
    guide.locator('[data-help-step="1"]').click()
    expect(guide.locator('.help-current')).to_contain_text('can delete it across your other devices')
    assert not writes and not errors, (writes, errors)
    print(f'PASS {width}px: separate local and iCloud quotas, safe checks, clean handoff',flush=True)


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
