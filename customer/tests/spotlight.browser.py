"""Check the real customer Spotlight guide against a local source or Pages build."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(page, url):
    page.goto(url)
    page.locator('#home-problem-text').fill('On my Mac, Spotlight cannot find a file that opens in Finder')
    page.locator('#home-problem button').click()
    guide = page.locator('#help-dialog')
    expect(guide.get_by_role('heading', name='Open the file from its known folder')).to_be_visible()
    expect(guide.get_by_role('link', name='Apple Spotlight indexing and search').first).to_have_attribute(
        "href", "https://support.apple.com/en-us/102321"
    )
    guide.get_by_role('button', name='That fixed it').click()
    expect(guide.get_by_role('heading', name='Glad that helped.')).to_be_visible()
    guide.locator('[name=helpIssue]').fill('I deleted files on my Mac and cannot open them in Finder')
    guide.get_by_role('button', name='Find my next step').click()
    expect(guide.get_by_role('heading', name='Preserve the affected drive')).to_be_visible()
    expect(guide.get_by_role('heading', name='Glad that helped.')).to_have_count(0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    handler = partial(Handler, directory=str(args.served_root))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=args.browser, headless=True)
                for width, height in [(1440, 960), (390, 844)]:
                    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width == 390)
                    check(page, f'http://127.0.0.1:{server.server_port}/')
                    page.close()
                    print(f'PASS {width}px: existing file search vs actually deleted file; no stale success', flush=True)
                browser.close()
        finally:
            server.shutdown()


if __name__ == '__main__':
    main()
