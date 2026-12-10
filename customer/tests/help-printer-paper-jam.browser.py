"""Verify printer paper-jam guidance and private draft handoff."""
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
    issue = 'My Brother HL-L2350DW says paper jam but no paper is visible'
    page.locator('#home-problem-text').fill(issue)
    page.locator('#home-problem button').click()
    expect(guide).to_be_visible()
    expect(guide.locator('#help-guide-title')).to_have_text('Check the printer’s jam warning first.')
    expect(guide.locator('.help-current')).to_contain_text('Do not probe for it')
    expect(guide.locator('.help-tools h4')).to_have_text('Official printer support')
    expect(guide.locator('.help-tools a').first).to_have_attribute('href',
        'https://support.brother.com/g/s/id/htmldoc/printer/cv_hll2310d/use/html/GUID-ACEEC26B-103A-45C3-8C5C-24DE95E37B7D_122.html')
    guide.locator('[data-help-step="1"]').click()
    expect(guide.locator('.help-current')).to_contain_text('built-in test page')
    guide.locator('[data-help-outcome="solved"]').click()
    expect(guide.locator('.help-success')).to_be_visible()
    guide.locator('[name=helpIssue]').fill('My Brother HL-L2350DW is offline on Windows 11')
    control = guide.locator('.help-contact [data-help-action="schedule"]')
    control.tap() if touch else control.click()
    expect(request).to_be_visible()
    draft = request.locator('[name=message]').input_value()
    assert 'is offline' in draft and 'reported resolved' not in draft and 'Checks:' not in draft, draft
    assert not writes and not errors, (writes, errors)
    print(f'PASS {width}px: jam warning, official model manual, clean handoff', flush=True)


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
