"""Exercise Upgrade fields on a local customer build. Synthetic drafts and loopback GETs only.

Run with --browser /path/to/chromium --served-root site/customer.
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


def check(page, origin, touch):
    errors, held = [], []

    def route(intercept):
        req = intercept.request
        if req.method != 'GET' or not req.url.startswith(origin):
            errors.append('Unexpected request')
            return intercept.abort()
        path = urlsplit(req.url).path
        if path.endswith('/pc-part-dataset/webcam.json') and len(held) < 2:
            held.append(intercept)
            return
        # Keep these editor checks independent of WebGL; builder-inspection tests the real model.
        if path.endswith('/models/system_unit_update.glb'):
            return intercept.fulfill(status=404, body='')
        intercept.continue_()

    def act(selector, target=page):
        item = target.locator(selector)
        item.tap() if touch else item.click()

    def visit(view):
        if page.locator('.site-menu-toggle').is_visible():
            act('.site-menu-toggle')
        act(f'#main-navigation a[href="#{view}"]')
        expect(page.locator('#view-' + view)).to_be_visible()

    def recovery():
        return page.evaluate("JSON.parse(localStorage.getItem('inta:pc-builder:draft:v1'))")

    def writes():
        return page.evaluate('window.draftWrites')

    def editing(field):
        expect(field).to_be_focused()
        return field.evaluate('e => [e.value, e.selectionStart, e.selectionEnd, e.selectionDirection]')

    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', route)
    page.goto(origin)
    page.wait_for_load_state('networkidle')
    with page.expect_request('**/pc-part-dataset/webcam.json'):
        visit('pc-builder')
    title = page.locator('[name=buildName]')
    save = '[data-build-form] [type=submit]'
    notice = page.locator('[data-build-notice]')
    goal, budget = page.locator('[data-goal]'), page.locator('[data-budget]')
    status = page.locator('[data-snapshot-status]')
    title.fill('Upgrade fixture')
    act(save)
    expect(notice).to_contain_text('Upgrade fixture saved')
    act('button[data-mode=upgrade]')

    # Count writes, not just resulting values. Even a temporary partial draft is unwanted.
    page.evaluate("""() => {
        window.draftWrites = 0;
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
            if (key === 'inta:pc-builder:draft:v1') window.draftWrites++;
            return save.call(this, key, value);
        };
    }""")
    # A response with one failed category must not reset a live text selection.
    text = 'Quiet editing workstation'
    act('[data-goal]')
    goal.press_sequentially(text)
    goal.press('Shift+ArrowLeft')
    before = editing(goal)
    assert before[:3] == [text, len(text) - 1, len(text)]
    held[0].fulfill(status=503, body='')
    expect(status).to_contain_text('1 snapshot categories unavailable')
    assert editing(goal) == before
    assert recovery() is None and writes() == 0
    goal.press('Tab')
    first = recovery()
    assert first['upgrade']['goal'] == text and len(first['history']) == writes() == 1

    # Retry completes in the middle of Chromium's native composition session.
    with page.expect_request('**/pc-part-dataset/webcam.json'):
        act('[data-snapshot-retry]')
    act('[data-budget]')
    budget.evaluate("""e => {
        e.addEventListener('input', event => { if (event.isComposing) e.composing = true; });
        e.addEventListener('compositionend', () => { e.composing = false; });
    }""")
    cdp = page.context.new_cdp_session(page)
    cdp.send('Input.imeSetComposition', {'text': '８５０', 'selectionStart': 3, 'selectionEnd': 3})
    pending = editing(budget)
    assert pending[0] == '８５０' and budget.evaluate('e => e.composing')
    held[1].continue_()
    expect(status).to_have_text('All 25 snapshot categories loaded.')
    assert editing(budget) == pending and recovery() == first and writes() == 1
    cdp.send('Input.insertText', {'text': '$850'})
    assert budget.evaluate('e => e.composing === false')
    budget.press('Tab')
    second = recovery()
    assert second['upgrade']['budget'] == '$850' and len(second['history']) == writes() == 2

    act('[data-build-undo]')
    expect(goal).to_have_value(text)
    expect(budget).to_have_value('')
    budget.fill('$850')
    act('button[data-mode=replacement]')
    act('button[data-mode=upgrade]')
    visit('home')
    visit('pc-builder')
    expect(goal).to_have_value(text)
    expect(budget).to_have_value('$850')
    act(save)
    act('.pc-builder-saved summary')
    act('[data-build-new]')
    expect(goal).to_have_value('')
    expect(budget).to_have_value('')
    saved = page.locator('[name=savedBuild]')
    saved.select_option(index=1)
    expect(goal).to_have_value(text)
    expect(budget).to_have_value('$850')
    assert recovery() is None
    print('PASS', page.viewport_size['width'], 'selection, IME, retry, commit, Undo, modes, route, New and reopen', flush=True)

    # The goal is still uncommitted while a previously chosen file finishes reading.
    committed_writes = writes()
    upload = page.locator('[data-build-import]')
    upload.evaluate("""input => input.addEventListener('change', () => {
        const file = input.files[0], read = file.text.bind(file);
        file.text = () => new Promise(resolve => { window.finishRead = () => read().then(resolve); });
    }, {capture: true, once: true})""")
    upload.set_input_files({'name': 'prior.json', 'mimeType': 'application/json',
                            'buffer': b'{"version":1,"id":"prior","name":"Earlier import","parts":{}}'})
    goal.fill('Local revision')
    before = editing(goal)
    page.evaluate('window.finishRead()')
    expect(notice).to_contain_text('Earlier file import canceled')
    assert editing(goal) == before and recovery() is None and writes() == committed_writes

    # Another tab may save, but that cannot silently retarget the in-progress edit.
    peer = page.context.new_page()
    peer.on('pageerror', lambda error: errors.append(str(error)))
    peer.route('**/*', route)
    peer.goto(origin + '#pc-builder')
    expect(peer.locator('[name=buildName]')).to_have_value('Upgrade fixture')
    peer.locator('[name=buildName]').fill('Peer revision')
    act(save, peer)
    expect(saved).to_contain_text('Peer revision')
    assert editing(goal) == before and recovery() is None and writes() == committed_writes
    expect(title).to_have_value('Upgrade fixture')
    goal.press('Tab')
    assert writes() == committed_writes + 1
    peer.close()

    # Reload the committed local edit with its original revision, not the peer's.
    page.reload()
    expect(status).to_have_text('All 25 snapshot categories loaded.')
    act('button[data-mode=upgrade]')
    expect(title).to_have_value('Upgrade fixture')
    expect(goal).to_have_value('Local revision')
    act(save)
    expect(notice).to_contain_text('changed in another tab')
    act('.pc-builder-saved summary')
    act('[data-build-copy]')
    expect(title).to_have_value('Upgrade fixture copy')
    assert recovery() is None
    page.reload()
    expect(status).to_have_text('All 25 snapshot categories loaded.')
    act('button[data-mode=upgrade]')
    expect(title).to_have_value('Upgrade fixture copy')
    expect(goal).to_have_value('Local revision')
    act('.pc-builder-saved summary')
    saved.select_option(label='Peer revision')
    expect(goal).to_have_value(text)
    assert not errors, errors
    print('PASS', page.viewport_size['width'], 'late import, peer update, conflict, reload and local copy', flush=True)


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
