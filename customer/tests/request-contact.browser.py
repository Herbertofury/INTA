"""Home request contact validation. Loopback, synthetic data, never submit.

Run with --browser /path/to/chromium --served-root site/customer.
"""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


MESSAGE = 'A synthetic office needs help with a draft document.'
EMAIL = 'office.qa+help@example.invalid'


def check(page, origin, touch):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def route(intercept):
        req = intercept.request
        if req.method != 'GET' or not req.url.startswith(origin) or '/api/requests' in req.url:
            errors.append('Unexpected request')
            return intercept.abort()
        intercept.continue_()

    def act(selector):
        control = page.locator(selector)
        control.tap() if touch else control.click()

    page.route('**/*', route)
    page.goto(origin)
    act('.hero-actions [data-action=schedule]')
    dialog = page.locator('#request-dialog')
    expect(dialog).to_be_visible()
    message = dialog.locator('#request-message')
    message.fill(MESSAGE)
    act('#request-next')

    name = dialog.get_by_role('textbox', name='Your name')
    expect(name).to_be_focused()
    expect(name).to_be_in_viewport(ratio=1)
    name.fill('Synthetic visitor')
    email = dialog.get_by_role('textbox', name='Email')
    phone = dialog.get_by_role('textbox', name='Phone')
    contact = dialog.get_by_role('combobox', name='Contact me by')
    preferred = dialog.locator('#request-time')
    preferred.select_option('afternoon')
    error = dialog.locator('#form-error')
    review = dialog.locator('#request-review')
    consent = dialog.locator('[name=consent]')
    expect(error).to_have_attribute('role', 'alert')

    # A plain email and the chosen options must fit beside the native date control.
    act('label[for=request-email]')
    expect(email).to_be_focused()
    page.keyboard.type('alex@example.invalid')
    contact.select_option('phone')
    clipped = dialog.locator('.form-grid').evaluate("""async grid => {
      await document.fonts.ready;
      const ctx = document.createElement('canvas').getContext('2d');
      return [...grid.querySelectorAll('input, select')].filter(el => {
        const label = el.labels[0];
        if (el.scrollWidth > el.clientWidth || label.scrollWidth > label.clientWidth) return true;
        if (!el.selectedOptions) return false;
        const style = getComputedStyle(el);
        ctx.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
        const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return ctx.measureText(el.selectedOptions[0].text).width > room;
      }).map(el => el.id);
    }""")
    assert not clipped, (page.viewport_size, clipped)
    assert dialog.evaluate('d => d.scrollWidth <= d.clientWidth')
    contact.select_option('email')
    if page.viewport_size == {'width': 390, 'height': 844}:
        expect(dialog.locator('.dialog-top [data-close-dialog]')).to_be_in_viewport(ratio=1)
        expect(dialog.locator('#request-next')).to_be_in_viewport(ratio=1)
    # Empty label space must not squeeze both companion controls out of short dialogs.
    act('label[for=request-phone]')
    expect(phone).to_be_focused()
    page.keyboard.press('Tab')
    expect(contact).to_be_focused()
    actor = dialog.locator('.companion-actor')
    expect(actor).to_be_visible()
    expect(actor).to_have_attribute('data-frame-visible', 'true')
    act('.companion-menu-toggle')
    expect(dialog.locator('.companion-menu-toggle')).to_have_attribute('aria-expanded', 'true')
    page.keyboard.press('Escape')
    act('.companion-actor')
    expect(dialog.locator('.companion-bubble')).to_have_attribute('data-expanded', 'true')
    act('.companion-bubble-close')
    expect(consent).not_to_be_checked()
    print('PASS', page.viewport_size, 'readable contact, label, actor and More', flush=True)

    def rejected(field, text):
        act('#request-next')
        expect(dialog.locator('#request-step-label')).to_have_text('Step 2 of 3')
        expect(review).to_be_hidden()
        expect(error).to_be_visible()
        expect(error).to_contain_text(text)
        expect(field).to_be_focused()
        expect(field).to_be_in_viewport()
        expect(consent).not_to_be_checked()

    def accepted(value, method):
        expect(error).to_be_hidden()
        act('#request-next')
        expect(review).to_be_visible()
        expect(review.locator('dt').first).to_be_in_viewport(ratio=1)
        if review.evaluate('el => el === document.activeElement'):
            page.keyboard.press('Tab')
        expect(consent).to_be_focused()
        expect(consent).to_be_in_viewport(ratio=1)
        expect(review).to_contain_text(value if method == 'phone' else EMAIL)
        expect(review).to_contain_text(MESSAGE)
        expect(review).to_contain_text('afternoon')
        expect(dialog.locator('#request-route-note')).to_contain_text('You choose when to send.')
        expect(consent).not_to_be_checked()
        act('#request-back')
        expect(name).to_have_value('Synthetic visitor')
        expect(email).to_have_value(EMAIL)
        expect(phone).to_have_value(value)
        expect(contact).to_have_value(method)
        expect(preferred).to_have_value('afternoon')
        expect(message).to_have_value(MESSAGE)

    # Chromium's native email control permits this, but INTA needs a dotted domain.
    email.fill('office.qa@invalid')
    rejected(email, 'complete email address')
    email.fill(EMAIL)
    accepted('', 'email')
    print('PASS', page.viewport_size['width'], 'incomplete domain, alert, focus, correction, review and Back', flush=True)

    contact.select_option('phone')
    rejected(phone, 'phone number for your callback')
    for invalid in ['555-01 x234', '202-555-0147 ext.', '202-555-0147 text42']:
        phone.fill(invalid)
        expect(error).to_be_hidden()
        rejected(phone, 'seven digits')
        expect(phone).to_have_value(invalid)
    for value in ['+1 (202) 555-0147', '202.555.0147 x42', '+1 (202) 555-0147 ext. 0042', '202-555-0147 EXT 42']:
        phone.fill(value)
        accepted(value, 'phone')
    contact.select_option('email')
    phone.fill('202-555-0147x123')
    accepted('202-555-0147x123', 'email')
    phone.fill('')
    accepted('', 'email')
    assert not errors, errors
    print('PASS', page.viewport_size['width'], 'callback extensions, invalid and missing base, optional phone, no submission', flush=True)

    # Back must return to an editable control, not the now-hidden Back button.
    back = dialog.locator('#request-back')
    expect(name).to_be_focused()
    expect(name).to_be_in_viewport()
    expect(name).to_have_attribute('autocomplete', 'name')
    page.keyboard.press('ControlOrMeta+a')
    page.keyboard.type('Revised visitor')
    page.keyboard.press('Tab')
    expect(email).to_be_focused()
    expect(email).to_have_attribute('autocomplete', 'email')
    back.tap() if touch else back.press('Enter')

    choice = dialog.get_by_role('combobox', name='What can we help with?')
    expect(choice).to_be_focused()
    expect(choice).to_be_in_viewport()
    expect(choice).to_have_attribute('aria-expanded', 'false')
    page.keyboard.type('Printers')
    expect(choice).to_have_attribute('aria-expanded', 'true')
    page.keyboard.press('Escape')
    expect(choice).to_be_focused()
    expect(choice).to_have_value('Computers & Windows')
    page.keyboard.press('ControlOrMeta+a')
    page.keyboard.type('Printers')
    if touch:
        dialog.get_by_role('option', name='Printers & scanners').tap()
    else:
        page.keyboard.press('ArrowDown')
        page.keyboard.press('Enter')
    expect(choice).to_have_value('Printers & scanners')
    expect(message).to_have_value(MESSAGE)
    act('#request-next')
    expect(preferred).to_have_value('afternoon')
    act('#request-next')
    expect(review).to_contain_text('Printers & scanners')
    expect(review).to_contain_text('Revised visitor')
    expect(review).to_contain_text(EMAIL)
    expect(consent).not_to_be_checked()
    back.tap() if touch else back.press('Space')
    expect(name).to_be_focused()
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    assert not errors, errors
    print('PASS', page.viewport_size['width'], 'editable Back targets, Tab, picker, Escape and revised review', flush=True)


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
            for width, height, touch in ((320, 376, True), (320, 568, True), (390, 844, True),
                                         (568, 320, True), (1280, 900, False)):
                context = browser.new_context(viewport={'width': width, 'height': height},
                                              has_touch=touch, service_workers='block')
                check(context.new_page(), f'http://127.0.0.1:{server.server_port}/', touch)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
