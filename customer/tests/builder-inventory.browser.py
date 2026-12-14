"""PC Builder capture and Keep on a loopback build. Synthetic model strings only.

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


CPU = '12th Gen Intel(R) Core(TM) i5-12400'
BOARD = 'MSI PRO B760-P WIFI DDR4'
MARKER = 'PrivateFixtureOnly'
OMITTED = 'NotApprovedDrive'
REPORT = '\r\n'.join([
    '[System Summary]', f'Processor\t{CPU}, 2500 Mhz, 6 Core(s)',
    'BaseBoard Manufacturer\tMicro-Star International Co., Ltd.', 'BaseBoard Product\tPRO B760-P WIFI DDR4',
    f'User Name\t{MARKER}', '[Display]', 'Name\tNVIDIA GeForce RTX 4060', '[Disks]', f'Model\t{OMITTED}',
]).encode('utf-16')


def check(page, origin, touch):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def route(intercept):
        req = intercept.request
        if req.method != 'GET' or not req.url.startswith(origin):
            errors.append('Unexpected request')
            return intercept.abort()
        if urlsplit(req.url).path.endswith('/models/system_unit_update.glb'):
            return intercept.fulfill(status=404, body='')  # Exercise the non-WebGL editor.
        intercept.continue_()

    def act(selector):
        item = page.locator(selector)
        item.tap() if touch else item.click()

    def storage(key):
        return page.evaluate('key => JSON.parse(localStorage.getItem(key))', 'inta:pc-builder:' + key)

    def upgrade():
        expect(page.locator('[data-snapshot-status]')).to_have_text('All 25 snapshot categories loaded.')
        act('button[data-mode=upgrade]')

    page.route('**/*', route)
    page.goto(origin + '#pc-builder')
    upgrade()
    cpu = page.locator('[data-build-slot=cpu] select')
    board = page.locator('[data-build-slot=motherboard] select')
    cpu_action = page.get_by_label('Processor upgrade decision')
    board_action = page.get_by_label('Motherboard upgrade decision')
    cpu_row, board_row = cpu_action.locator('..'), board_action.locator('..')
    observed = page.locator('[data-inventory-slots] [name=cpu]')
    source = 'from Windows System Information'
    upload = page.locator('[data-report-input]')
    report = {'name': 'synthetic.txt', 'mimeType': 'text/plain', 'buffer': REPORT}
    act('.pc-builder-report summary')
    upload.set_input_files(report)
    expect(page.locator('[data-report-preview]')).to_be_visible()
    act('[data-report-cancel]')
    assert storage('manual-inventory:v1') is None
    upload.set_input_files(report)
    expect(page.locator('[data-report-parts] [name=cpu]')).to_have_value(CPU)
    expect(page.locator('[data-report-parts] [name=motherboard]')).to_have_value(BOARD)
    expect(page.locator('[data-report-parts] [name=bootStorage]')).to_have_value('')
    assert storage('manual-inventory:v1') is None
    act('[data-report-apply]')
    expect(observed).to_have_value(CPU)
    expect(cpu).to_have_value('')
    act('[data-inventory-use]')
    expect(cpu).to_have_value('intel-core-i5-12400')
    expect(board).to_have_value('msi-pro-b760-p-wifi-ddr4')
    expect(page.locator('[data-build-slot=gpu] select')).to_have_value('')
    expect(cpu_row).to_contain_text(source)
    act('[data-capture]')
    expect(cpu_row).to_contain_text(source)
    expect(board_row).to_contain_text(source)
    cpu_action.select_option('Keep')
    board_action.select_option('Keep')
    expect(cpu).to_have_value('intel-core-i5-12400')
    expect(board).to_have_value('msi-pro-b760-p-wifi-ddr4')

    save = '[data-build-form] [type=submit]'
    act(save)
    act('.pc-builder-saved summary')
    with page.expect_download() as download:
        act('[data-build-export]')
    exported = download.value.path().read_bytes()
    snapshot = json.loads(exported)['upgrade']
    assert snapshot['originalSources'] == {
        slot: {'model': model, 'source': 'windows-system-information'}
        for slot, model in {'cpu': CPU, 'motherboard': BOARD, 'gpu': 'NVIDIA GeForce RTX 4060'}.items()
    }
    for value in (exported.decode(), json.dumps(storage('v1')), json.dumps(storage('manual-inventory:v1'))):
        assert MARKER not in value and OMITTED not in value

    act('[data-build-review]')
    expect(page.locator('#request-dialog')).to_be_visible()
    act('#request-next')
    page.locator('#request-name').fill('Preview Fixture')
    page.locator('#request-email').fill('preview@example.invalid')
    act('#request-next')
    expect(page.locator('#request-review section ul')).to_contain_text('Core i5-12400')
    review = page.locator('#request-review').inner_text()
    assert all(value not in review for value in (MARKER, OMITTED, CPU, 'windows-system-information', 'NVIDIA GeForce RTX 4060'))
    act('#request-dialog [data-close-dialog]')
    print('PASS', page.viewport_size['width'], 'review, capture, Keep, explicit export and request privacy', flush=True)

    # A saved override must not mutate an earlier capture or inherit its CPU provenance.
    manual = 'Intel(R) Core(TM) i5-12400'
    observed.fill(manual)
    act('[data-inventory-form] [type=submit]')
    assert 'cpu' not in storage('manual-inventory:v1')['sources']
    expect(cpu_row).to_contain_text(CPU)
    expect(cpu_row).to_contain_text(source)
    act('[data-capture]')
    expect(cpu_row).to_contain_text('entered manually')
    expect(cpu_row).to_contain_text('Verify the exact models')
    expect(board_row).to_contain_text(source)
    expect(cpu).to_have_value('intel-core-i5-12400')
    act('[data-build-undo]')
    expect(cpu_row).to_contain_text(source)
    act('[data-capture]')
    act(save)
    page.reload()
    upgrade()
    expect(observed).to_have_value(manual)
    expect(cpu_row).to_contain_text('entered manually')
    expect(board_row).to_contain_text(source)
    act('.pc-builder-saved summary')
    act('[data-build-new]')
    act('[data-inventory-use]')
    expect(cpu).to_have_value('')
    expect(board).to_have_value('msi-pro-b760-p-wifi-ddr4')

    # Reopening an exported build uses its own original, never the current inventory.
    page.locator('[data-build-import]').set_input_files({
        'name': 'approved.json', 'mimeType': 'application/json', 'buffer': exported,
    })
    expect(page.locator('[data-build-notice]')).to_contain_text('Build imported as a new draft')
    expect(cpu_row).to_contain_text(CPU)
    expect(cpu_row).to_contain_text(source)
    expect(observed).to_have_value(manual)
    expect(page.locator('[data-build-desktop]')).to_be_disabled()
    # Changing text in an export cannot confer review on the new name. Missing
    # slots, unknown source tags and unsolicited cached IDs must be dropped too.
    edited = json.loads(exported)
    edited['parts'] = {}
    edited['upgrade']['decisions'] = {}
    edited['upgrade']['original']['cpu'] = manual
    del edited['upgrade']['original']['motherboard']
    edited['upgrade']['originalSources']['cpu']['partId'] = 'stale-part-id'
    edited['upgrade']['originalSources']['gpu']['source'] = 'unknown-report'
    page.locator('[data-build-import]').set_input_files({
        'name': 'edited.json', 'mimeType': 'application/json', 'buffer': json.dumps(edited).encode(),
    })
    expect(cpu_row).to_contain_text('entered manually')
    assert 'originalSources' not in storage('draft:v1')['upgrade']
    assert 'stale-part-id' not in json.dumps(storage('draft:v1'))
    cpu_action.select_option('Keep')
    expect(cpu).to_have_value('')
    assert not errors, errors
    print('PASS', page.viewport_size['width'], 'override, recapture, Undo, reload, New, valid and stale imports', flush=True)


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
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
