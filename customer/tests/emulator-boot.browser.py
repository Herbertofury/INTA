"""Boot the shipped guests through the customer site, without mocking v86."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    csp = ''

    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header('Content-Security-Policy', self.csp)
        super().end_headers()


def verify(page, origin, system, touch):
    files, errors, failures = set(), [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda response: failures.append(response.url)
            if '/assets/emulator/' in response.url and response.status >= 400 else None)
    page.on('request', lambda request: files.add(Path(urlsplit(request.url).path).name)
            if '/assets/emulator/' in request.url else None)
    page.route('**/api/**', lambda route: route.fulfill(status=503, json={'fixture': True}))
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',
        JSON.stringify({companion:false, motion:'off', activityBubbles:false}));""")

    def activate(target):
        target.tap() if touch else target.click()

    page.goto(origin + '#workstation', wait_until='domcontentloaded')
    activate(page.get_by_role('button', name='Open a real computer', exact=True).first)
    app = page.locator('.inta-emulator')
    expect(app.locator('.emulator-status')).to_contain_text('Powered off')
    assert not files, files
    app.get_by_role('combobox', name='Vintage computer operating system').select_option(system)
    activate(app.get_by_role('button', name='Start computer'))
    status = app.locator('.emulator-status')
    expect(status).to_contain_text('Running', timeout=45000)
    activate(app.get_by_text('Computer status', exact=True))
    diagnostics = app.locator('[data-emulator=diagnostics]')
    expect(diagnostics).to_have_attribute('data-running', 'true', timeout=15000)
    if system == 'freedos':
        screen = app.locator('.emulator-display')
        expect(screen).to_contain_text('Welcome to the INTA Computer Club.', timeout=20000)
        expect(screen).to_contain_text('A:\\>', timeout=20000)
        activate(screen)
        expect(app.get_by_role('button', name='Release keyboard')).to_be_enabled()
        page.keyboard.press('Escape')
        expect(app.get_by_role('button', name='Release keyboard')).to_be_disabled()
        app.get_by_role('textbox', name='Text to type into the vintage computer').fill('VER')
        activate(app.get_by_role('button', name='Type & Enter'))
        expect(screen).to_contain_text('FreeCom', timeout=10000)
        expected_disk = 'freedos-minimal.img'
    else:
        page.wait_for_function("""() => {
          const canvas = document.querySelector('.emulator-display canvas');
          if (!canvas || getComputedStyle(canvas).display === 'none' || !canvas.width || !canvas.height) return false;
          const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
          const colors = new Set();
          for (let i=0; i<pixels.length; i+=148) {
            const color=(pixels[i]<<16)|(pixels[i+1]<<8)|pixels[i+2];
            if (pixels[i+3] && color) colors.add(color);
            if (colors.size>=16) return true;
          }
          return false;
        }""", timeout=30000)
        expected_disk = 'kolibri.img'
    activate(app.get_by_role('button', name='Check computer'))
    assert int(diagnostics.get_attribute('data-instructions')) > 10000
    assert {'libv86.js', 'v86.wasm', 'seabios.bin', 'vgabios.bin', expected_disk} <= files, files
    assert ({'freedos-minimal.img', 'kolibri.img'} - {expected_disk}).isdisjoint(files), files

    page.evaluate("location.hash = 'services'")
    expect(page.locator('#view-services')).to_be_visible()
    page.evaluate("location.hash = 'workstation'")
    expect(app.get_by_role('button', name='Resume', exact=True)).to_be_visible()
    activate(app.get_by_role('button', name='Check computer'))
    expect(diagnostics).to_have_attribute('data-running', 'false')
    stopped = diagnostics.get_attribute('data-instructions')
    activate(app.get_by_role('button', name='Resume', exact=True))
    expect(status).to_contain_text('Running')
    page.wait_for_function("""previous => {
        const diagnostic=document.querySelector('[data-emulator=diagnostics]');
        return diagnostic.dataset.running==='true' && Number(diagnostic.dataset.instructions)>Number(previous);
    }""", arg=stopped, timeout=10000)
    assert not errors and not failures, (errors, failures)
    print(f'PASS {system}: explicit boot, real guest output, leave pauses, explicit resume', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, required=True)
    args = parser.parse_args()
    worker = (Path(__file__).resolve().parents[1]/'worker.mjs').read_text(encoding='utf-8')
    delimiter = "headers.set('Content-Security-Policy', `"
    Handler.csp = worker.split(delimiter, 1)[1].split('`', 1)[0].replace('${connect}', "'self'")
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(args.served_root)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.browser)
            for system, width, height, touch in [('freedos', 1440, 940, False), ('kolibri', 390, 844, True)]:
                context = browser.new_context(viewport={'width':width,'height':height},
                                              has_touch=touch, is_mobile=touch)
                verify(context.new_page(), f'http://127.0.0.1:{server.server_port}/', system, touch)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
