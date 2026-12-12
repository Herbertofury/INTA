"""Exercise Windows stop-code help and its local draft on the actual customer site."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def check(browser, url, width, height, baseline):
    context = browser.new_context(viewport={'width': width, 'height': height},
                                  has_touch=width < 500, reduced_motion='reduce')
    context.route(lambda address: not address.startswith(url), lambda route: route.abort())
    page = context.new_page()
    errors, writes = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: writes.append(request.url)
            if request.method not in ('GET', 'HEAD') else None)
    page.goto(url)
    guide = page.locator('#help-dialog')
    issue = 'Black screen saying your device ran into a problem and needs to restart on Windows 11'
    page.locator('#home-problem-text').fill(issue)
    page.locator('#home-problem button').click()
    expect(guide).to_be_visible()
    step = guide.locator('#help-step-title')
    if baseline:
        expect(step).to_have_text('Check the screen and input')
    else:
        expect(step).to_have_text('Capture the stop code and what changed')
        first = guide.locator('.help-first li')
        expect(first).to_have_count(3)
        expect(first.first).to_contain_text('exact stop code')
        expect(guide.locator('.help-current a')).to_have_attribute(
            'href', 'https://support.microsoft.com/en-us/windows/experience/'
                    'performance-optimization/troubleshooting-windows-unexpected-restarts-and-stop-code-errors')
        guide.get_by_role('button', name=re.compile('Check whether Windows starts again')).click()
        expect(guide.locator('.help-current')).to_contain_text('confirmed backup')
        guide.locator('[data-help-outcome=solved]').click()
        expect(guide.locator('.help-success')).to_be_visible()
        guide.locator('[name=helpIssue]').fill('My Windows 11 computer is slow')
        guide.get_by_role('button', name='Message INTA', exact=True).click()
        field = page.locator('#request-dialog [name=message]')
        expect(field).to_be_visible()
        expect(field).to_have_value('My Windows 11 computer is slow\nDevice: Windows 11')
    assert not errors and not writes, (errors, writes)
    print(f'{width}px: ' + ('baseline misroutes crash to monitor' if baseline
                            else 'crash route, backup check and fresh local draft passed'), flush=True)
    context.close()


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
