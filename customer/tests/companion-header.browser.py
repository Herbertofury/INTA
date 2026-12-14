"""After a scrolled request, header links, Classic's actor and More must all receive real input.

Run with --browser /path/to/chromium --served-root site/customer. No external requests or submissions.
"""
import argparse
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading

from playwright.sync_api import expect, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(page, origin, touch):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def intercept(route):
        request = route.request
        if request.method != 'GET' or not request.url.startswith(origin) or '/api/requests' in request.url:
            errors.append('Unexpected request')
            return route.abort()
        if request.url.endswith('/api/config'):
            return route.fulfill(status=404)
        route.continue_()

    def activate(control):
        (control.tap if touch else control.click)()

    def check_targets():
        blocked = page.evaluate("""async () => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const selector = '.site-header a[href], .site-header button, .companion-actor, .companion-menu-toggle';
          return [...document.querySelectorAll(selector)].filter(el => {
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height || r.left < 0 || r.right > innerWidth) return false;
            return !el.contains(document.elementFromPoint(r.left + r.width/2, r.top + r.height/2));
          }).map(el => el.className || el.textContent.trim());
        }""")
        assert not blocked, (page.viewport_size, blocked)

    page.route('**/*', intercept)
    page.goto(origin)
    actor = page.locator('.companion-actor')
    more = page.locator('.companion-menu-toggle')
    hero = page.locator('.hero-actions [data-action=schedule]')
    dialog = page.locator('#request-dialog')
    expect(actor).to_have_attribute('data-frame-visible', 'true')

    # A real focus visit beside this button parks the actor near the top of the viewport.
    maximum = page.evaluate('document.scrollingElement.scrollHeight - innerHeight')
    delta = min(maximum, round(hero.bounding_box()['y']) - 37)
    assert delta > 0
    page.mouse.wheel(0, delta)
    page.wait_for_function('y => Math.abs(scrollY - y) < 2', arg=delta)
    activate(hero)
    expect(dialog).to_be_visible()
    expect(dialog.locator('[name=consent]')).not_to_be_checked()
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    page.mouse.wheel(0, -delta - 20)
    page.wait_for_function('() => scrollY === 0')
    check_targets()

    activate(more)
    expect(more).to_have_attribute('aria-expanded', 'true')
    page.keyboard.press('Escape')
    expect(more).to_have_attribute('aria-expanded', 'false')
    expect(more).to_be_focused()
    activate(actor)
    expect(page.locator('.companion-bubble')).to_be_visible()
    actor.press('Escape')
    expect(page.locator('.companion-bubble')).to_be_hidden()
    check_targets()

    activate(page.locator('a.account-link'))
    expect(page.locator('#view-account')).to_be_visible()
    activate(page.locator('.site-header a.brand'))
    expect(page.locator('#view-home')).to_be_visible()
    assert not errors, errors
    print('PASS', page.viewport_size, 'request, scroll, header hits, More, actor, Escape, account and home', flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, required=True)
    args = parser.parse_args()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser)
            for width, height, touch in ((390, 844, True), (320, 568, True), (1280, 720, False)):
                context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch,
                                              service_workers='block')
                check(context.new_page(), f'http://127.0.0.1:{server.server_port}/', touch)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
