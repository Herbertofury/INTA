"""Check the guest request handoff without sending or booking anything."""
import argparse
import functools
import http.server
import pathlib
import threading

from playwright.sync_api import expect, sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser',required=True)
parser.add_argument('--client',type=pathlib.Path,default=pathlib.Path('dist/client'))
args=parser.parse_args()

class Fixture(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Fixture,directory=args.client.resolve())) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    address=f'http://127.0.0.1:{server.server_port}/'
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,executable_path=args.browser)
        for width,height in [(1440,900),(390,844),(320,600)]:
            phone=width<600
            ctx=browser.new_context(viewport={'width':width,'height':height},is_mobile=phone,has_touch=phone,reduced_motion='reduce')
            ctx.route('**/*',lambda route: route.continue_() if route.request.url.startswith(address) and route.request.method=='GET' else route.abort())
            page=ctx.new_page()
            errors=[]
            page.on('pageerror',lambda error: errors.append(str(error)))
            page.goto(address)
            page.locator('.hero-actions [data-action=schedule]').click()
            dialog=page.locator('#request-dialog')
            expect(dialog).to_be_visible()
            issue='Intermittent Wi-Fi failure. Keep all these details. '+('Résumé, cafés, and intermittent outages. '*50)
            page.locator('#request-message').fill(issue)
            page.locator('#request-next').click()
            page.locator('#request-name').fill('Test Guest')
            page.locator('#request-email').fill('guest@example.invalid')
            page.locator('#request-next').click()
            dialog.locator('[name=consent]').check()
            dialog.get_by_role('button',name='Prepare email request').click()
            heading=dialog.get_by_role('heading',name='Your request is ready to send.')
            expect(heading).to_be_focused()
            expect(dialog.get_by_role('link',name='Call INTA')).to_have_attribute('href','tel:+17206219202')
            from urllib.parse import parse_qs, urlsplit
            draft=dialog.get_by_role('link',name='Open email app').get_attribute('href')
            assert issue.rstrip() in parse_qs(urlsplit(draft).query)['body'][0]
            page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('Denied by fixture'))}})")
            dialog.get_by_role('button',name='Copy request').click()
            box=dialog.get_by_role('textbox',name='Select and copy your full request')
            expect(box).to_be_focused()
            assert issue.rstrip() in box.input_value()
            assert box.evaluate("(el) => el.selectionStart===0&&el.selectionEnd===el.value.length")
            expect(dialog.locator('#request-copy-status')).to_contain_text('full request is selected')
            dialog.get_by_role('button',name='Edit').click()
            expect(dialog.locator('#request-review')).to_be_focused()
            assert issue.rstrip() in dialog.locator('#request-review').inner_text()
            page.locator('#request-back').click()
            expect(page.locator('#request-email')).to_have_value('guest@example.invalid')
            assert not errors,errors
            ctx.close()
            print(f'{width}x{height}: guest email draft and direct callback route, exact clipboard fallback, and edit preservation')
    server.shutdown()
