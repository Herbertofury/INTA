"""Verify scanner-only help and draft handoff on a locally served customer site."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def check(browser, url, width, height, baseline):
    with browser.new_context(viewport={'width': width, 'height': height},
                             has_touch=width < 500, reduced_motion='reduce') as context:
        context.route(lambda address: not address.startswith(url), lambda route: route.abort())
        page = context.new_page()
        writes, errors = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: writes.append(request.url)
                if request.method not in ('GET', 'HEAD') else None)
        page.goto(url)
        page.locator('#home-problem-text').fill(
            'My HP OfficeJet Pro 9015e prints fine but will not scan on Windows 11')
        page.locator('#home-problem button').click()
        guide = page.locator('#help-dialog')
        expect(guide).to_be_visible()
        step = guide.locator('#help-step-title')
        if baseline:
            expect(step).to_have_text('Check the printer itself')
            expect(guide.get_by_role('button', name='Clear a blocked job')).to_be_visible()
        else:
            expect(step).to_have_text('Check whether the scanner is available')
            expect(guide.locator('.help-first li')).to_have_count(3)
            expect(guide.locator('.help-current')).to_contain_text('Scanner settings')
            expect(guide.get_by_role('button', name='Clear a blocked job')).to_have_count(0)
            guide.get_by_role('button', name='Try a local test scan').click()
            expect(guide.locator('.help-current')).to_contain_text('non-private page')
            guide.locator('[data-help-outcome=solved]').click()
            revised = 'My HP OfficeJet Pro 9015e cannot print or scan on Windows 11'
            guide.locator('[name=helpIssue]').fill(revised)
            guide.get_by_role('button', name='Message INTA', exact=True).click()
            field = page.locator('#request-dialog [name=message]')
            expect(field).to_have_value(
                revised + '\nModel: HP OfficeJet Pro 9015e\nDevice: Windows 11')
        assert not writes and not errors, (writes, errors)
        print(f'{width}px: ' + ('baseline shows print queue' if baseline
                                else 'scanner checks and clean draft passed'), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--baseline', action='store_true')
    args = parser.parse_args()
    server = ThreadingHTTPServer(
        ('127.0.0.1', 0), functools.partial(Handler, directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.browser, headless=True)
            for width, height in [(390, 844), (1440, 960)]:
                check(browser, f'http://127.0.0.1:{server.server_port}/', width, height, args.baseline)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
