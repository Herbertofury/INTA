"""PC Builder navigation and recovery against a local customer build with PC Anatomy.

Run with --browser /path/to/chromium --served-root site/customer. Synthetic drafts
live only in a fresh test context. Allow loopback GETs only, never submit a request.
"""
import argparse
import functools
import json
import threading
from collections import Counter
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            # The two deliberate reloads may cancel pending requests.
            pass


def check(page, origin, touch):
    errors, held, requests = [], {}, Counter()
    page.on('pageerror', lambda error: errors.append(str(error)))
    category = '/pc-part-dataset/webcam.json'
    model = '/models/system_unit_update.glb'

    def route(intercept):
        req = intercept.request
        if not req.url.startswith(origin) or req.method != 'GET':
            errors.append('Unexpected request')
            return intercept.abort()
        path = urlsplit(req.url).path
        for asset in (category, model):
            if path.endswith(asset):
                requests[asset] += 1
                if requests[asset] == 1:
                    held[asset] = intercept
                    return
        intercept.continue_()

    def act(selector):
        item = page.locator(selector)
        item.tap() if touch else item.click()

    def visit(view):
        if page.locator('.site-menu-toggle').is_visible():
            act('.site-menu-toggle')
        act(f'#main-navigation a[href="#{view}"]')
        expect(page.locator('#view-' + view)).to_be_visible()

    def release(asset):
        with page.expect_response('**' + asset) as result:
            held.pop(asset).continue_()
        assert result.value.ok

    page.route('**/*', route)
    page.goto(origin)
    page.wait_for_load_state('networkidle')
    with page.expect_request('**' + model), page.expect_request('**' + category):
        visit('pc-builder')
    title = page.locator('[name=buildName]')
    cpu = page.locator('[data-build-slot=cpu] select')
    search = page.locator('[data-catalog-search]')
    category_filter = page.locator('[data-catalog-filter]')
    sort = page.locator('[data-price-sort]')
    status = page.locator('[data-snapshot-status]')
    canvas = page.locator('[data-build-stage] canvas')
    title.fill('Fixture A')
    cpu.select_option(index=1)
    original = cpu.input_value()
    act('.pc-builder-compatibility summary')
    act('button[data-mode=replacement]')
    category_filter.select_option('cpu')
    search.fill('Intel')
    sort.select_option('desc')
    form_handle = page.locator('[data-build-form]').element_handle()
    tower_handle = canvas.element_handle()

    # Hold only this synthetic file's read. The same file should still import
    # successfully when chosen again after a later save.
    file_input = page.locator('[data-build-import]')
    payload = {'name': 'fixture.json', 'mimeType': 'application/json', 'buffer': json.dumps({
        'version': 1, 'id': 'fixture', 'name': 'Imported fixture', 'parts': {'cpu': original},
    }).encode()}
    file_input.evaluate("""input => input.addEventListener('change', () => {
        const file = input.files[0], read = file.text.bind(file);
        file.text = () => new Promise(resolve => {
            window.finishImport = () => read().then(resolve);
        });
    }, {capture: true, once: true})""")
    file_input.set_input_files(payload)
    assert page.evaluate("typeof window.finishImport === 'function'")

    def preserved():
        expect(title).to_have_value('Fixture A')
        expect(cpu).to_have_value(original)
        expect(search).to_have_value('Intel')
        expect(category_filter).to_have_value('cpu')
        expect(sort).to_have_value('desc')
        expect(page.locator('button[data-mode=replacement]')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('.pc-builder-compatibility[open]')).to_have_count(1)
        assert form_handle.evaluate('el => el.isConnected')
        assert tower_handle.evaluate('el => el.isConnected')

    visit('home')
    visit('pc-builder')
    preserved()
    page.go_back()
    expect(page.locator('#view-home')).to_be_visible()
    page.go_forward()
    expect(page.locator('#view-pc-builder')).to_be_visible()
    preserved()

    title.fill('Fixture B')
    cpu.select_option(index=2)
    revised = cpu.input_value()
    assert revised != original
    act('[data-build-form] [type=submit]')
    expect(page.locator('[data-build-notice]')).to_contain_text('Fixture B saved')
    release(category)
    expect(status).to_have_text('All 25 snapshot categories loaded.')
    # A stale mount used to put A back into recovery storage at this point.
    assert page.evaluate("localStorage.getItem('inta:pc-builder:draft:v1') === null")
    page.evaluate('window.finishImport()')
    expect(page.locator('[data-build-notice]')).to_contain_text('Earlier file import canceled')
    expect(page.locator('[data-build-notice]')).to_contain_text('Fixture B saved')
    assert page.evaluate("localStorage.getItem('inta:pc-builder:draft:v1') === null")

    act('button[data-mode=build]')
    page.locator('[data-build-stage]').scroll_into_view_if_needed()
    release(model)
    expect(canvas).to_be_visible(timeout=40000)
    act('[data-build-stage] [data-turn="1"]')
    visit('home')
    visit('pc-builder')
    expect(canvas).to_be_visible(timeout=40000)
    assert tower_handle.evaluate('el => el.isConnected')
    assert requests == Counter({category: 1, model: 1}), requests
    expect(title).to_have_value('Fixture B')
    expect(cpu).to_have_value(revised)

    # A fresh document must open the saved B, then recover a genuine later edit.
    page.reload()
    expect(status).to_have_text('All 25 snapshot categories loaded.')
    expect(title).to_have_value('Fixture B')
    expect(cpu).to_have_value(revised)
    title.fill('Fixture C')
    cpu.select_option(original)
    page.reload()
    expect(status).to_have_text('All 25 snapshot categories loaded.')
    expect(title).to_have_value('Fixture C')
    expect(cpu).to_have_value(original)
    expect(page.locator('[data-build-desktop]')).to_be_disabled()

    file_input.set_input_files(payload)
    expect(title).to_have_value('Imported fixture')
    expect(page.locator('[data-build-notice]')).to_contain_text('Build imported as a new draft')
    assert page.evaluate("JSON.parse(localStorage.getItem('inta:pc-builder:v1')).builds[0].name") == 'Fixture B'
    assert not errors, errors
    print('PASS', page.viewport_size['width'], 'route, history, late category and import, single tower, saved B, draft C, current import', flush=True)


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--browser', required=True)
    args.add_argument('--served-root', type=Path, required=True)
    options = args.parse_args()
    assert (options.served_root / 'flagship/pc-anatomy/inspection.js').is_file()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(options.served_root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=options.browser)
            for width, height, touch in ((390, 844, True), (1280, 900, False)):
                context = browser.new_context(viewport={'width': width, 'height': height},
                                              has_touch=touch, reduced_motion='no-preference', service_workers='block')
                check(context.new_page(), f'http://127.0.0.1:{server.server_port}/', touch)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
