"""Render and preserve a real reviewed request when the synthetic API fails."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import expect, sync_playwright

MESSAGE='Synthetic fallback test: Printer won’t connect — 修理'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page,url,touch,expired=False):
    payloads, keys, errors=[],[],[]
    def save(route):
        assert route.request.method=='POST'
        keys.append(route.request.headers['idempotency-key'])
        payloads.append(route.request.post_data_json)
        if len(keys)==1:
            if expired:
                route.fulfill(status=401,json={'error':{'code':'sign_in_required','message':'Fixture sign-out'}})
            elif touch:
                route.fulfill(status=200,json={'saved':True})  # No verifiable receipt.
            else:
                route.fulfill(status=503,content_type='text/html',body='<p>Temporary fixture failure</p>')
        else:
            route.fulfill(status=201,json={'request':{**payloads[-1],'reference':'INTA-QA-X','createdAt':'2026-12-02T12:00:00Z'}})
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route('**/api/config',lambda route:route.fulfill(json={'apiVersion':1,'booking':{'available':True}}))
    page.route('**/api/session',lambda route:route.fulfill(json={'authenticated':True,'csrfToken':'test-only',
        'user':{'id':'seen','name':'Practice Tester','email':'test@example.invalid'}}))
    page.route('**/api/requests',save)
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.goto(url,wait_until='networkidle')
    def click(locator):
        locator.tap() if touch else locator.click()
    click(page.get_by_role('button',name=re.compile('Let’s get it working')))
    dialog=page.locator('#request-dialog')
    dialog.locator('#request-message').fill(MESSAGE)
    click(dialog.get_by_role('button',name=re.compile('A good time')))
    expect(dialog.locator('#request-name')).to_be_focused()
    dialog.locator('#request-name').fill('Practice Tester')
    dialog.locator('#request-email').fill('test@example.invalid')
    review=dialog.get_by_role('button',name=re.compile('Review request'))
    summary=dialog.get_by_role('region',name='Request summary')
    click(review)
    expect(summary).to_be_focused()
    page.keyboard.press('Tab')
    expect(dialog.locator('[name=consent]')).to_be_focused()
    click(dialog.locator('#request-back'))
    expect(dialog.locator('#request-name')).to_be_focused()
    click(dialog.locator('#request-back'))
    expect(dialog.get_by_role('combobox',name='What can we help with?')).to_be_focused()
    expect(dialog.locator('#request-message')).to_have_value(MESSAGE)
    click(dialog.get_by_role('button',name=re.compile('A good time')))
    click(review)
    expect(summary).to_be_focused()
    dialog.locator('[name=consent]').check()
    submit=dialog.get_by_role('button',name='Save request',exact=True)
    click(submit)
    expect(dialog.locator('#form-error')).to_have_text('You’re no longer signed in. This attempt didn’t save. Your request is still here.' if expired else 'We could not confirm that this was saved.')
    if expired:
        expect(dialog.get_by_role('button',name='Prepare email request',exact=True)).to_be_enabled()
    prepare=dialog.get_by_role('button',name='Prepare an unsent draft')
    expect(prepare).to_be_visible()
    click(prepare)
    handoff=dialog.locator('#request-success')
    expect(handoff).to_contain_text('Check My space before sending')
    expect(handoff.get_by_role('heading')).to_be_focused()
    href=handoff.get_by_role('link',name='Open email app').get_attribute('href')
    assert MESSAGE in parse_qs(urlsplit(href).query)['body'][0]
    assert len(keys)==1
    click(handoff.get_by_role('button',name='Edit',exact=True))
    expect(dialog.locator('#request-review')).to_contain_text(MESSAGE)
    expect(dialog.locator('[name=consent]')).to_be_checked()
    if expired:
        assert len(keys)==1 and not errors
        click(dialog.get_by_role('button',name='Prepare email request',exact=True))
        expect(handoff.get_by_role('link',name='Open email app')).to_be_visible()
        assert len(keys)==1, 'The expired session attempted a second online write.'
        print('PASS expired sign-in: preserved the review and offered an unsent draft without retrying the write',flush=True)
        return
    click(submit)
    expect(handoff).to_contain_text('Your request is saved.')
    expect(handoff).to_contain_text('INTA-QA-X')
    assert len(keys)==2 and keys[0]==keys[1],keys
    assert payloads[0]==payloads[1] and not errors,(payloads,errors)
    print(f'PASS {"touch" if touch else "mouse"}: local draft after failed save; retry sent exact same synthetic request and key',flush=True)


def verify_changed_account(page,url):
    identity={'id':'old','name':'Old Session','email':'old@example.invalid'}
    pending=[]
    page.route('**/api/config',lambda route:route.fulfill(json={'apiVersion':1,'booking':{'available':True}}))
    page.route('**/api/session',lambda route:route.fulfill(json={'authenticated':True,'csrfToken':'fixture','user':identity}))
    page.route('**/api/profile',lambda route:route.fulfill(json={}))
    def switch_save(route):
        if route.request.method=='POST':
            pending.append(route)
        else:
            route.fulfill(json={'requests':[]})
    page.route('**/api/requests',switch_save)
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.goto(url,wait_until='networkidle')
    page.get_by_role('button',name=re.compile('Let’s get it working')).click()
    dialog=page.locator('#request-dialog')
    dialog.locator('#request-message').fill('Private test fixture from old session')
    dialog.get_by_role('button',name=re.compile('A good time')).click()
    dialog.locator('#request-name').fill('Old Session')
    dialog.locator('#request-email').fill('old@example.invalid')
    dialog.get_by_role('button',name=re.compile('Review request')).click()
    dialog.locator('[name=consent]').check()
    dialog.get_by_role('button',name='Save request',exact=True).click()
    expect(dialog.locator('#request-form')).to_have_attribute('aria-busy','true')
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    identity.update(id='new',name='New Session',email='new@example.invalid')
    page.get_by_role('link',name='My space',exact=True).click()
    expect(page.get_by_role('heading',name='Welcome, New.')).to_be_visible()
    assert len(pending)==1,pending
    pending[0].fulfill(status=201,json={'request':{**pending[0].request.post_data_json,
        'reference':'INTA-OLD-PRIVATE','createdAt':'2026-12-02T12:00:00Z'}})
    expect(dialog.locator('#request-form')).not_to_have_attribute('aria-busy','true')
    assert dialog.locator('#request-success').inner_text()==''
    page.get_by_role('button',name=re.compile('Request a little help')).click()
    expect(dialog.locator('#request-message')).to_have_value('')
    expect(dialog.locator('#request-name')).to_have_value('New Session')
    expect(dialog.locator('#request-email')).to_have_value('new@example.invalid')
    print('PASS: a delayed receipt cannot reappear after a verified account change',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser',required=True)
    ap.add_argument('--served-root',type=Path,required=True)
    args=ap.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.browser)
            for width,height,touch,expired in [(1280,800,False,False),(390,844,True,False),(1280,800,False,True),(390,844,True,True)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                verify(ctx.new_page(),f'http://127.0.0.1:{server.server_port}/',touch,expired)
                ctx.close()
            ctx=browser.new_context(viewport={'width':1280,'height':850},reduced_motion='reduce')
            verify_changed_account(ctx.new_page(),f'http://127.0.0.1:{server.server_port}/')
            ctx.close()
            browser.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
