"""Check that canceling an app search never changes the Guided Help draft."""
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


def check(page, url, width, touch):
    foreign_or_write = []

    def local_read_only(route):
        if route.request.url.startswith(url) and route.request.method == 'GET':
            route.continue_()
        else:
            foreign_or_write.append((route.request.method, route.request.url))
            route.abort()

    page.route('**/*', local_read_only)
    page.goto(url)
    page.locator('#home-problem-text').fill('My application behaves differently at lunch')
    page.locator('#home-problem button').click()
    guide = page.locator('#help-dialog')
    app = guide.get_by_role('combobox', name='App name')
    native = guide.locator('[name=helpApp]')
    options = guide.get_by_role('listbox', name='App name')
    expect(app).to_be_visible()

    # Open by typing without a click, and cancel from an initially empty field.
    issue = guide.locator('[name=helpIssue]')
    tip = guide.locator('.help-issue-tip')
    issue.fill('It behaves differently at lunch')
    expect(tip).to_contain_text('Start with one example.')
    app.fill('Gmail')
    expect(tip).not_to_contain_text('Start with one example.')
    app.fill('Discard this first search')
    expect(options).to_be_visible()
    app.press('Escape')
    expect(app).to_have_value('')
    expect(native).to_have_value('')
    expect(guide).to_be_visible()
    expect(app).to_be_focused()
    expect(app).to_have_attribute('aria-expanded', 'false')
    app.fill('Gmail')
    app.press('Escape')
    expect(tip).to_contain_text('Start with one example.')
    issue.fill('My application behaves differently at lunch')

    app.fill('Microsoft Excel')
    app.press('ArrowDown')
    app.press('Enter')
    expect(app).to_have_value('Microsoft Excel')
    expect(native).to_have_value('Microsoft Excel')

    # Keep focus, the confirmed value, and the help dialog when canceling.
    app.tap() if touch else app.click()
    app.fill('Discard this second search')
    app.press('ArrowDown')
    expect(app).to_have_attribute('aria-activedescendant', re.compile('.+'))
    app.press('Escape')
    expect(app).to_have_value('Microsoft Excel')
    expect(native).to_have_value('Microsoft Excel')
    expect(app).not_to_have_attribute('aria-activedescendant', re.compile('.+'))
    expect(app).to_be_focused()
    expect(options).to_be_hidden()
    expect(guide).to_be_visible()

    foreign_or_write.clear()
    guide.locator('#help-root').get_by_role('button', name='Message INTA', exact=True).click()
    request = page.locator('#request-dialog')
    expect(request).to_be_visible()
    message = request.locator('[name=message]')
    expect(message).to_have_value(re.compile('App: Microsoft Excel'))
    assert 'Discard this' not in message.input_value()
    assert not foreign_or_write, foreign_or_write

    # A deliberate custom entry still commits and appears in the next draft.
    request.get_by_role('button', name='See all steps').click()
    app.fill('Confirmed custom editor')
    app.press('Enter')
    expect(native).to_have_value('Confirmed custom editor')
    app.fill('Accepted by leaving field')
    app.press('Tab')
    expect(native).to_have_value('Accepted by leaving field')
    app.fill('Cancel after tab')
    app.press('Escape')
    expect(native).to_have_value('Accepted by leaving field')
    guide.locator('#help-root').get_by_role('button', name='Request a time', exact=True).click()
    expect(request).to_be_visible()
    expect(message).to_have_value(re.compile('App: Accepted by leaving field'))
    assert 'Cancel after tab' not in message.input_value()
    print(f'PASS {width}px: Escape restores empty/known/custom app, keeps focus and dialog, drafts exclude canceled text', flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    service = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(args.served_root)))
    threading.Thread(target=service.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser)
            for width, height, touch in [(1440, 960, False), (390, 844, True)]:
                context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch, reduced_motion='reduce')
                check(context.new_page(), f'http://127.0.0.1:{service.server_port}/', width, touch)
                context.close()
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__ == '__main__':
    main()
