"""Build output works below an arbitrary path on a host with no account backend."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


MOUNT = '/restore/company/site/'
DRAFT = 'Synthetic repair draft: Écran — printer と Wi-Fi.'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def send_head(self):
        if not urlsplit(self.path).path.startswith(MOUNT):
            self.send_error(404)
            return None
        return super().send_head()

    def translate_path(self, path):
        return super().translate_path('/'+path.removeprefix(MOUNT))


def verify(page, origin, touch):
    url=origin+MOUNT
    loads, errors=[],[]
    page.on('request',lambda item:loads.append((item.method,item.url,item.resource_type)))
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    def click(locator):
        locator.tap() if touch else locator.click()
    page.goto(url)
    expect(page.locator('#home-title')).to_be_visible()
    expect(page.locator('meta[name="description"]')).to_have_attribute(
        'content', re.compile('remote worldwide where we can connect'))
    expect(page.locator('.lead').first).to_contain_text('Remote help worldwide where we can connect.')
    expect(page.locator('#home-problem-text')).to_be_visible()
    page.locator('#home-problem-text').fill('My printer is offline')
    click(page.get_by_role('button',name='Find a fix',exact=True))
    help_dialog=page.locator('#help-dialog')
    expect(help_dialog).to_be_visible()
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value('My printer is offline')
    page.keyboard.press('Escape')
    expect(help_dialog).to_be_hidden()
    click(page.locator('.account-link'))
    expect(page.locator('#account-content').get_by_role('link',name='Open private preview')).to_have_attribute(
        'href','https://inta-computer-services.workspace-902914.chatgpt.site/#account')
    assert page.url==url+'#account'
    click(page.locator('#account-content').get_by_role('button',name='Call or email'))
    contact=page.locator('#info-dialog .contact-options')
    expect(contact.locator('a[href^="tel:"]')).to_be_visible()
    click(page.get_by_role('button',name='Start a request'))
    request=page.locator('#request-dialog')
    expect(request.locator('label:has(input[value=remote]) small')).to_have_text(
        'Worldwide where we can connect')
    request.locator('#request-message').fill(DRAFT)
    click(request.locator('#request-next'))
    request.locator('#request-name').fill('Practice visitor')
    request.locator('#request-email').fill('fixture@example.invalid')
    click(request.locator('#request-next'))
    expect(request.locator('#request-review')).to_contain_text(DRAFT)
    request.locator('[name=consent]').check()
    click(request.get_by_role('button',name='Prepare email request',exact=True))
    href=request.get_by_role('link',name='Open email app').get_attribute('href')
    assert DRAFT in parse_qs(urlsplit(href).query)['body'][0]
    page.goto(url+'lite.html')
    expect(page.get_by_text('On-site in Colorado and remote worldwide where we can connect.', exact=False)).to_be_visible()
    assert page.locator('script').count()==0
    assert any(target==url+'api/config' for _,target,_ in loads)
    required={'document','script','stylesheet','fetch','xhr','font'}
    assert all(method=='GET' and target.startswith(url) for method,target,kind in loads if kind in required),loads
    assert not errors,errors
    print('PASS '+('touch' if touch else 'desktop')+': subpath-only host serves help and an unsent guest draft, with no cross-host API or write')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--browser',type=Path,required=True)
    parser.add_argument('--served-root',type=Path,required=True)
    args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=args.served_root))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=str(args.browser))
            for touch in (False,True):
                page=browser.new_page(viewport={'width':390 if touch else 1280,'height':850},has_touch=touch,is_mobile=touch)
                verify(page,f'http://127.0.0.1:{server.server_port}',touch)
                page.close()
            browser.close()
    finally:
        server.shutdown()


if __name__=='__main__':
    main()
