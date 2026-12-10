"""Verify Windows Startup app guidance and private draft handoff."""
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
    problem = page.locator('#home-problem-text')
    problem.fill('Windows 11 takes forever after sign-in and too many startup apps open')
    page.locator('#home-problem button').click()
    expect(guide).to_be_visible()
    expect(guide.locator('#help-guide-title')).to_have_text('Find what opens when you sign in.')
    expect(guide.locator('.help-current')).to_contain_text('Settings → Apps → Startup')
    expect(guide.locator('.help-tools a').first).to_have_attribute('href',
        'https://support.microsoft.com/en-us/windows/experience/startup-boot/configure-startup-applications-in-windows')
    guide.locator('[data-help-step="1"]').click()
    expect(guide.locator('.help-current')).to_contain_text('Leave security, backup, work-required and remote-support apps alone')
    guide.locator('[data-help-outcome="solved"]').click()
    expect(guide.locator('.help-success')).to_be_visible()
    guide.locator('[name=helpIssue]').fill('Windows 11 is slow all day, not only at sign-in')
    control = guide.locator('.help-contact [data-help-action="schedule"]')
    control.tap() if touch else control.click()
    expect(request).to_be_visible()
    draft = request.locator('[name=message]').input_value()
    assert 'slow all day' in draft and 'reported resolved' not in draft and 'Checks:' not in draft, draft
    assert not writes and not errors, (writes, errors)
    print(f'PASS {width}px: startup app checks and clean handoff', flush=True)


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
