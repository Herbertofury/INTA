"""Exercise the exact emitted AOSP wallpaper through the workstation UI."""
import argparse
import functools
import hashlib
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

IMAGE = 'assets/wallpapers/android-aosp.png'
DIGEST = '4e18bbf114e4af69fccfae67d16ab18b740356108d403f3cd2a198a9d9cec066'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(page, url, width):
    requests = []
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: requests.append(request.url))

    def local_only(route):
        if route.request.method == 'GET' and route.request.url.startswith(url):
            route.continue_()
        else:
            route.abort()

    page.route('**/*', local_only)
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1', JSON.stringify({
        companion:false,voice:false,sound:false,characterSounds:false,motion:'off',
        hints:false,screensavers:false,activityBubbles:false
    }));
    localStorage.setItem('inta.customer.environment.v1', JSON.stringify({
        os:'windows-xp',browser:'ie',device:'desktop',regionMode:'off'
    }));""")
    page.goto(url + '#workstation')
    workstation = page.locator('.inta-workstation')
    wallpaper = workstation.locator('.ws-wallpaper')
    expect(workstation).to_have_attribute('data-os', 'windows-xp')
    page.wait_for_load_state('networkidle')
    assert '/assets/wallpapers/' not in wallpaper.evaluate(
        'el => getComputedStyle(el).backgroundImage')
    assert not [r for r in requests if '/assets/wallpapers/' in r], requests
    page.get_by_role('button', name='Personalize this computer', exact=True).click()
    os = page.get_by_label('Operating system appearance', exact=True)
    expect(os).to_have_value('windows-xp')
    with page.expect_response(lambda r: r.url == url + IMAGE) as pending:
        os.select_option('android')
    response = pending.value
    assert response.ok and hashlib.sha256(response.body()).hexdigest() == DIGEST
    expect(workstation).to_have_attribute('data-os', 'android')
    expect(wallpaper).to_be_visible()
    assert wallpaper.evaluate('el => getComputedStyle(el).backgroundImage') == f'url("{url + IMAGE}")'
    assert wallpaper.locator('.ws-hill').first.evaluate('el => getComputedStyle(el).display') == 'none'
    expect(os).to_have_value('android')
    os.select_option('windows-xp')
    expect(workstation).to_have_attribute('data-os', 'windows-xp')
    assert '/assets/wallpapers/' not in wallpaper.evaluate(
        'el => getComputedStyle(el).backgroundImage')
    assert set(r for r in requests if '/assets/wallpapers/' in r) == {url + IMAGE}
    assert not errors, errors
    print(f'PASS {width}px: XP fallback, exact local AOSP bytes on selection, XP restored; no other wallpaper requested')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, required=True)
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
                    check(context.new_page(), f'http://127.0.0.1:{service.server_port}/', width)
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__ == '__main__':
    main()
