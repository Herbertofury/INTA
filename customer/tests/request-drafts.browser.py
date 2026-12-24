"""Same-tab request drafts: service, Feedback and website project. Loopback, synthetic data, never submit.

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


HELP = '  SYN-DRAFT-A: please help with the office printer.  '
FEEDBACK = 'SYN-DRAFT-B: I like the new navigation.'
PROJECT = 'SYN-DRAFT-C: please discuss a portfolio website.'
GUIDE = 'SYN-DRAFT-D: my Brother HL-L2350DW printer is offline.'
SCHEDULE = '.hero-actions [data-action=schedule]'
COMMENT = 'footer [data-action=feedback]'
DESIGN = '#view-web-design [data-action=request-web-design]'


def check(page, origin, touch):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def intercept(route):
        req = route.request
        if req.method != 'GET' or not req.url.startswith(origin) or '/api/requests' in req.url or 'SYN-DRAFT-' in req.url:
            errors.append('Unexpected request')
            return route.abort()
        route.continue_()

    def act(selector):
        control = page.locator(selector).first
        expect(control).to_be_visible()
        control.tap() if touch else control.press('Enter')

    page.route('**/*', intercept)
    page.goto(origin)
    dialog = page.locator('#request-dialog')
    message = dialog.locator('#request-message')
    service = dialog.locator('#request-service')
    picker = dialog.locator('#request-service-search')
    consent = dialog.locator('[name=consent]')

    def close():
        expect(consent).not_to_be_checked()
        page.keyboard.press('Escape')
        expect(dialog).to_be_hidden()

    def check_draft(kind, text):
        expect(dialog).to_be_visible()
        expect(message).to_be_visible()
        expect(message).to_have_value(text)
        expect(service).to_have_value(kind)
        expect(picker).to_have_value(service.locator('option:checked').inner_text())
        expect(consent).not_to_be_checked()

    def choose(query):
        picker.fill(query)
        expect(dialog.locator('[role=option]').first).to_be_visible()
        if touch:
            dialog.locator('[role=option]').first.tap()
        else:
            picker.press('ArrowDown')
            picker.press('Enter')

    def contact(saved):
        fields = {'name': 'Synthetic visitor', 'email': 'visitor@example.invalid',
                  'phone': '202-555-0147', 'contact': 'phone', 'time': 'afternoon'}
        for key, value in fields.items():
            default = {'contact': 'email', 'time': 'anytime'}.get(key, '')
            expect(dialog.locator('#request-' + key)).to_have_value(value if saved else default)

    act(SCHEDULE)
    check_draft('windows', '')
    message.fill(HELP)
    choose('Printers')
    check_draft('printer', HELP)
    act('#request-next')
    dialog.locator('#request-name').fill('Synthetic visitor')
    dialog.locator('#request-email').fill('visitor@example.invalid')
    dialog.locator('#request-phone').fill('202-555-0147')
    dialog.locator('#request-contact').select_option('phone')
    dialog.locator('#request-time').select_option('afternoon')
    act('#request-next')
    expect(dialog.locator('#request-review')).to_contain_text('SYN-DRAFT-A')
    expect(consent).not_to_be_checked()
    act('#request-back')
    contact(True)
    close()
    act(SCHEDULE)
    expect(dialog.locator('#request-step-label')).to_have_text('Step 2 of 3')
    contact(True)
    close()

    act(COMMENT)
    check_draft('feedback', '')
    expect(dialog.locator('#request-review')).to_be_empty()
    message.fill(FEEDBACK)
    act('#request-next')
    contact(False)
    act('#request-back')
    close()
    act(COMMENT)
    check_draft('feedback', FEEDBACK)
    close()
    act(SCHEDULE)
    contact(True)
    act('#request-back')
    check_draft('printer', HELP)
    close()
    print('PASS', page.viewport_size['width'], 'Back, Escape, same-purpose edits, independent contact fields', flush=True)

    act('.home-design-link')
    act(DESIGN)
    check_draft('web-design', '')
    message.fill(PROJECT)
    close()
    act(DESIGN)
    check_draft('web-design', PROJECT)
    choose('Feedback')
    check_draft('feedback', FEEDBACK)
    choose('Printers')
    check_draft('printer', HELP)
    close()
    act(DESIGN)
    check_draft('web-design', PROJECT)
    close()
    print('PASS', page.viewport_size['width'], 'project, feedback and service via real picker', flush=True)

    act('a.brand[href="#home"]')
    act(SCHEDULE)
    check_draft('printer', HELP)
    earlier = HELP + 'a' * (3000 - len(HELP))
    message.fill(earlier)
    close()
    act(COMMENT)
    check_draft('feedback', FEEDBACK)
    close()
    page.locator('#home-problem-text').fill(GUIDE)
    act('#home-problem button')
    act('#help-dialog [data-help-action=schedule]')
    expect(dialog).to_be_visible()
    guided = message.input_value()
    assert 'HL-L2350DW' in guided and 'SYN-DRAFT-B' not in guided and 'SYN-DRAFT-C' not in guided
    old = dialog.locator('#previous-request-draft textarea')
    expect(old).to_have_value(earlier)
    close()
    act(COMMENT)
    check_draft('feedback', FEEDBACK)
    expect(old).to_have_count(0)
    close()
    act(SCHEDULE)
    check_draft('printer', guided)
    expect(old).to_have_value(earlier)
    close()
    assert not page.evaluate("""() => [localStorage, sessionStorage].some(storage =>
        Object.keys(storage).some(key => storage.getItem(key).includes('SYN-DRAFT-')))""")
    assert 'SYN-DRAFT-' not in page.url
    page.reload()
    act(SCHEDULE)
    check_draft('windows', '')
    expect(old).to_have_count(0)
    close()
    act(COMMENT)
    check_draft('feedback', '')
    close()
    assert not errors, errors
    print('PASS', page.viewport_size['width'], 'guided handoff, earlier notes, no storage or submission, fresh reload', flush=True)


def check_owner(page, origin, touch):
    """Local session responses only, including the delayed first response."""
    errors, held = [], []
    identity = 'pending'
    page.on('pageerror', lambda error: errors.append(str(error)))

    def intercept(route):
        req = route.request
        if req.method != 'GET' or not req.url.startswith(origin) or 'SYN-DRAFT-' in req.url:
            errors.append('Unexpected request')
            return route.abort()
        if req.url.endswith('/api/config'):
            return route.fulfill(json={'apiVersion': 1, 'booking': {'available': True},
                                       'account': {'privateFiles': False, 'externalProviders': []}})
        if req.url.endswith('/api/session'):
            if identity == 'pending':
                held.append(route)
                return
            if identity == 'outage':
                return route.fulfill(status=503)
            if identity == 'guest':
                return route.fulfill(json={'authenticated': False, 'signInUrl': '#account'})
            return route.fulfill(json={'authenticated': True, 'user': {
                'id': identity, 'name': identity, 'email': identity + '@example.invalid',
            }})
        if req.url.endswith('/api/requests'):
            return route.fulfill(json={'requests': []})
        if req.url.endswith('/api/profile'):
            return route.fulfill(json={'ready': True})
        route.continue_()

    def act(selector):
        control = page.locator(selector).first
        expect(control).to_be_visible()
        control.tap() if touch else control.press('Enter')

    def refresh(user):
        nonlocal identity
        identity = user
        act('a.account-link')
        title = {'guest': 'Your help, all together.', 'outage': 'A little space for you.'}
        expect(page.locator('#account-title')).to_have_text(title.get(user, f'Welcome, {user}.'))
        act('a.brand[href="#home"]')

    def close():
        expect(dialog.locator('[name=consent]')).not_to_be_checked()
        page.keyboard.press('Escape')
        expect(dialog).to_be_hidden()

    def drafts(help_text, feedback_text):
        for action, text in ((SCHEDULE, help_text), (COMMENT, feedback_text)):
            act(action)
            expect(message).to_have_value(text)
            close()

    page.route('**/*', intercept)
    page.goto(origin)
    dialog = page.locator('#request-dialog')
    message = dialog.locator('#request-message')
    email = dialog.locator('#request-email')
    with page.expect_request('**/api/session'):
        act(SCHEDULE)
    message.fill(HELP)
    assert len(held) == 1
    held.pop().fulfill(json={'authenticated': False, 'signInUrl': '#account'})
    expect(dialog.locator('#request-route-note')).to_contain_text('sign in')
    expect(message).to_have_value(HELP)
    close()
    refresh('A')
    act(SCHEDULE)
    message.fill(HELP)
    act('#request-next')
    expect(email).to_have_value('A@example.invalid')
    email.fill('edited@example.invalid')
    act('#request-back')
    close()
    act(COMMENT)
    message.fill(FEEDBACK)
    close()
    for user in ('A', 'outage', 'A'):
        refresh(user)
        drafts(HELP, FEEDBACK)
        act(SCHEDULE)
        expect(email).to_have_value('edited@example.invalid')
        close()
    print('PASS', page.viewport_size['width'], 'initial guest, same owner, transient failure and retry', flush=True)

    refresh('guest')
    expect(message).to_have_value('')
    expect(email).to_have_value('')
    drafts('', '')
    refresh('B')
    act(SCHEDULE)
    expect(message).to_have_value('')
    expect(email).to_have_value('B@example.invalid')
    message.fill(PROJECT)
    close()
    act(COMMENT)
    message.fill(FEEDBACK)
    close()
    refresh('C')
    expect(message).to_have_value('')
    expect(email).to_have_value('')
    drafts('', '')
    expect(email).to_have_value('C@example.invalid')
    print('PASS', page.viewport_size['width'], 'A to guest to B, then direct account switch, prior drafts cleared', flush=True)

    act(COMMENT)
    message.fill(FEEDBACK)
    close()
    identity = 'pending'
    with page.expect_request('**/api/session'):
        act('a.account-link')
    act(COMMENT)
    expect(message).to_have_value(FEEDBACK)
    act('#request-next')
    expect(email).to_have_value('C@example.invalid')
    held.pop().fulfill(json={'authenticated': True, 'user': {
        'id': 'D', 'name': 'D', 'email': 'D@example.invalid',
    }})
    expect(page.locator('#account-title')).to_have_text('Welcome, D.')
    expect(message).to_be_visible()
    expect(message).to_have_value('')
    expect(message).to_be_focused()
    expect(email).to_have_value('D@example.invalid')
    expect(dialog.locator('#request-service')).to_have_value('feedback')
    expect(dialog.locator('#request-review')).to_be_empty()
    close()
    print('PASS', page.viewport_size['width'], 'delayed account change clears the visible draft in place', flush=True)
    assert not errors, errors


def check_pending_save(page, origin, status):
    """Intercept a synthetic save locally; never let an old account's response reach the new UI."""
    sessions, saves, errors = [], [], []
    identity = 'A'
    page.on('pageerror', lambda error: errors.append(str(error)))

    def user(who):
        return {'authenticated': True, 'csrfToken': 'synthetic-csrf',
                'user': {'id': who, 'name': who, 'email': who + '@example.invalid'}}

    def intercept(route):
        req = route.request
        if not req.url.startswith(origin):
            errors.append('Unexpected remote request')
            return route.abort()
        if req.method == 'POST' and req.url.endswith('/api/requests'):
            assert req.post_data_json['message'] == HELP
            saves.append(route)
            return
        if req.method != 'GET':
            errors.append('Unexpected method')
            return route.abort()
        if req.url.endswith('/api/config'):
            return route.fulfill(json={'apiVersion': 1, 'booking': {'available': True},
                                       'account': {'privateFiles': False, 'externalProviders': []}})
        if req.url.endswith('/api/session'):
            if identity == 'pending':
                sessions.append(route)
                return
            return route.fulfill(json=user(identity))
        if req.url.endswith('/api/requests'):
            return route.fulfill(json={'requests': []})
        if req.url.endswith('/api/profile'):
            return route.fulfill(json={'ready': True})
        if '/api/' in req.url:
            return route.fulfill(status=404,json={})
        return route.continue_()

    def act(selector):
        page.locator(selector).first.press('Enter')

    page.route('**/*', intercept)
    page.goto(origin)
    act('a.account-link')
    expect(page.locator('#account-title')).to_have_text('Welcome, A.')
    act('a.brand[href="#home"]')
    identity = 'pending'
    with page.expect_request('**/api/session'):
        act('a.account-link')
    assert len(sessions) == 1
    act(COMMENT)
    dialog = page.locator('#request-dialog')
    message = dialog.locator('#request-message')
    message.fill(HELP)
    act('#request-next')
    expect(dialog.locator('#request-email')).to_have_value('A@example.invalid')
    act('#request-next')
    dialog.locator('[name=consent]').check()
    with page.expect_request(lambda req: req.method == 'POST' and req.url.endswith('/api/requests')):
        act('#request-submit')
    assert len(saves) == 1
    sessions.pop().fulfill(json=user('B'))
    expect(page.locator('#account-title')).to_have_text('Welcome, B.')
    expect(message).to_be_visible()
    expect(message).to_have_value('')
    expect(dialog.locator('#request-email')).to_have_value('B@example.invalid')
    expect(dialog.locator('[name=consent]')).not_to_be_checked()
    message.fill(FEEDBACK)
    old = saves.pop()
    with page.expect_response(lambda response: response.url == old.request.url and response.request.method == 'POST'):
        old.fulfill(status=status,json=({'request': {'reference': 'SYN-DRAFT-A-OLD-RECEIPT'}} if status == 201 else
                                       {'error': {'message': 'SYN-DRAFT-A-OLD-ERROR'}}))
    page.wait_for_load_state('networkidle')
    expect(message).to_be_visible()
    expect(message).to_have_value(FEEDBACK)
    expect(dialog.locator('#request-success')).to_be_hidden()
    expect(dialog.locator('#form-error')).to_be_hidden()
    assert 'SYN-DRAFT-A-OLD' not in dialog.inner_text()
    expect(dialog.locator('[name=consent]')).not_to_be_checked()
    expect(dialog.locator('#request-next')).to_be_enabled()
    assert not errors, errors
    print('PASS synthetic prior-account save response ignored:', status, flush=True)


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
            for width, height, touch in ((390, 844, True), (1280, 900, False)):
                context = browser.new_context(viewport={'width': width, 'height': height},
                                              has_touch=touch, service_workers='block')
                check(context.new_page(), f'http://127.0.0.1:{server.server_port}/', touch)
                context.close()
                owner = browser.new_context(viewport={'width': width, 'height': height},
                                            has_touch=touch, service_workers='block')
                check_owner(owner.new_page(), f'http://127.0.0.1:{server.server_port}/', touch)
                owner.close()
            for status in (201, 500):
                with browser.new_context(viewport={'width': 1280, 'height': 900}, service_workers='block') as pending:
                    check_pending_save(pending.new_page(), f'http://127.0.0.1:{server.server_port}/', status)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
