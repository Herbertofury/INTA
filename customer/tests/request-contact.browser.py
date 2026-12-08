"""Verify phone-only guest and private requests without sending or booking anything."""
import argparse
import functools
import re
import threading
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


CALLBACK='+44 20 7946 0958'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page, url, touch, signed_in):
    writes=[]
    def save(route):
        assert route.request.method=='POST'
        writes.append(route.request.post_data_json)
        route.fulfill(status=201,json={'request':{**writes[-1],'reference':'INTA-QA-CONTACT','createdAt':'2026-12-02T15:00:00Z'}})
    if signed_in:
        page.route('**/api/config',lambda route:route.fulfill(json={'apiVersion':1,'booking':{'available':True}}))
        page.route('**/api/session',lambda route:route.fulfill(json={'authenticated':True,'csrfToken':'example',
            'user':{'id':'sample','name':'Practice Tester','email':'test@example.invalid'}}))
    else:
        page.route('**/api/config',lambda route:route.fulfill(status=404))
    page.route('**/api/requests',save)
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.clock.set_fixed_time(datetime(2026,12,2,6,59,tzinfo=timezone.utc))
    page.goto(url,wait_until='networkidle')
    def click(locator):
        locator.tap() if touch else locator.click()
    links=page.locator('a[href="tel:+17206219202"]').filter(has_text='+1 720-621-9202')
    assert links.count()>=1
    click(page.get_by_role('button',name=re.compile('Let’s get it working')))
    dialog=page.locator('#request-dialog')
    dialog.locator('#request-message').fill('Synthetic callback: a printer is not working.')
    click(dialog.locator('#request-next'))
    name,email,phone,mode=[dialog.locator('#request-'+id) for id in ('name','email','phone','contact')]
    name.fill('Practice Tester')
    email.fill('')
    expect(email).to_have_js_property('required',True)
    expect(phone).to_have_js_property('required',False)
    expect(dialog.locator('#request-phone-note')).to_be_hidden()
    click(dialog.locator('#request-next'))
    expect(email).to_be_focused()
    mode.select_option('phone')
    expect(email).to_have_js_property('required',False)
    expect(dialog.locator('#request-email-optional')).to_be_visible()
    expect(phone).to_have_js_property('required',True)
    expect(phone).to_have_accessible_description('Outside the US? Include your country code, starting with +.')
    click(dialog.locator('#request-next'))
    expect(phone).to_be_focused()
    expect(dialog.locator('#form-error')).to_contain_text('add a phone number')
    phone.fill(CALLBACK)
    mode.select_option('email')
    click(dialog.locator('#request-next'))
    expect(email).to_be_focused()
    expect(phone).to_have_value(CALLBACK)
    mode.select_option('phone')
    date=dialog.locator('#request-date')
    expect(date).to_have_attribute('min','2026-12-01')
    expect(date).to_have_attribute('max','2027-12-02')
    date.fill('2026-12-01')
    page.clock.set_fixed_time(datetime(2026,12,2,7,0,tzinfo=timezone.utc))
    click(dialog.locator('#request-next'))
    expect(date).to_have_attribute('min','2026-12-02')
    expect(date).to_be_focused()
    expect(dialog.locator('#form-error')).to_contain_text('future date in Colorado')
    expect(phone).to_have_value(CALLBACK)
    assert not writes
    date.fill('2027-12-03')
    click(dialog.locator('#request-next'))
    expect(date).to_be_focused()
    expect(dialog.locator('#form-error')).to_contain_text('within the next year')
    date.fill('2026-12-02')
    click(dialog.locator('#request-next'))
    expect(dialog.locator('#request-review')).to_contain_text('December 2, 2026')
    expect(dialog.locator('#request-review')).to_contain_text('Phone · '+CALLBACK)
    expect(dialog.locator('#request-review')).to_be_focused()
    dialog.locator('[name=consent]').check()
    chosen='2026-12-02'
    if not signed_in:
        page.clock.set_fixed_time(datetime(2026,12,3,7,0,tzinfo=timezone.utc))
        click(dialog.locator('#request-submit'))
        expect(dialog.locator('#request-success')).to_be_hidden()
        expect(dialog.locator('#form-error')).to_contain_text('That date has passed in Colorado')
        expect(date).to_be_focused()
        expect(date).to_have_value(chosen)
        expect(phone).to_have_value(CALLBACK)
        chosen='2026-12-03'
        date.fill(chosen)
        click(dialog.locator('#request-next'))
        expect(dialog.locator('[name=consent]')).to_be_checked()
    click(dialog.locator('#request-submit'))
    receipt=dialog.locator('#request-success')
    if signed_in:
        expect(receipt).to_contain_text('Your request is saved.')
        assert len(writes)==1 and writes[0]['email']=='' and writes[0]['phone']==CALLBACK
        assert writes[0]['contactMethod']=='phone' and writes[0]['consent']
        assert writes[0]['preferredDate']=='2026-12-02' and writes[0]['timezone']=='America/Denver'
    else:
        href=receipt.get_by_role('link',name='Open email app').get_attribute('href')
        query=parse_qs(urlsplit(href).query)['body'][0]
        assert 'Email: Not supplied' in query and 'Phone: '+CALLBACK in query
        assert f'Preferred date: {chosen}' in query and 'Mountain Time' in query
        assert 'not a confirmed appointment' in query and not writes
    print('PASS international callback: '+('private synthetic save' if signed_in else 'guest unsent draft')+' accepts phone without email; email mode requires email; Colorado date rolls over without losing the draft')


def verify_long_guest(page,url,touch,signed=False):
    writes=[]
    page.on('request',lambda request:writes.append(request.url) if request.method not in ('GET','HEAD') else None)
    if signed:
        page.route('**/api/config',lambda route:route.fulfill(json={'apiVersion':1,'booking':{'available':True}}))
        page.route('**/api/session',lambda route:route.fulfill(json={'authenticated':True,'csrfToken':'fixture',
            'user':{'id':'fixture','name':'Test Fixture','email':'test@example.invalid'}}))
        page.route('**/api/requests',lambda route:route.fulfill(status=201,json={'request':{
            **route.request.post_data_json,'reference':'INTA-QA-LONG','createdAt':'2026-12-02T15:00:00Z'}}))
    else:
        page.route('**/api/config',lambda route:route.fulfill(status=404))
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));
    Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>Promise.reject(new Error('fixture'))},configurable:true});""")
    page.goto(url,wait_until='networkidle')
    def click(locator):
        locator.tap() if touch else locator.click()
    click(page.get_by_role('button',name='Let’s get it working'))
    dialog=page.locator('#request-dialog')
    original=('Printer papier 東京 résumé & 😊\n'*49)+'TAIL-KEPT-22'
    dialog.locator('#request-message').fill(original)
    click(dialog.locator('#request-next'))
    dialog.locator('#request-name').fill('Test Fixture')
    dialog.locator('#request-email').fill('test@example.invalid')
    click(dialog.locator('#request-next'))
    dialog.locator('[name=consent]').check()
    click(dialog.locator('#request-submit'))
    handoff=dialog.locator('#request-success')
    expect(handoff).to_contain_text('No technician has been notified.' if signed else 'Nothing has been sent or booked yet.')
    expect(handoff).to_contain_text('address and subject only' if signed else 'just the address and subject')
    target=urlsplit(handoff.get_by_role('link',name='Email INTA' if signed else 'Open email app').get_attribute('href'))
    assert target.scheme=='mailto' and target.path=='herb@intacomputerservices.com'
    assert 'subject' in parse_qs(target.query) and 'body' not in parse_qs(target.query)
    box=handoff.get_by_role('textbox',name='Complete request to copy' if signed else 'Select and copy your full request')
    expect(box).to_be_visible()
    full=box.input_value()
    assert original in full and 'not a confirmed appointment' in full
    click(handoff.get_by_role('button',name='Copy full request' if signed else 'Copy request'))
    expect(box).to_be_focused()
    assert box.evaluate('el=>el.selectionEnd-el.selectionStart')==box.evaluate('el=>el.value.length')
    with page.expect_download() as info:
        click(handoff.get_by_role('button',name='Save a copy' if signed else 'Save draft as text'))
    if signed:
        assert info.value.suggested_filename=='INTA-INTA-QA-LONG.txt'
        assert original in info.value.path().read_text(encoding='utf-8')
        assert len(writes)==1,writes
        print('PASS '+('phone' if touch else 'desktop')+': long saved receipt keeps every note; no second write')
        return
    assert info.value.suggested_filename=='INTA-unsent-draft.txt'
    saved=info.value.path().read_text(encoding='utf-8')
    assert saved.startswith('UNSENT DRAFT') and '\n\n'+full+'\n' in saved
    click(handoff.get_by_role('button',name='Edit'))
    click(dialog.locator('#request-back'))
    click(dialog.locator('#request-back'))
    expect(dialog.locator('#request-message')).to_have_value(original)
    assert not writes,writes
    print('PASS '+('phone' if touch else 'desktop')+': long Unicode draft stays local, complete and editable; no outgoing writes')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--browser',type=Path,required=True)
    parser.add_argument('--served-root',type=Path,required=True)
    args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=args.served_root))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=str(args.browser))
            for touch,signed_in in [(False,False),(True,True)]:
                page=browser.new_page(viewport={'width':390 if touch else 1280,'height':850},has_touch=touch,is_mobile=touch)
                verify(page,f'http://127.0.0.1:{server.server_port}/',touch,signed_in)
                page.close()
            for touch in (False,True):
                for signed in (False,True):
                    page=browser.new_page(viewport={'width':390 if touch else 1280,'height':850},has_touch=touch,is_mobile=touch)
                    verify_long_guest(page,f'http://127.0.0.1:{server.server_port}/',touch,signed)
                    page.close()
            browser.close()
    finally:
        server.shutdown()
