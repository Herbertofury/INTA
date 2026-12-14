"""Classic in a dense request: navigate Back with actor and More still reachable.

Run with --browser /path/to/chromium --served-root site/customer. No external requests or submissions.
"""
import argparse
import functools
import re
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

    def available(*controls):
        # Measure after the same modal scroll/reflow that precedes a real tap.
        page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
        for control in controls:
            hit = control.evaluate("""el => {
              const b = el.getBoundingClientRect();
              const target = document.elementFromPoint(b.left+b.width/2, b.top+b.height/2);
              return el.contains(target) ? null : [el.id || el.className, target?.id || target?.className];
            }""")
            assert hit is None, (page.viewport_size, hit)

    page.route('**/*', intercept)
    page.goto(origin)
    actor = page.locator('.companion-actor')
    more = page.locator('.companion-menu-toggle')
    dialog = page.locator('#request-dialog')
    back = dialog.locator('#request-back')
    next_step = dialog.locator('#request-next')
    consent = dialog.locator('[name=consent]')
    expect(actor).to_have_attribute('data-frame-visible', 'true')
    expect(page.locator('.page-companion')).to_have_attribute('data-follow-style', 'classic')
    original = actor.bounding_box()['width']
    button_size = more.bounding_box()['width']

    def exercise_companion():
        available(actor, more)
        bounds = actor.bounding_box()
        assert min(bounds['width'], bounds['height']) >= 24
        assert more.bounding_box()['width'] == button_size
        activate(more)
        expect(more).to_have_attribute('aria-expanded', 'true')
        page.keyboard.press('Escape')
        expect(more).to_be_focused()
        page.keyboard.press('Tab')
        expect(actor).to_be_focused()
        page.keyboard.press('Enter')
        bubble = page.locator('.companion-bubble')
        expect(bubble).to_have_attribute('data-expanded', 'true')
        page.keyboard.press('Escape')
        expect(bubble).to_be_hidden()
        expect(actor).to_be_focused()
        available(actor, more)
        activate(actor)
        expect(bubble).to_have_attribute('data-expanded', 'true')
        activate(page.locator('.companion-bubble-close'))
        available(actor, more)

    def short_view(scroll_top):
        # A short portrait issue or landscape contact leaves only an edge beside the form.
        page.mouse.move(137, 169)
        page.mouse.wheel(0, scroll_top - dialog.evaluate('d => d.scrollTop'))
        page.wait_for_function("y => Math.abs(document.querySelector('#request-dialog').scrollTop-y)<2",
                               arg=scroll_top)
        exercise_companion()
        expect(consent).not_to_be_checked()
        page.keyboard.press('Escape')
        expect(dialog).to_be_hidden()
        expect(actor).to_be_visible()
        assert actor.bounding_box()['width'] == original
        assert not errors, errors
        print('PASS', page.viewport_size, 'dense actor tap and keyboard, full More, return', flush=True)

    activate(page.locator('.hero-actions [data-action=schedule]'))
    message = 'Synthetic request: please help with the office printer.'
    dialog.locator('#request-message').fill(message)
    if page.viewport_size['height'] == 376:
        return short_view(275)
    activate(next_step)
    dialog.locator('#request-name').fill('Preview Visitor')
    email = dialog.locator('#request-email')
    email.fill('visitor@example.invalid')
    if page.viewport_size['height'] == 320:
        return short_view(225)
    back.scroll_into_view_if_needed()
    available(back, next_step, actor, more)
    activate(back)
    expect(dialog.locator('#request-message')).to_have_value(message)
    expect(consent).not_to_be_checked()
    exercise_companion()
    next_step.scroll_into_view_if_needed()
    available(next_step, actor, more)
    activate(next_step)
    expect(email).to_have_value('visitor@example.invalid')
    back.press('Space')
    expect(dialog.locator('#request-message')).to_have_value(message)
    activate(next_step)
    activate(next_step)
    expect(dialog.locator('#request-review')).to_contain_text(message)
    back.scroll_into_view_if_needed()
    available(back, actor, more)
    activate(back)
    expect(email).to_have_value('visitor@example.invalid')
    expect(consent).not_to_be_checked()
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    expect(actor).to_be_visible()
    assert actor.bounding_box()['width'] == original
    available(actor, more)
    if page.viewport_size['width'] == 320:
        page.locator('#home-problem-text').fill('My Brother printer is offline')
        activate(page.locator('#home-problem button'))
        guide = page.locator('#help-dialog')
        guide.locator('[name=helpConnection]').select_option('usb')
        still = guide.locator('[data-help-outcome=still]')
        still.scroll_into_view_if_needed()
        available(still)
        activate(still)
        activate(guide.locator('.help-contact [data-help-action=message]'))
        expect(dialog.locator('#request-message')).to_have_value(re.compile('Connection: usb'))
        expect(consent).not_to_be_checked()
        page.keyboard.press('Escape')
        expect(dialog).to_be_hidden()
    assert not errors, errors
    print('PASS', page.viewport_size, 'Back, More/Escape, actor, keyboard, review and restored size', flush=True)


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
            for width, height, touch in ((320, 568, True), (320, 376, True), (568, 320, True),
                                         (390, 844, True), (768, 1024, True), (1280, 900, False)):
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
