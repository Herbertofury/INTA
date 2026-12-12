"""Exercise charging-status guidance without reading or changing browser device power."""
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
        errors, writes = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: writes.append(request.url)
                if request.method not in ('GET', 'HEAD') else None)
        page.goto(url)
        page.locator('#home-problem-text').fill(
            'My Windows 11 laptop is plugged in but the battery will not charge past 80%')
        page.locator('#home-problem button').click()
        guide = page.locator('#help-dialog')
        expect(guide).to_be_visible()
        step = guide.locator('#help-step-title')
        if baseline:
            expect(step).to_have_text('Check external power')
        else:
            expect(step).to_have_text('Read the battery status and check for a limit')
            expect(guide.locator('.help-first li')).to_have_count(3)
            expect(guide.locator('.help-current')).to_contain_text('percentage alone')
            expect(guide.locator('.help-current a')).to_have_attribute(
                'href', 'https://support.microsoft.com/en-us/windows/experience/power-battery/use-smart-charging-in-windows')
            guide.get_by_role('button', name='Check the power source if charge keeps falling').click()
            expect(guide.locator('.help-current')).to_contain_text('correct-rated charger')
            guide.locator('[data-help-outcome=solved]').click()
            revised = 'My Windows 11 laptop has no power'
            guide.locator('[name=helpIssue]').fill(revised)
            guide.get_by_role('button', name='Message INTA', exact=True).click()
            expect(page.locator('#request-dialog [name=message]')).to_have_value(
                revised + '\nDevice: Windows 11')
        assert not errors and not writes, (errors, writes)
        print(f'{width}px: ' + ('baseline opens generic power check' if baseline else
                                'charging status, direct charger and fresh draft verified'), flush=True)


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
