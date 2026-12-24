"""Check Discovery quiz focus in the local static Customer preview."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_discovery_quiz_focus(page, url, width):
    """Keep the question readable before moving focus to the diagram."""
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def local_only(route):
        if route.request.method == 'GET' and route.request.url.startswith(url):
            route.continue_()
        else:
            errors.append(f'{route.request.method} outside the static preview')
            route.abort()

    page.route('**/*', local_only)
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
      companion:false,voice:false,sound:false,characterSounds:false,motion:'off',hints:false,
      screensavers:false,activityBubbles:false
    }))""")
    page.goto(url + '#discover')
    page.wait_for_load_state('networkidle')
    question = page.locator('.disc-challenge h4')
    jump = page.get_by_role('button', name='Select your answer in the cutaway', exact=True)

    def expect_visible_focus(control):
        expect(control).to_be_focused()
        assert control.evaluate("""el=>{const r=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }"""), 'Focused Discovery control is off-screen or covered'

    def choose_cutaway():
        expect_visible_focus(question)
        page.keyboard.press('Tab')
        expect_visible_focus(jump)
        page.keyboard.press('Enter')

    def follow(control):
        control.evaluate("el=>el.scrollIntoView({block:'center'})")
        control.press('Enter')

    def part(name):
        return page.locator(f'[data-disc-action="part"][data-value="{name}"]')

    follow(page.get_by_role('button', name="Let’s try it"))
    expect(question).to_contain_text('saved a family photo')
    if width == 320:
        choose_cutaway()
    else:
        expect(jump).to_have_count(0)
    expect_visible_focus(part('cpu'))
    page.keyboard.press('Tab')
    expect(part('ram')).to_be_focused()
    page.keyboard.press('Tab')
    expect(part('ssd')).to_be_focused()
    page.keyboard.press('Enter')
    expect(page.locator('.disc-challenge-feedback.is-correct')).to_be_visible()
    if width == 320:
        follow(page.get_by_role('button', name='Next question'))
        expect(question).to_contain_text('temporary workspace')
        choose_cutaway()
        expect_visible_focus(part('ssd'))
    assert not errors, errors
    print(f'PASS {width}px Discovery: keyboard question and cutaway focus', flush=True)


def check_discovery_navigation_focus(page, url, width):
    """Keyboard exercise navigation must not park focus outside the viewport."""
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def local_only(route):
        if route.request.method == 'GET' and route.request.url.startswith(url):
            route.continue_()
        else:
            errors.append('Unexpected nonlocal request')
            route.abort()

    page.route('**/*', local_only)
    # Isolate Discovery layout; the separate Classic companion fixture owns
    # overlay-hit behavior and is intentionally not exercised here.
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
      companion:false,voice:false,sound:false,characterSounds:false,motion:'off',hints:false,
      screensavers:false,activityBubbles:false
    }))""")
    page.goto(url + '#discover')
    page.wait_for_load_state('networkidle')

    def activate(selector):
        control = page.locator(selector).first
        control.evaluate("el=>el.scrollIntoView({block:'center'})")
        control.press('Enter')

    def onscreen(control):
        assert control.evaluate("""el=>{const r=el.getBoundingClientRect();
            const x=r.left+r.width/2,y=r.top+r.height/2;
            return x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&el.contains(document.elementFromPoint(x,y));
        }"""), (width, control, control.bounding_box())

    activate('[role="tab"][data-value="network"]')
    activate('[data-disc-action="network-node"][data-value="device"]')
    activate('[data-disc-action="network-node"][data-value="router"]')
    activate('[data-disc-action="network-choice"][data-value="wifi"]')
    following = page.locator('[data-disc-action="network-next"]')
    expect(following).to_be_focused()
    onscreen(following)
    activate('[data-disc-action="network-next"]')
    case = page.locator('[data-disc-action="network-case"][data-value="loose-cable"]')
    expect(case).to_have_attribute('aria-pressed', 'true')
    expect(case).to_be_focused()
    onscreen(case)

    activate('[role="tab"][data-value="messages"]')
    activate('[data-disc-action="message-choice"][data-value="verify"]')
    following = page.locator('[data-disc-action="message-continue"]')
    expect(following).to_be_focused()
    onscreen(following)
    activate('[data-disc-action="message-continue"]')
    paper = page.locator('.disc-message-paper')
    expect(paper).to_be_focused()
    subject = paper.locator('h4')
    expect(subject).to_have_text('Keep your photo account open')
    onscreen(subject)
    assert not errors, errors
    print(f'PASS {width}px Discovery: network and practice-message keyboard destinations remain onscreen', flush=True)


def check_design_preview_description(page, url, width):
    def local_only(route):
        if route.request.method == 'GET' and route.request.url.startswith(url):
            route.continue_()
        else:
            route.abort()

    page.route('**/*', local_only)
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
      companion:false,voice:false,sound:false,characterSounds:false,motion:'off',hints:false,
      screensavers:false,activityBubbles:false
    }))""")
    page.goto(url + '#web-design')
    group = page.get_by_role('group', name='Try a responsive layout', exact=True)
    expect(group).to_be_visible()
    expect(group).to_have_accessible_description(
        'Choose Desktop or Phone to preview wide or single-column layouts. '
        'Nothing reloads, and the important details stay easy to reach.')
    desktop = group.get_by_role('radio', name='Desktop', exact=True)
    phone = group.get_by_role('radio', name='Phone', exact=True)
    expect(desktop).to_be_checked()
    expect(phone).not_to_be_checked()
    desktop.press('ArrowRight')
    expect(phone).to_be_focused()
    expect(phone).to_be_checked()
    expect(desktop).not_to_be_checked()
    phone.press('ArrowLeft')
    expect(desktop).to_be_focused()
    expect(desktop).to_be_checked()
    expect(phone).not_to_be_checked()
    print(f'PASS Web Design preview: group description and native radios at {width}px')

    preview = page.locator('#view-web-design .design-demo')
    note = preview.locator('#design-preview-note')
    heading = page.locator('#web-design-title')
    design_proof = page.locator('#view-web-design .design-proof')
    expect(preview).to_have_count(1)
    expect(note).to_be_visible()
    try:
        page.emulate_media(media='print')
        expect(heading).to_be_visible()
        expect(design_proof).to_be_visible()
        expect(preview).to_have_css('display', 'none')
        expect(note).to_be_hidden()
    finally:
        page.emulate_media(media='screen')
    expect(group).to_be_visible()
    expect(note).to_be_visible()
    expect(desktop).to_be_checked()
    expect(phone).not_to_be_checked()
    print(f'PASS Web Design print: preview hidden, service content visible at {width}px')


def check_main_navigation_keyboard(page, url):
    def local_only(route):
        if route.request.method == 'GET' and route.request.url.startswith(url):
            route.continue_()
        else:
            route.abort()

    page.route('**/*', local_only)
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
      companion:false,voice:false,sound:false,characterSounds:false,motion:'off',hints:false,
      screensavers:false,activityBubbles:false
    }))""")
    page.goto(url + '#home')
    nav = page.get_by_role('navigation', name='Main navigation', exact=True)
    main = page.get_by_role('main')
    home = nav.get_by_role('link', name='Home', exact=True)
    services = nav.get_by_role('link', name='How we help', exact=True)
    current = nav.locator('[aria-current="page"]')
    expect(page.locator('#view-home')).to_be_visible()
    expect(home).to_have_attribute('aria-current', 'page')
    expect(current).to_have_count(1)

    for link, view, previous in [(services, 'services', 'home'), (home, 'home', 'services')]:
        link.focus()
        expect(link).to_be_focused()
        page.keyboard.press('Enter')
        expect(page).to_have_url(url + '#' + view)
        expect(main).to_be_focused()
        expect(page.locator('#view-' + view)).to_be_visible()
        expect(page.locator('#view-' + previous)).to_be_hidden()
        expect(link).to_have_attribute('aria-current', 'page')
        expect(current).to_have_count(1)
    print('PASS Customer main navigation: keyboard landing and current view at 320px')


def check_personalize_escape(page, url):
    """Escape discards a live background preview and restores keyboard focus."""
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def local_only(route):
        if route.request.method == 'GET' and route.request.url.startswith(url):
            route.continue_()
        else:
            route.abort()

    page.route('**/*', local_only)
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
      background:'original',companion:false,voice:false,sound:false,characterSounds:false,
      motion:'off',hints:false,screensavers:false,activityBubbles:false
    }))""")
    page.goto(url + '#home')
    trigger = page.get_by_role('button', name='Personalize this website', exact=True)
    dialog = page.get_by_role('dialog', name='Your kind of cozy.', exact=True)
    background = dialog.locator('#background-setting')
    root = page.locator('html')
    storage = "localStorage.getItem('inta.customer.preferences.v1')"
    saved = page.evaluate(storage)
    assert saved is not None
    expect(root).to_have_attribute('data-background', 'original')

    trigger.focus()
    expect(trigger).to_be_focused()
    page.keyboard.press('Enter')
    expect(dialog).to_be_visible()
    expect(background).to_have_value('original')
    background.select_option('prism')
    expect(root).to_have_attribute('data-background', 'prism')
    assert page.evaluate(storage) == saved

    background.focus()
    expect(background).to_be_focused()
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    expect(trigger).to_be_focused()
    expect(root).to_have_attribute('data-background', 'original')
    assert page.evaluate(storage) == saved

    page.keyboard.press('Enter')
    expect(dialog).to_be_visible()
    expect(background).to_have_value('original')
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    assert not errors, errors
    print('PASS Customer Personalize: Escape discards background preview and restores focus at 320px')


def check_service_specialties_group(page, url, width):
    def local_only(route):
        if route.request.method != 'GET' or not route.request.url.startswith(url):
            return route.abort()
        if route.request.resource_type in ('image', 'media'):
            return route.fulfill(status=204)
        route.continue_()

    page.route('**/*', local_only)
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
      companion:false,voice:false,sound:false,characterSounds:false,motion:'off',hints:false,
      screensavers:false,activityBubbles:false
    }))""")
    page.goto(url + '#services')
    group = page.get_by_role('group', name='Our original service specialties', exact=True)
    expect(group).to_be_visible()
    buttons = group.get_by_role('button')
    expect(buttons).to_have_count(4)
    expect(buttons).to_have_text(['Hardware', 'Software', 'Networks', 'Professional web design'],
                                 use_inner_text=True)
    for index in range(4):
        expect(buttons.nth(index)).to_be_visible()
    print(f'PASS Customer Services: named specialties group and four visible choices at {width}px')


def check_virtual_browser_address_boundary(page, url):
    """Never navigate to a silently truncated address or change forward history."""
    errors = []
    external = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def local_only(route):
        if route.request.method != 'GET' or not route.request.url.startswith(url):
            external.append(route.request.url)
            route.abort()
        elif route.request.resource_type in ('image', 'media'):
            route.fulfill(status=204)
        else:
            route.continue_()

    page.route('**/*', local_only)
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
      companion:false,voice:false,sound:false,characterSounds:false,motion:'off',hints:false,
      screensavers:false,activityBubbles:false
    }))""")
    page.goto(url + '#workstation')
    root = page.locator('#workstation-root')
    root.locator('.ws-desktop-icon[data-ws-app="browser"]').press('Enter')
    address = root.get_by_role('textbox', name='Address or computer problem', exact=True)
    expect(address).to_be_visible()
    for value in ('inta://printer', 'inta://help'):
        address.fill(value)
        address.press('Enter')
    root.get_by_role('button', name='Go back', exact=True).press('Enter')
    expect(address).to_have_value('inta://printer')
    forward = root.get_by_role('button', name='Go forward', exact=True)
    expect(forward).to_be_enabled()
    saved = page.evaluate("localStorage.getItem('inta.customer.browser.bookmarks.v1')")
    prefix = 'https://example.invalid/'
    edge = prefix + 'a' * (1000 - len(prefix))
    original_page = root.locator('.ws-browser-content h3').inner_text()
    for value in (edge + 'z' * 20, prefix + 'é' * 300):
        address.fill('')
        address.focus()
        page.keyboard.insert_text(value)
        expect(address).to_have_value(value[:1001])
        address.press('Enter')
        expect(root.locator('.ws-announcement')).to_contain_text('Use a shorter address')
        expect(address).to_be_focused()
        expect(root.locator('.ws-browser-content h3')).to_have_text(original_page)
        expect(forward).to_be_enabled()
        expect(root.locator('.ws-browser-outside')).to_have_count(0)
        assert page.evaluate("localStorage.getItem('inta.customer.browser.bookmarks.v1')") == saved
    address.fill(edge)
    address.press('Enter')
    expect(address).to_have_value(edge)
    expect(root.get_by_role('link', name='Open example.invalid', exact=True)).to_have_attribute('href', edge)
    expect(forward).to_be_disabled()
    root.get_by_role('button', name='Go back', exact=True).press('Enter')
    expect(address).to_have_value('inta://printer')
    root.get_by_role('button', name='Go forward', exact=True).press('Enter')
    expect(address).to_have_value(edge)
    expect(root.get_by_role('link', name='Open example.invalid', exact=True)).to_have_attribute('href', edge)
    assert not external and not errors, (external, errors)
    print('PASS virtual browser: oversized paste/encoded address refused; exact history preserved')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    service = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(
        Handler, directory=str(args.served_root)))
    threading.Thread(target=service.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser)
            for width, height in [(320, 568), (1280, 900)]:
                with browser.new_context(viewport={'width': width, 'height': height},
                                         reduced_motion='reduce', service_workers='block') as context:
                    check_discovery_quiz_focus(
                        context.new_page(), f'http://127.0.0.1:{service.server_port}/', width)
                with browser.new_context(viewport={'width': width, 'height': height},
                                         reduced_motion='reduce', service_workers='block') as context:
                    check_discovery_navigation_focus(
                        context.new_page(), f'http://127.0.0.1:{service.server_port}/', width)
                with browser.new_context(viewport={'width': width, 'height': height},
                                         reduced_motion='reduce', service_workers='block') as context:
                    check_design_preview_description(
                        context.new_page(), f'http://127.0.0.1:{service.server_port}/', width)
                with browser.new_context(viewport={'width': width, 'height': height},
                                         reduced_motion='reduce', service_workers='block') as context:
                    check_service_specialties_group(
                        context.new_page(), f'http://127.0.0.1:{service.server_port}/', width)
            with browser.new_context(viewport={'width': 320, 'height': 568},
                                     reduced_motion='reduce', service_workers='block') as context:
                check_main_navigation_keyboard(
                    context.new_page(), f'http://127.0.0.1:{service.server_port}/')
            with browser.new_context(viewport={'width': 320, 'height': 568},
                                     reduced_motion='reduce', service_workers='block') as context:
                check_personalize_escape(
                    context.new_page(), f'http://127.0.0.1:{service.server_port}/')
            with browser.new_context(viewport={'width': 1280, 'height': 900},
                                     reduced_motion='reduce', service_workers='block') as context:
                check_virtual_browser_address_boundary(
                    context.new_page(), f'http://127.0.0.1:{service.server_port}/')
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__ == '__main__':
    main()
