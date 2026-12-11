"""Browser evidence for local FileVault guidance; no Apple account interaction."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(page, url, width):
    bad_requests = []
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def only_local_get(route):
        req = route.request
        if req.method == 'GET' and req.url.startswith(url) and '/api/' not in req.url:
            route.continue_()
        else:
            bad_requests.append((req.method, req.url))
            route.abort()

    page.route('**/*', only_local_get)
    page.goto(url)
    page.locator('#home-problem-text').fill('My MacBook asks for a FileVault recovery key at login.')
    page.locator('#home-problem button').click()
    guide = page.locator('#help-dialog')
    expect(guide.locator('#help-guide-title')).to_have_text('Check the FileVault recovery prompt.')
    expect(guide.locator('.help-first li')).to_have_count(3)
    expect(guide.locator('.help-first')).to_contain_text('Do not erase')
    apple = guide.get_by_role('link', name=re.compile('Apple’s official Mac login and FileVault'))
    expect(apple).to_have_attribute('href', 'https://support.apple.com/en-us/102633')
    expect(guide.locator('.help-current')).to_contain_text('Never paste a key')
    guide.locator('[data-help-step="1"]').click()
    expect(guide.locator('.help-current')).to_contain_text('Tahoe 26 or later')
    guide.get_by_role('button', name='That fixed it').click()
    expect(guide.locator('.help-success')).to_be_visible()

    bad_requests.clear()
    guide.locator('[name=helpIssue]').fill('My Mac storage drive is nearly full.')
    guide.locator('#help-root').get_by_role('button', name='Message INTA', exact=True).click()
    request = page.locator('#request-dialog')
    expect(request).to_be_visible()
    draft = request.locator('[name=message]')
    expect(draft).to_have_value(re.compile('Mac storage drive is nearly full'))
    assert 'reported resolved' not in draft.input_value()
    assert 'Check the recovery options already available' not in draft.input_value()
    assert not [r for r in bad_requests if r[0] != 'GET' or not r[1].startswith(url)], bad_requests
    assert not errors, errors
    print(f'PASS {width}px: FileVault exact link, preserve-drive guidance, unsent draft drops stale results', flush=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--browser', required=True)
    p.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    args = p.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser)
            for w, h in [(1440, 960), (390, 844)]:
                page = browser.new_page(viewport={'width':w,'height':h}, has_touch=w==390, reduced_motion='reduce')
                check(page, f'http://127.0.0.1:{server.server_port}/', w)
                page.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
