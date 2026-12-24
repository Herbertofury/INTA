"""Exercise default Classic on the local static customer preview, without sending."""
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
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def local_only(route):
        if route.request.method == 'GET' and route.request.url.startswith(url):
            return route.continue_()
        errors.append(route.request.method + ' outside the static preview')
        route.abort()

    page.route('**/*', local_only)
    page.goto(url)
    page.wait_for_load_state('networkidle')

    def activate(selector):
        control = page.locator(selector)
        control.tap() if touch else control.click()

    def unobstructed(selector):
        control = page.locator(selector)
        control.scroll_into_view_if_needed()
        # The companion reflows on the next animation frame after modal scroll.
        page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
        hit = control.evaluate('''node => {
            const rect = node.getBoundingClientRect();
            const top = document.elementFromPoint(rect.x+rect.width/2, rect.y+rect.height/2);
            return node.contains(top) ? null : top?.outerHTML.slice(0,100) || 'off screen';
        }''')
        assert hit is None, (width, selector, hit)

    actor = '.page-companion .companion-actor'
    more = '.page-companion .companion-menu-toggle'
    expect(page.locator('.page-companion')).to_have_attribute('data-follow-style', 'classic')
    expect(page.locator(actor)).to_be_visible()
    original_size = page.locator(actor).bounding_box()['width']
    page.locator('#home-problem-text').fill('My Brother printer is offline')
    activate('#home-problem button')
    expect(page.locator('#help-dialog')).to_be_visible()
    page.locator('[name=helpConnection]').select_option('usb')
    unobstructed('[data-help-outcome=still]')
    activate('[data-help-outcome=still]')
    activate('.help-contact [data-help-action=message]')
    expect(page.locator('#request-dialog')).to_be_visible()
    message = page.locator('#request-message').input_value()
    assert 'Connection: usb' in message and 'tried; issue remains' in message
    link = page.locator('#request-issue-tip a').get_attribute('href')
    assert link.startswith('https://support.brother.com/'), link

    # No forced clicks, dismissed hints or disabled mascot to get past step 1.
    unobstructed('#request-next')
    activate('#request-next')
    expect(page.locator('#request-name')).to_be_visible()
    activate('#request-back')
    unobstructed('#request-next')
    unobstructed(more)
    activate(more)
    expect(page.locator('.page-companion .companion-menu')).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.locator(more)).to_be_focused()
    unobstructed(actor)
    activate(actor)
    expect(page.locator('.companion-bubble[data-expanded=true]')).to_be_visible()
    activate('.companion-bubble-close')
    unobstructed('#request-issue-tip button')
    unobstructed('#request-next')
    activate('#request-next')
    page.locator('#request-name').fill('Preview Fixture')
    page.locator('#request-email').fill('preview@example.invalid')
    activate('#request-next')
    expect(page.locator('#request-review p')).to_have_text(message)
    activate('[name=consent]')
    expect(page.locator('#request-submit')).to_have_text('Prepare email request')
    activate('#request-submit')
    expect(page.locator('#email-open')).to_be_visible()
    activate('#edit-request')
    expect(page.locator('#request-review p')).to_have_text(message)
    activate('#request-dialog [data-close-dialog]')
    expect(page.locator('#request-dialog')).to_be_hidden()
    expect(page.locator(actor)).to_be_visible()
    assert page.locator(actor).bounding_box()['width'] == original_size
    assert not errors, errors
    print(f'PASS {width}px: Classic, Next, Back, More/Escape, actor, Close, review, prepare, edit, return', flush=True)


def check_contact_layout(page, url, width):
    """Keep six contact controls usable with the actual Classic companion."""
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def local_only(route):
        req = route.request
        if req.method == 'GET' and req.url.startswith(url):
            if req.url.startswith(url + 'api/'):
                return route.abort('internetdisconnected')
            return route.continue_()
        errors.append('Unexpected request')
        return route.abort()

    page.route('**/*', local_only)
    page.goto(url)
    page.wait_for_load_state('networkidle')
    dialog = page.locator('#request-dialog')
    actor = page.locator('.page-companion .companion-actor')
    more = page.locator('.page-companion .companion-menu-toggle')

    def hit(control):
        control.scroll_into_view_if_needed()
        page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
        assert control.evaluate("""el => {
            const r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }"""), (width, control)

    page.locator('.hero-actions [data-action=schedule]').tap()
    dialog.locator('#request-message').fill('Synthetic request about a computer.')
    hit(dialog.locator('#request-next'))
    dialog.locator('#request-next').tap()
    for ident in ('request-name', 'request-email', 'request-phone', 'request-contact', 'request-date', 'request-time'):
        hit(dialog.locator('#'+ident))
    for ident, value in (('request-name','Preview Fixture'),('request-email','preview@example.invalid'),('request-phone','3035550100')):
        label = dialog.locator(f'label[for={ident}]')
        hit(label)
        label.tap()
        field = dialog.locator('#'+ident)
        expect(field).to_be_focused()
        field.fill(value)
    hit(more)
    more.tap()
    expect(more).to_have_attribute('aria-expanded','true')
    page.keyboard.press('Escape')
    hit(actor)
    actor.tap()
    expect(page.locator('.companion-bubble[data-expanded=true]')).to_be_visible()
    page.locator('.companion-bubble-close').tap()
    hit(dialog.locator('#request-next'))
    expect(dialog.locator('[name=consent]')).not_to_be_checked()
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    assert not errors, errors
    print(f'PASS Customer Contact layout: six fields, labels, actor and More reachable at {width}px', flush=True)


def check_home_return(page, url, keyboard):
    """A fresh Classic hint must not capture the first tap or cover the returned focus."""
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def local_only(route):
        req = route.request
        if req.method == 'GET' and req.url.startswith(url):
            if req.url.startswith(url + 'api/'):
                return route.abort('internetdisconnected')
            return route.continue_()
        errors.append(req.method + ' outside the static preview')
        route.abort()

    page.route('**/*', local_only)
    page.goto(url)
    page.wait_for_load_state('networkidle')
    actor = page.locator('.page-companion[data-loaded=true][data-follow-style=classic] .companion-actor')
    home = page.locator('.hero-actions [data-action=schedule]')
    expect(actor).to_be_visible()
    expect(page.locator('#request-dialog')).to_be_hidden()
    original_size = actor.bounding_box()['width']
    if keyboard:
        for _ in range(24):
            page.keyboard.press('Tab')
            if home.evaluate('node => node === document.activeElement'):
                break
        expect(home).to_be_focused()
        page.keyboard.press('Enter')
    else:
        home.tap()
    expect(page.locator('#request-dialog:modal')).to_be_visible()
    expect(page.locator('#request-step-label')).to_have_text('Step 1 of 3')
    expect(page.locator('#request-message')).to_have_value('')
    expect(page.locator('#request-dialog [name=consent]')).not_to_be_checked()
    expect(page.locator('#request-submit')).to_be_hidden()
    page.keyboard.press('Escape')
    expect(page.locator('#request-dialog')).to_be_hidden()
    expect(actor).to_be_visible()
    expect(page.locator('.page-companion .companion-menu-toggle')).to_be_visible()
    # Let the actor reattach. Do not scroll the opener out from under an obstruction.
    page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
    expect(home).to_be_focused()
    assert actor.bounding_box()['width'] == original_size
    assert home.evaluate('''node => {
        const r = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
    }'''), 'Schedule is covered after Escape'
    assert not errors, errors


def check_header_return(page, origin, touch):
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
            if (!r.width || !r.height || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) return false;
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
    expect(page.locator('.page-companion')).to_have_attribute('data-follow-style', 'classic')
    expect(actor).to_have_attribute('data-frame-visible', 'true')

    # A real focus visit beside this button parks the actor near the top of the viewport.
    maximum = page.evaluate('document.scrollingElement.scrollHeight - innerHeight')
    delta = min(maximum, round(hero.bounding_box()['y']) - 37)
    assert delta > 0
    page.mouse.wheel(0, delta)
    page.wait_for_function('y => Math.abs(scrollY - y) < 2', arg=delta)
    # The affected 390px path opens by touch. At 320px, opening via the
    # keyboard also exercises focus restoration before returning to touch nav;
    # the separate check_home_return covers the first touch activation at 320px.
    if page.viewport_size['width'] == 320:
        hero.press('Enter')
    else:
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
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    service = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(args.served_root)))
    threading.Thread(target=service.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser)
            for width, height, touch in ((390, 844, True), (320, 568, True), (1280, 720, False)):
                with browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch,
                                         reduced_motion='reduce', service_workers='block') as context:
                    check_header_return(context.new_page(), f'http://127.0.0.1:{service.server_port}/', touch)
            for keyboard in (False, True):
                with browser.new_context(viewport={'width': 320, 'height': 568}, has_touch=True,
                                         reduced_motion='reduce', service_workers='block') as context:
                    check_home_return(context.new_page(), f'http://127.0.0.1:{service.server_port}/', keyboard)
            for width, height in [(320, 568), (390, 844)]:
                with browser.new_context(viewport={'width': width,'height':height}, has_touch=True,
                                         reduced_motion='reduce', service_workers='block') as context:
                    check_contact_layout(context.new_page(), f'http://127.0.0.1:{service.server_port}/', width)
            for width, height, touch in [(390, 844, True), (600, 800, True), (768, 1024, True), (1280, 900, False)]:
                context = browser.new_context(viewport={'width': width, 'height': height},
                                              has_touch=touch, reduced_motion='reduce', service_workers='block')
                check(context.new_page(), f'http://127.0.0.1:{service.server_port}/', width, touch)
                context.close()
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__ == '__main__':
    main()
