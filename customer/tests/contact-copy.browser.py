"""Exercise Contact clipboard fallback in a strictly local Customer build."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_contact_copy(context, url, width):
    errors = []
    origin = urlsplit(url).netloc
    opened = []

    def local_only(route):
        request = route.request
        target = urlsplit(request.url)
        if request.method != 'GET' or target.scheme != 'http' or target.netloc != origin:
            errors.append('unexpected non-local or non-GET request')
            return route.abort()
        if target.path == '/assets/original/testimonials.json':
            return route.fulfill(json={'testimonials': []})
        if target.path.startswith('/api/'):
            return route.fulfill(status=503, json={'error': 'offline fixture'})
        if request.resource_type in ('image', 'media'):
            return route.fulfill(status=204, body='')
        return route.continue_()

    def refuse_socket(socket):
        errors.append('unexpected WebSocket')
        socket.close()

    context.route('**/*', local_only)
    context.route_web_socket('**/*', refuse_socket)
    context.on('page', lambda opening_page: opened.append(opening_page))
    context.add_init_script("""(() => {
      const queue = [];
      Object.defineProperty(navigator, 'clipboard', {configurable: true, value:{
        writeText: () => new Promise((resolve, reject) => queue.push({resolve, reject}))
      }});
      let nativeCloses = 0;
      addEventListener('close', event => {
        if (event.target.id === 'info-dialog') nativeCloses++;
      }, true);
      window.contactCopyFixture = {
        count: () => queue.length,
        nativeCloses: () => nativeCloses,
        async settle(index, accepted) {
          const pending = queue[index];
          if (accepted) pending.resolve();
          else pending.reject(new DOMException('Synthetic denial', 'NotAllowedError'));
          await Promise.resolve();
        }
      };
      localStorage.setItem('inta.customer.preferences.v1', JSON.stringify({
        companion:false, voice:false, sound:false, motion:'off',
        hints:false, screensavers:false, activityBubbles:false
      }));
      addEventListener('submit', event => {
        event.preventDefault();
        window.contactCopyFixture.unexpectedSubmit = true;
      }, true);
      addEventListener('click', event => {
        if (event.target.closest('a[href^="tel:"], a[href^="mailto:"]')) {
          event.preventDefault();
          window.contactCopyFixture.unexpectedContact = true;
        }
      }, true);
    })()""")
    page = context.new_page()
    page.on('pageerror', lambda _: errors.append('page error'))
    page.goto(url + '#about')
    opener = page.get_by_role('button', name='Say hello', exact=True)
    info = page.locator('#info-dialog')
    title = 'A real person. Right here.'
    close = info.get_by_role('button', name='Close information', exact=True)
    call = info.get_by_role('link', name=re.compile('Call INTA Computer Services'))
    email = info.get_by_role('link', name=re.compile('Email us in your own words'))
    copy_phone = info.get_by_role('button', name='Copy phone number', exact=True)
    copy_email = info.get_by_role('button', name='Copy email address', exact=True)
    start = info.get_by_role('button', name='Start a request', exact=True)
    field = info.get_by_role('textbox', name='Contact detail to copy', exact=True)
    status = page.locator('#toast')
    count = 0

    def begin(control):
        nonlocal count
        control.press('Enter')
        count += 1
        page.wait_for_function('expected => contactCopyFixture.count() === expected', arg=count)
        return count - 1

    def settle(index, accepted=False):
        page.evaluate('([i, ok]) => contactCopyFixture.settle(i, ok)', [index, accepted])

    def open_contact():
        opener.press('Enter')
        expect(info).to_have_role('dialog')
        expect(info).to_have_accessible_name(title)
        expect(info).to_be_visible()
        expect(field).to_have_count(0)

    def wait_for_close(before):
        page.wait_for_function('before => contactCopyFixture.nativeCloses() === before + 1', arg=before)

    def snapshot_status():
        return status.text_content()

    def escape():
        before = page.evaluate('contactCopyFixture.nativeCloses()')
        page.keyboard.press('Escape')
        expect(info).to_be_hidden()
        wait_for_close(before)

    open_contact()
    expect(close).to_be_focused()
    expect(call).to_have_attribute('href', re.compile('^tel:'))
    expect(email).to_have_attribute('href', re.compile('^mailto:'))
    page.keyboard.press('Tab')
    expect(call).to_be_focused()
    page.keyboard.press('Tab')
    expect(copy_phone).to_be_focused()
    settle(begin(copy_phone))
    expect(info).to_have_accessible_name(title)
    expect(field).to_have_accessible_description('Select the text and use your device’s Copy command.')
    expect(field).not_to_be_editable()
    expect(field).to_be_focused()
    assert field.evaluate("""(node, expected) => node.value === expected &&
        node.selectionStart === 0 && node.selectionEnd === node.value.length""",
        copy_phone.get_attribute('data-copy')), 'Manual contact text was not fully selected'
    page.keyboard.press('Tab')
    expect(start).to_be_focused()
    for target in (field, copy_email, email, copy_phone, call, close):
        page.keyboard.press('Shift+Tab')
        expect(target).to_be_focused()
    escape()

    open_contact()
    pending = begin(copy_phone)
    page.keyboard.press('Tab')
    expect(email).to_be_focused()
    settle(pending)
    expect(email).to_be_focused()
    expect(field).to_be_visible()
    expect(status).to_have_text('Automatic copying is unavailable. Use the Contact detail to copy field.')
    escape()

    open_contact()
    pending = begin(copy_phone)
    escape()
    before_status = snapshot_status()
    settle(pending)
    expect(info).to_be_hidden()
    assert snapshot_status() == before_status, 'A closed rejected copy changed status.'

    open_contact()
    pending = begin(copy_email)
    escape()
    before_status = snapshot_status()
    settle(pending, accepted=True)
    expect(info).to_be_hidden()
    assert snapshot_status() == before_status, 'A closed successful copy changed status.'

    open_contact()
    pending = begin(copy_phone)
    escape()
    page.get_by_role('button', name='Personalize this website', exact=True).press('Enter')
    settings = page.get_by_role('dialog', name='Your kind of cozy.', exact=True)
    expect(settings).to_be_visible()
    settings.get_by_role('button', name='Privacy notice', exact=True).press('Enter')
    expect(info).to_have_accessible_name('A little privacy, please.')
    settle(pending)
    expect(info).to_have_accessible_name('A little privacy, please.')
    expect(field).to_have_count(0)
    escape()
    expect(settings).to_be_visible()
    page.keyboard.press('Escape')
    expect(settings).to_be_hidden()

    open_contact()
    pending = begin(copy_phone)
    escape()
    open_contact()
    settle(pending)
    expect(info).to_have_accessible_name(title)
    expect(field).to_have_count(0)
    older = begin(copy_phone)
    latest = begin(copy_email)
    settle(latest)
    settle(older)
    expect(field).to_be_focused()
    assert field.evaluate('(node, expected) => node.value === expected',
                          copy_email.get_attribute('data-copy')), 'Older result replaced the newer selection'
    escape()

    open_contact()
    # Close and use ordinary UI handlers in one task, before its native queued close event.
    # Foreground keyboard paths above remain separate from this deliberate timing fixture.
    result = page.evaluate("""() => {
      const fixture = contactCopyFixture;
      const dialog = document.querySelector('#info-dialog');
      const before = fixture.nativeCloses();
      const queueBefore = fixture.count();
      dialog.close();
      document.querySelector('#view-about [data-action="contact"]').click();
      const fresh = dialog.querySelector('button[data-copy][aria-label="Copy phone number"]');
      fresh.focus();
      fresh.click();
      return {before, queued: fixture.count() - queueBefore, beforeDispatch: fixture.nativeCloses() === before};
    }""")
    assert result['beforeDispatch'] and result['queued'] == 1
    count += 1
    wait_for_close(result['before'])
    settle(count - 1)
    expect(info).to_have_accessible_name(title)
    expect(field).to_be_focused()
    assert field.evaluate('(node, expected) => node.value === expected',
                          copy_phone.get_attribute('data-copy')), 'Old close invalidated a fresh copy'
    escape()

    open_contact()
    settle(begin(copy_email), accepted=True)
    expect(copy_email).to_be_focused()
    expect(field).to_have_count(0)
    expect(status).to_have_text('Copied.')
    escape()
    assert page.evaluate('!contactCopyFixture.unexpectedSubmit && !contactCopyFixture.unexpectedContact')
    expect(page.locator('#request-dialog')).not_to_be_visible()
    assert opened == [page] and context.pages == [page], 'Unexpected secondary page'
    assert not errors, errors
    print(f'PASS {width}px Contact: keyboard, accessible manual copy, and stale result isolation', flush=True)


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
                    check_contact_copy(context, f'http://127.0.0.1:{service.server_port}/', width)
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__ == '__main__':
    main()
