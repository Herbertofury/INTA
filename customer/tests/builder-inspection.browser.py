"""Real Builder assets: preserve direct first paint, pause work behind a request.

Build PC Anatomy and the customer site first, then pass --served-root site/customer.
Loopback GETs only; no submitted service request. Browser must support WebGL2.
"""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(page, url, touch, scenario):
    review = scenario != 'direct'
    errors, held = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def route(intercept):
        request = intercept.request
        if not request.url.startswith(url) or request.method != 'GET':
            errors.append('Unexpected request')
            return intercept.abort()
        if review and urlsplit(request.url).path.endswith('/models/system_unit_update.glb'):
            held.append(intercept)
            return
        intercept.continue_()

    page.route('**/*', route)
    page.add_init_script("""
        window.tower = {uploads: 0, draws: 0};
        // The GLB response can finish long before the meshes and maps are decoded.
        // Wait for the real inspector to subscribe to its canvas before testing the modal.
        const observe = ResizeObserver.prototype.observe;
        ResizeObserver.prototype.observe = function(element, ...args) {
          if (element.matches('[data-build-stage] canvas')) window.inspectorMounted = true;
          return observe.call(this, element, ...args);
        };
        const gl = WebGL2RenderingContext.prototype;
        for (const [method, counter] of [['texSubImage2D', 'uploads'], ['drawElements', 'draws']]) {
          const original = gl[method];
          gl[method] = function(...args) {
            if (this.canvas.closest('[data-build-stage]')) {
              // Test scheduling, not a machine-specific millisecond threshold. A
              // resumed upload should yield before first draw; a direct one shouldn't.
              if (counter === 'uploads' && !tower.uploads) {
                requestAnimationFrame(() => { window.yieldedBeforeDraw = !tower.draws; });
              }
              tower[counter]++;
            }
            return original.apply(this, args);
          };
        }
    """)

    def act(selector):
        target = page.locator(selector)
        target.tap() if touch else target.click()

    def settle():
        page.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')

    page.goto(url)
    page.wait_for_load_state('networkidle')
    if page.locator('.site-menu-toggle').is_visible():
        act('.site-menu-toggle')
    with page.expect_request('**/models/system_unit_update.glb'):
        act('#main-navigation a[href="#pc-builder"]')
    stage = page.locator('[data-build-stage]')
    canvas = stage.locator('canvas')
    if not review:
        stage.scroll_into_view_if_needed()
        page.wait_for_function('tower.draws > 0 && tower.uploads > 0', timeout=40000)
        settle()
        assert page.evaluate('window.yieldedBeforeDraw === false'), 'Direct view queued the resumed upload path.'
        # The right fan of the graphics card in the pinned overview.
        rect = canvas.bounding_box()
        point = {'x': rect['width'] * .428, 'y': rect['height'] * .46}
        (canvas.tap if touch else canvas.click)(position=point)
        expect(page.locator('[data-inspect-slot="gpu"]')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('[data-catalog-filter]')).to_have_value('gpu')
        assert not errors, errors
        print('PASS', page.viewport_size['width'], 'direct first frame, real GPU mesh, catalog filter', flush=True)
        return

    title = page.locator('[name=buildName]')
    title.fill('Fixture tower')
    cpu = page.locator('[data-build-slot=cpu] select')
    cpu.select_option(index=1)
    selected = cpu.locator('option:checked').inner_text()
    act('[data-build-review]')
    dialog = page.locator('#request-dialog')
    expect(dialog).to_be_visible()
    expect(page.locator('#request-service')).to_have_value('hardware')
    assert len(held) == 1, 'The real reference tower did not start loading.'

    def release_model():
        with page.expect_response('**/models/system_unit_update.glb') as model:
            held[0].continue_()
        assert model.value.ok, 'Expected original reference tower geometry.'
        page.wait_for_function('window.inspectorMounted')

    if scenario == 'during review':
        release_model()
    expect(page.locator('[data-snapshot-status]')).to_have_text('All 25 snapshot categories loaded.')
    settle()
    assert page.evaluate('tower') == {'uploads': 0, 'draws': 0}, 'Renderer started behind the form.'
    act('#request-next')
    page.locator('#request-name').fill('Preview Fixture')
    page.locator('#request-email').fill('preview@example.invalid')
    act('#request-next')
    expect(page.locator('#request-review section ul')).to_contain_text(selected)
    act('#request-back')
    act('#request-next')
    expect(page.locator('#request-review section h3')).to_have_text('Fixture tower')
    act('#request-review section button')
    expect(page.locator('#request-review section')).to_have_count(0)
    assert page.evaluate('tower') == {'uploads': 0, 'draws': 0}, 'GPU work started during review.'
    act('#request-dialog [data-close-dialog]')
    expect(dialog).to_be_hidden()
    if scenario == 'after close':
        release_model()
    expect(title).to_have_value('Fixture tower')
    assert cpu.locator('option:checked').inner_text() == selected

    if touch:
        settle()
        assert stage.evaluate('e => e.getBoundingClientRect().bottom <= 0')
        assert page.evaluate('tower') == {'uploads': 0, 'draws': 0}, 'Offscreen draw'
    stage.scroll_into_view_if_needed()
    expect(canvas).to_be_visible(timeout=40000)
    page.wait_for_function('tower.draws > 0 && tower.uploads > 0', timeout=40000)
    settle()
    assert page.evaluate('window.yieldedBeforeDraw === true'), 'Closing the form resumed a blocking upload.'
    first = canvas.screenshot()
    before = page.evaluate('tower.draws')
    act('[data-build-stage] [data-turn="1"]')
    page.wait_for_function('n => tower.draws > n', arg=before)
    settle()
    rotated = canvas.screenshot()
    assert rotated != first, 'Rotation did not change the visible tower.'
    act('[data-build-stage] [data-overview]')
    settle()
    assert canvas.screenshot() != rotated, 'Reset did not restore the overview.'
    act('[data-inspect-slot="cpu"]')
    expect(page.locator('[data-inspect-slot="cpu"]')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('[data-catalog-filter]')).to_have_value('cpu')
    settle()
    rendered = page.evaluate('tower.draws')
    settle()
    assert page.evaluate('tower.draws') == rendered, 'Unrequested draw loop'
    assert not errors, errors
    print('PASS', page.viewport_size['width'], 'GLB', scenario, 'request, review/back/removal, visible tower, rotation, focus, idle', flush=True)


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--browser', required=True)
    args.add_argument('--served-root', type=Path, required=True)
    options = args.parse_args()
    assert (options.served_root / 'flagship/pc-anatomy/inspection.js').is_file()
    handler = functools.partial(Quiet, directory=str(options.served_root))
    server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=options.browser)
            for width, height, touch in ((390, 844, True), (1280, 900, False)):
                for scenario in ('direct', 'during review', 'after close'):
                    context = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch,
                                                  reduced_motion='no-preference', service_workers='block')
                    check(context.new_page(), f'http://127.0.0.1:{server.server_port}/', touch, scenario)
                    context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
