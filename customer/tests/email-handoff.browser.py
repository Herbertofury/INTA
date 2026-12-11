"""Exercise the offline support wizard without opening a mail client."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(page, url, width):
    writes = []
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def fake_offline(route):
        request = route.request
        if request.method != 'GET':
            writes.append((request.method, request.url))
        if request.method == 'GET' and request.url.startswith(url) and '/api/' not in request.url:
            route.continue_()
        else:
            route.abort()

    page.route('**/*', fake_offline)
    page.add_init_script("""Object.defineProperty(navigator, 'clipboard', {
      value: {writeText: async () => {throw new Error('Clipboard denied fixture');}}
    })""")
    page.goto(url)
    page.locator('.hero-actions [data-action=schedule]').click()
    dialog = page.locator('#request-dialog')
    notes = 'Printer jams on page two. 🖨️\n\nPhoto label: A&B #2 — café'
    dialog.locator('[name=message]').fill(notes)
    dialog.locator('#request-next').click()
    dialog.locator('[name=name]').fill('Zoë Sample')
    dialog.locator('[name=email]').fill('sample@example.invalid')
    dialog.locator('#request-next').click()
    dialog.get_by_role('checkbox').check()
    dialog.get_by_role('button', name='Prepare email request').click()
    expect(dialog.get_by_text('Nothing has been sent or booked yet.', exact=False)).to_be_visible()
    href = dialog.get_by_role('link', name='Open email app').get_attribute('href')
    parsed = urlsplit(href)
    assert parsed.scheme == 'mailto' and parsed.path == 'herb@intacomputerservices.com', parsed
    assert '%0D%0A' in href and '%0A' not in href.replace('%0D%0A', ''), href
    headers = parse_qs(parsed.query)
    assert set(headers) == {'subject', 'body'}, headers.keys()
    body = headers['body'][0]
    assert notes.replace('\n', '\r\n') in body and 'Name: Zoë Sample' in body
    dialog.get_by_role('button', name='Copy request').click()
    manual = dialog.get_by_role('textbox', name='Select and copy your full request')
    expect(manual).to_have_value(body.replace('\r\n', '\n'))
    expect(manual).to_be_focused()
    dialog.get_by_role('button', name='Edit', exact=True).click()
    expect(dialog.locator('#request-review')).to_contain_text('Photo label: A&B #2')
    assert not writes and not errors, (writes, errors)
    print(f'PASS {width}px: unsent mailto exact CRLF and Unicode, full copy fallback, editable review')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=args.browser)
            for width, height in [(1440, 960), (390, 844)]:
                page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width == 390, reduced_motion='reduce')
                check(page, f'http://127.0.0.1:{server.server_port}/', width)
                page.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
