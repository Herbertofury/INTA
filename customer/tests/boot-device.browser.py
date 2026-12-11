"""Exercise the customer home → Guided Help → unsent request path, offline."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(page, url, width):
    errors, writes, external = [], [], []
    page.on('pageerror', lambda err: errors.append(str(err)))

    def route_request(route):
        request = route.request
        if request.method != 'GET':
            writes.append(request.method)
            route.abort()
        elif not request.url.startswith(url):
            external.append(request.url)
            route.abort()
        else:
            route.continue_()

    page.route('**/*', route_request)
    page.goto(url)
    home = page.locator('#home-problem-text')
    home.fill('My Windows 11 laptop says No bootable device found')
    page.locator('#home-problem button').click()
    guide = page.locator('#help-dialog')
    expect(guide).to_be_visible()
    expect(guide.locator('#help-guide-title')).to_contain_text('cannot find a startup drive', timeout=3500)
    expect(guide.locator('.help-first li')).to_have_count(3)
    expect(guide.locator('.help-first')).to_contain_text('unplug external storage')
    expect(guide.locator('.help-current')).to_contain_text('Try starting without external storage')
    expect(guide.get_by_role('link', name=re.compile('Dell boot drive detection')).first).to_have_attribute(
        'href', re.compile(r'^https://www\.dell\.com/support/'))
    guide.locator('[data-help-outcome=still]').click()
    expect(guide.locator('.help-current')).to_contain_text('Protect your files before attempting a repair')
    expect(guide.locator('.help-current')).to_contain_text('Do not change BIOS or UEFI settings')
    guide.locator('[data-help-outcome=solved]').click()
    expect(guide.locator('.help-success')).to_be_visible()
    guide.locator('[name=helpIssue]').fill('My Windows 11 laptop has no power')
    guide.get_by_role('button', name='Message INTA', exact=True).click()
    request = page.locator('#request-dialog')
    expect(request).to_be_visible()
    message = request.locator('[name=message]')
    expect(message).to_have_value(re.compile('My Windows 11 laptop has no power'))
    expect(message).not_to_have_value(re.compile('reported resolved|No bootable device|Protect your files'))
    assert not writes and not errors, (writes, errors)
    print(f'PASS {width}px: correct boot route, preservation step, no stale outcome in unsent request, no writes', flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=args.served_root))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as runtime:
            browser = runtime.chromium.launch(executable_path=args.browser, headless=True)
            for width, height in [(390, 844), (1440, 960)]:
                ctxt = browser.new_context(viewport={'width': width, 'height': height},
                                           has_touch=width < 500, reduced_motion='reduce', service_workers='block')
                check(ctxt.new_page(), f'http://127.0.0.1:{server.server_port}/', width)
                ctxt.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
