"""PC Builder local inventory edits in two tabs on a loopback build. Synthetic model strings only.

Run with --browser /path/to/chromium --served-root site/customer.
"""
import argparse
import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


KEY = 'inta:pc-builder:manual-inventory:v1'
CPU = '12th Gen Intel(R) Core(TM) i5-12400'
GPU = 'NVIDIA GeForce RTX 4060'
SOURCE = 'windows-system-information'
SAVE = '[data-inventory-form] [type=submit]'
APPLY = '[data-report-apply]'
REVIEW = '[data-inventory-review]'


def check(context, origin, touch):
    errors = []

    def route(intercept):
        req = intercept.request
        if req.method != 'GET' or not req.url.startswith(origin):
            errors.append('Unexpected request')
            return intercept.abort()
        if urlsplit(req.url).path.endswith('/models/system_unit_update.glb'):
            return intercept.fulfill(status=404, body='')
        intercept.continue_()

    def act(page, selector):
        item = page.locator(selector)
        item.tap() if touch else item.click()

    def start():
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/*', route)
        page.goto(origin + '#pc-builder')
        expect(page.locator('[data-snapshot-status]')).to_have_text('All 25 snapshot categories loaded.', timeout=15000)
        act(page, 'button[data-mode=upgrade]')
        page.evaluate("""key => {
          window.inventoryEvents = 0;
          addEventListener('storage', event => { if (event.key === key) inventoryEvents++; });
        }""", KEY)
        return page

    def field(page, slot):
        return page.locator(f'[data-inventory-slots] [name={slot}]')

    def read(page):
        return page.evaluate('k => JSON.parse(localStorage.getItem(k))', KEY)

    def publish(page, selector, peer):
        before = peer.evaluate('inventoryEvents')
        act(page, selector)
        peer.wait_for_function('n => inventoryEvents > n', arg=before, timeout=5000)

    def preview(page, slot):
        if not page.locator('[data-report-input]').is_visible():
            act(page, '.pc-builder-report summary')
        row = f'Processor\t{CPU}, 2500 MHz' if slot == 'cpu' else f'[Display]\r\nName\t{GPU}'
        text = '[System Summary]\r\nUser Name\tPrivateMarker\r\n' + row
        page.locator('[data-report-input]').set_input_files({
            'name': 'synthetic.txt', 'mimeType': 'text/plain', 'buffer': text.encode('utf-16'),
        })
        expect(page.locator(f'[data-report-parts] [name={slot}]')).to_have_value(CPU if slot == 'cpu' else GPU)

    def conflict(page, saved, local):
        review = page.locator(REVIEW)
        expect(review).to_be_visible()
        expect(review).to_contain_text(saved)
        expect(review).to_contain_text(local)
        expect(page.locator('[data-build-notice]')).to_contain_text('Nothing was saved')
        expect(review.locator('button')).to_be_disabled()
        select = review.get_by_label('Processor inventory conflict')
        expect(select).to_be_focused()
        expect(select).to_have_value('')
        description = select.evaluate("el => document.getElementById(el.getAttribute('aria-describedby')).innerText")
        assert saved in description and local in description
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert min(item.bounding_box()['height'] for item in [select, review.locator('button')]) >= 44
        assert select.evaluate("""el => {
          const box = el.getBoundingClientRect();
          return document.elementFromPoint(box.right - 12, box.top + box.height / 2) === el;
        }""")
        return select

    # Simulate opaque fields from a newer local client, not a diagnostic report.
    a = start()
    a.evaluate("""key => localStorage.setItem(key, JSON.stringify({
      version:1, source:'manual', future:{note:'LocalOnlyMarker'},
      parts:{cpu:'Original processor', motherboard:'Original board', dock:'Future dock'},
      sources:{dock:'future-dock-source'}
    }))""", KEY)
    a.close()
    a, b = start(), start()
    width = a.viewport_size['width']
    pending = field(a, 'motherboard')
    pending.fill('  Unrelated board edit  ')
    pending.evaluate("el => el.setSelectionRange(2,11,'backward')")
    preview(b, 'cpu')
    publish(b, APPLY, a)
    expect(field(a, 'cpu')).to_have_value(CPU)
    expect(pending).to_have_value('  Unrelated board edit  ')
    assert pending.evaluate('el => [el.selectionStart, el.selectionEnd, el.selectionDirection]') == [2, 11, 'backward']
    comparison = a.get_by_label('Processor upgrade decision').locator('..')
    expect(comparison).to_contain_text('from Windows System Information')
    assert read(a)['parts']['motherboard'] == 'Original board'
    publish(a, SAVE, b)
    expect(field(b, 'motherboard')).to_have_value('Unrelated board edit')
    # Passive updates should not dismiss the active decision or leave stale handlers.
    a.get_by_label('Motherboard upgrade decision').focus()
    a.keyboard.press('Tab')
    decision = a.get_by_label('Processor upgrade decision')
    expect(decision).to_be_focused()
    active = decision.element_handle()
    preview(b, 'gpu')
    publish(b, APPLY, a)
    assert active.evaluate('el => el === document.activeElement && el.isConnected')
    assert read(a)['parts'] == {'cpu': CPU, 'motherboard': 'Unrelated board edit', 'gpu': GPU, 'dock': 'Future dock'}
    assert read(a)['sources'] == {'cpu': SOURCE, 'gpu': SOURCE, 'dock': 'future-dock-source'}
    assert a.evaluate("localStorage.getItem('inta:pc-builder:draft:v1')") is None
    field(b, 'cpu').fill('100-100000592SBX')
    publish(b, SAVE, a)
    assert active.evaluate('el => el === document.activeElement && el.isConnected')
    proposed = a.locator('[data-build-slot=cpu] select')
    decision.select_option('Keep')
    expect(proposed).to_have_value('amd-ryzen-7-7700-sbx')
    preview(b, 'cpu')
    publish(b, APPLY, a)
    expect(proposed).to_have_value('amd-ryzen-7-7700-sbx')
    decision.select_option('')
    decision.select_option('Keep')
    expect(proposed).to_have_value('intel-core-i5-12400')
    act(a, '[data-capture]')
    print('PASS', width, 'disjoint manual and report writes in both directions, raw selection, focus, Keep, opaque metadata', flush=True)

    # A second save while reviewing must not be replaced by an earlier choice.
    field(a, 'cpu').fill('My unsaved processor')
    field(b, 'cpu').fill('Newer processor')
    publish(b, SAVE, a)
    before = read(a)
    act(a, SAVE)
    assert read(a) == before
    conflict(a, 'Newer processor', 'My unsaved processor').select_option('saved')
    field(b, 'cpu').fill('Newest processor')
    publish(b, SAVE, a)
    before = read(a)
    act(a, REVIEW + ' button')
    assert read(a) == before
    conflict(a, 'Newest processor', 'My unsaved processor').select_option('local')
    publish(a, REVIEW + ' button', b)
    expect(field(b, 'cpu')).to_have_value('My unsaved processor')
    assert 'cpu' not in read(a)['sources']
    expect(comparison).to_contain_text(CPU)  # Capture stays fixed.
    expect(comparison).to_contain_text('from Windows System Information')
    print('PASS', width, 'stale manual save, newer revision during review and explicit local choice', flush=True)

    # Holding an approved file preview must not silently win against a later save.
    preview(b, 'cpu')
    field(a, 'cpu').fill('Saved during review')
    field(a, 'motherboard').fill('Latest board')
    publish(a, SAVE, b)
    before = read(b)
    act(b, APPLY)
    assert before == read(b)
    conflict(b, 'Saved during review', CPU).select_option('local')
    act(b, '[data-report-cancel]')
    assert before == read(b)
    expect(b.locator(REVIEW)).to_have_count(0)
    preview(b, 'cpu')
    field(a, 'cpu').fill('Keep this processor')
    publish(a, SAVE, b)
    before = read(b)
    act(b, APPLY)
    conflict(b, 'Keep this processor', CPU).select_option('saved')
    act(b, REVIEW + ' button')
    assert read(b) == before
    expect(field(b, 'cpu')).to_have_value('Keep this processor')
    preview(b, 'cpu')
    field(a, 'cpu').fill('Last manual processor')
    publish(a, SAVE, b)
    act(b, APPLY)
    conflict(b, 'Last manual processor', CPU).select_option('local')
    publish(b, REVIEW + ' button', a)
    latest = read(a)
    assert latest['parts'] == {'cpu': CPU, 'motherboard': 'Latest board', 'gpu': GPU, 'dock': 'Future dock'}
    assert latest['sources'] == {'cpu': SOURCE, 'gpu': SOURCE, 'dock': 'future-dock-source'}
    assert latest['future'] == {'note': 'LocalOnlyMarker'}
    assert 'PrivateMarker' not in json.dumps(latest)
    act(a, '[data-capture]')
    act(a, '.pc-builder-saved summary')
    with a.expect_download() as download:
        act(a, '[data-build-export]')
    exported = download.value.path().read_text()
    assert all(marker not in exported for marker in ('PrivateMarker', 'LocalOnlyMarker', 'Future dock', 'future-dock-source'))
    assert json.loads(exported)['upgrade']['originalSources']['cpu'] == {'model': CPU, 'source': SOURCE}
    a.close()
    b.close()
    fresh = start()
    assert read(fresh) == latest
    expect(field(fresh, 'cpu')).to_have_value(CPU)
    expect(field(fresh, 'motherboard')).to_have_value('Latest board')
    expect(field(fresh, 'gpu')).to_have_value(GPU)
    assert not errors, errors
    print('PASS', width, 'held review, cancel, keep saved, choose report, cold reopen, private export boundary', flush=True)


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
                check(context, f'http://127.0.0.1:{server.server_port}/', touch)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
