"""Check signed-out request fallback on a local static build; stop at Review."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_route(context, url, served_root, width, mode, touch=False):
    blocked, api_calls, opened = [], [], []
    origin = urlsplit(url).netloc
    static_suffixes = {'.html', '.css', '.js', '.mjs', '.json', '.wasm', '.ico',
                       '.png', '.svg', '.jpg', '.jpeg', '.webp', '.gif', '.avif',
                       '.woff', '.woff2', '.wav', '.txt', '.webmanifest'}

    def local_only(route):
        request = route.request
        target = urlsplit(request.url)
        if request.method != 'GET' or target.scheme != 'http' or target.netloc != origin:
            blocked.append('non-local or non-GET')
            return route.abort()
        if target.path == '/api/config':
            api_calls.append('config')
            if mode == 'config unavailable':
                return route.fulfill(status=503, json={'error': 'fixture unavailable'})
            return route.fulfill(json={'apiVersion': 1,
                                       'booking': {'available': mode == 'ready'}})
        if target.path == '/api/session':
            api_calls.append('session')
            return route.fulfill(json={'authenticated': False, 'signInUrl': '/fixture-sign-in'})
        if target.path == '/api/activity':
            return route.fulfill(json={'items': []})
        relative = unquote(target.path).lstrip('/')
        path = (served_root / (relative or 'index.html')).resolve()
        if (path.is_relative_to(served_root) and path.is_file()
                and path.suffix.lower() in static_suffixes):
            if request.resource_type in ('image', 'media'):
                return route.fulfill(status=204, body='')
            return route.continue_()
        blocked.append('non-fixture path')
        return route.abort()

    def refuse_socket(socket):
        blocked.append('WebSocket')
        socket.close()

    context.route('**/*', local_only)
    context.route_web_socket('**/*', refuse_socket)
    context.on('page', lambda p: opened.append(p))
    context.add_init_script("""(() => {
      localStorage.setItem('inta.customer.preferences.v1', JSON.stringify({
        companion:false, hints:false, voice:false, sound:false,
        activityBubbles:false, screensavers:false, motion:'off'
      }));
      window.fixtureBlockedAction = false;
      const forbid = event => {
        window.fixtureBlockedAction = true;
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      addEventListener('submit', forbid, true);
      addEventListener('click', event => {
        if (event.target.closest('a, #request-submit, [name="consent"], label.check-label')) {
          forbid(event);
        }
      }, true);
    })()""")
    page = context.new_page()
    page.on('pageerror', lambda _: blocked.append('page error'))
    page.goto(url + '#home')
    opener = page.get_by_role('button', name='Let’s get it working', exact=True)
    opener.press('Enter')
    dialog = page.get_by_role('dialog', name='Let’s get it sorted.', exact=True)
    expect(dialog).to_be_visible()
    # At Step 1 this hidden button's initial label is "Send request"; refreshApi replaces it.
    expect(dialog.locator('#request-submit')).to_have_text('Prepare email request')

    def advance_to_contact():
        # Capture the real focus event before the product's optional scroll correction.
        dialog.evaluate("""d => {
          window.fixtureContactLanding = null;
          const name = d.querySelector('#request-name');
          name.addEventListener('focus', () => {
            const r = name.getBoundingClientRect();
            const y = d.getBoundingClientRect().top + d.clientTop;
            const v = window.visualViewport;
            window.fixtureContactLanding = {
              scroll: d.scrollTop,
              visible: r.top >= Math.max(y, v?.offsetTop ?? 0)
                && r.bottom <= Math.min(y+d.clientHeight, v ? v.offsetTop+v.height : innerHeight)
            };
          }, {once:true});
        }""")
        forward = dialog.get_by_role('button', name='A good time', exact=True)
        forward.tap() if touch else forward.press('Enter')
        name = dialog.get_by_role('textbox', name='Your name', exact=True)
        expect(name).to_be_focused()
        try:
            expect(name).to_be_in_viewport(ratio=1)
        except AssertionError:
            # Geometry only: no entered values, page storage or private text.
            print('CONTACT_LANDING_GEOMETRY', name.evaluate("""el => {
              const d = el.closest('dialog'), v = window.visualViewport;
              return {landing: window.fixtureContactLanding, field: el.getBoundingClientRect().toJSON(),
                dialog: d.getBoundingClientRect().toJSON(), clientWidth: d.clientWidth,
                clientHeight: d.clientHeight, clientTop: d.clientTop, scroll: d.scrollTop,
                viewport: {width: v?.width ?? innerWidth, height: v?.height ?? innerHeight,
                  top: v?.offsetTop ?? 0, left: v?.offsetLeft ?? 0}};
            }"""), flush=True)
            raise
        assert name.evaluate("""el => {
          const d = el.closest('dialog'), r = el.getBoundingClientRect();
          const y = d.getBoundingClientRect().top + d.clientTop;
          const v = window.visualViewport;
          return r.top >= Math.max(y, v?.offsetTop ?? 0)
            && r.bottom <= Math.min(y+d.clientHeight, v ? v.offsetTop+v.height : innerHeight);
        }"""), page.viewport_size
        landing = page.evaluate('window.fixtureContactLanding')
        assert landing is not None, page.viewport_size
        if landing['visible']:
            assert abs(dialog.evaluate('d => d.scrollTop') - landing['scroll']) <= 1, page.viewport_size
        print(f"PASS Customer Contact: focused visible field at {page.viewport_size['width']}x{page.viewport_size['height']} "
              f"({'touch' if touch else 'keyboard'}, {'already visible' if landing['visible'] else 'scrolled'})", flush=True)
    picker = dialog.get_by_role('combobox', name='What can we help with?', exact=True)
    picker.press('ArrowDown')
    option = dialog.get_by_role('option', name='Computers & Windows', exact=True)
    expect(option).to_be_visible()
    expect(picker).to_have_attribute('aria-activedescendant', option.get_attribute('id'))
    picker.press('Enter')
    expect(picker).to_have_attribute('aria-expanded', 'false')
    expect(dialog.locator('#request-service')).to_have_value('windows')
    message = 'Fictional computer started slowly.'
    if width == 320:
        message = ' '.join([message] * 20)
    dialog.get_by_role('textbox', name='What’s going on?').fill(message)
    advance_to_contact()
    if width == 390 and mode == 'storage unavailable':
        back = dialog.locator('#request-back')
        back.press('Enter')
        expect(back).to_be_hidden()
        expect(picker).to_be_focused()
        expect(picker).to_have_value('Computers & Windows')
        expect(picker).to_have_attribute('aria-expanded', 'false')
        expect(dialog.locator('#request-service')).to_have_value('windows')
        advance_to_contact()
    dialog.get_by_role('textbox', name='Your name', exact=True).fill('Preview Fixture')
    dialog.get_by_role('textbox', name='Email', exact=True).fill('preview@example.invalid')
    if mode == 'storage unavailable':
        phone = dialog.locator('#request-phone')
        phone.fill('3035550100')
        contact = dialog.locator('#request-contact')
        contact.select_option('phone')
        time = dialog.locator('#request-time')
        time.select_option('afternoon')
        date = dialog.locator('#request-date')
        date.fill(page.evaluate("""() => new Date(Date.now()+48*3600000).toISOString().slice(0,10)"""))
        # Inspect actual painted font metrics, label widths, and native control boxes.
        clipped = dialog.locator('.form-grid').evaluate("""async grid => {
          await document.fonts.ready;
          const ctx = document.createElement('canvas').getContext('2d');
          return [...grid.querySelectorAll('input, select')].filter(el => {
            const label = el.labels[0], style = getComputedStyle(el);
            if (!label || el.scrollWidth > el.clientWidth + 1 || label.scrollWidth > label.clientWidth + 1) return true;
            if (el.type === 'date') return el.getBoundingClientRect().width < 120;
            ctx.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
            const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            const value = el.selectedOptions ? el.selectedOptions[0].text : el.value;
            return ctx.measureText(value).width > room;
          }).map(el => el.id);
        }""")
        assert not clipped, (page.viewport_size, clipped)
        assert dialog.evaluate('d => d.scrollWidth <= d.clientWidth + 1'), page.viewport_size
        if page.viewport_size == {'width':390,'height':844}:
            expect(dialog.locator('.dialog-top [data-close-dialog]')).to_be_in_viewport(ratio=1)
            expect(dialog.locator('#request-next')).to_be_in_viewport(ratio=1)
        # Preserve normal select values and native label activation; no real consent.
        contact.select_option('email')
        expect(time).to_have_value('afternoon')
        expect(phone).to_have_value('3035550100')
        for ident in ('request-name', 'request-email', 'request-phone', 'request-contact', 'request-date', 'request-time'):
            label = dialog.locator(f'label[for={ident}]')
            label.scroll_into_view_if_needed()
            expect(label).to_be_in_viewport()
            if ident in ('request-name', 'request-email', 'request-phone'):
                label.tap() if touch else label.click()
                expect(dialog.locator('#'+ident)).to_be_focused()
        print(f"PASS Customer Contact layout: six readable controls at {page.viewport_size['width']}x{page.viewport_size['height']}", flush=True)
    dialog.get_by_role('button', name='Review request', exact=True).press('Enter')
    expect(dialog.locator('#request-step-label')).to_have_text('Step 3 of 3')
    if width == 320:
        review = dialog.locator('#request-review')
        consent = dialog.locator('[name=consent]')
        expect(review).to_be_focused()
        expect(review.locator('dt').first).to_be_in_viewport(ratio=1)
        page.keyboard.press('Tab')
        expect(consent).to_be_focused()
        expect(consent).to_be_in_viewport(ratio=1)
        expect(consent).not_to_be_checked()
    expect(dialog.get_by_role('button', name='Prepare email request', exact=True)).to_be_visible()
    note = dialog.locator('#request-route-note')
    expect(note).to_contain_text('You choose when to send.')
    sign_in = note.get_by_role('link', name='sign in', exact=True)
    expect(sign_in).to_have_count(int(mode == 'ready'))
    if mode == 'ready':
        expect(sign_in).to_have_attribute('href', '/fixture-sign-in')
    expect(dialog.get_by_role('checkbox')).not_to_be_checked()
    if mode == 'storage unavailable':
        # Revisit Contact with the keyboard. Preserve the issue and previous email,
        # keep native autocomplete, and return to the revised review without consent.
        back = dialog.locator('#request-back')
        back.press('Space')
        name = dialog.get_by_role('textbox', name='Your name', exact=True)
        email = dialog.get_by_role('textbox', name='Email', exact=True)
        expect(name).to_be_focused()
        expect(name).to_be_in_viewport(ratio=1)
        expect(name).to_have_attribute('autocomplete', 'name')
        expect(name).to_have_value('Preview Fixture')
        page.keyboard.press('ControlOrMeta+a')
        page.keyboard.type('Revised Fixture')
        page.keyboard.press('Tab')
        expect(email).to_be_focused()
        expect(email).to_have_attribute('autocomplete', 'email')
        expect(email).to_have_value('preview@example.invalid')
        back.press('Enter')
        expect(back).to_be_hidden()
        expect(picker).to_be_focused()
        expect(picker).to_have_value('Computers & Windows')
        expect(dialog.get_by_role('textbox', name='What’s going on?')).to_have_value(message)
        advance_to_contact()
        expect(name).to_have_value('Revised Fixture')
        dialog.get_by_role('button', name='Review request', exact=True).press('Enter')
        expect(dialog.locator('#request-review')).to_contain_text('Revised Fixture')
        expect(dialog.locator('#request-review')).to_contain_text('preview@example.invalid')
        expect(dialog.get_by_role('checkbox')).not_to_be_checked()
        print(f'PASS Customer Back: edits and values preserved through Review and Contact at {width}px', flush=True)
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    expect(opener).to_be_focused()
    print(f'PASS Customer Escape: focus returns to request opener at {width}px', flush=True)
    assert api_calls == (['config'] if mode == 'config unavailable' else ['config', 'session']), api_calls
    assert page.url == url + '#home' and opened == [page] and context.pages == [page]
    assert not page.evaluate('fixtureBlockedAction') and not blocked, blocked
    print(f'PASS {width}px request Review: {mode}, sign-in link matches storage availability', flush=True)
    if width == 390 and mode == 'storage unavailable':
        print('PASS Customer Back: focuses editable service picker and preserves selection at 390px', flush=True)
    if width == 320:
        print('PASS Customer Review: summary before unchecked consent at 320px', flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, required=True)
    args = parser.parse_args()
    served_root = args.served_root.resolve()
    service = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(served_root)))
    threading.Thread(target=service.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser)
            for width, height in [(390, 844), (1280, 900)]:
                for mode in ('storage unavailable', 'ready', 'config unavailable'):
                    with browser.new_context(viewport={'width': width, 'height': height},
                                             reduced_motion='reduce', service_workers='block') as context:
                        check_route(context, f'http://127.0.0.1:{service.server_port}/',
                                    served_root, width, mode)
            with browser.new_context(viewport={'width': 320, 'height': 376},
                                     reduced_motion='reduce', service_workers='block') as context:
                check_route(context, f'http://127.0.0.1:{service.server_port}/',
                            served_root, 320, 'storage unavailable')
            for width, height in [(320, 568), (320, 376), (390, 844), (568, 320)]:
                with browser.new_context(viewport={'width': width, 'height': height},
                                         has_touch=True, reduced_motion='reduce',
                                         service_workers='block') as context:
                    check_route(context, f'http://127.0.0.1:{service.server_port}/',
                                served_root, width, 'storage unavailable', touch=True)
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__ == '__main__':
    main()
