"""Real site complaint and repair forms using only synthetic accounts and payloads."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import expect, sync_playwright

TEXT = 'The synthetic website issue still needs attention.'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def pick(request, name):
    request.get_by_role('combobox', name='What can we help with?').fill(name)
    request.get_by_role('option', name=re.compile(re.escape(name), re.I)).first.click()


def verify(page, url, signed_in):
    writes, errors = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.route('**/api/config',lambda route:route.fulfill(json={'apiVersion':1,'booking':{'available':signed_in}}))
    page.route('**/api/session',lambda route:route.fulfill(json={
        'authenticated':signed_in,'signInUrl':'/mock-signin','signOutUrl':'/mock-signout',
        'user':{'id':'qa','name':'Practice Tester','email':'test@example.invalid'},'csrfToken':'synthetic'
    }))
    page.route('**/api/profile',lambda route:route.fulfill(json={'ready':True}))
    def requests(route):
        if route.request.method != 'POST':
            route.fulfill(json={'requests':[{'id':'qa',**writes[-1],'reference':'INTA-QA'}] if writes else []})
            return
        writes.append(route.request.post_data_json)
        route.fulfill(status=201,json={'request':{'id':'qa',**writes[-1],'reference':'INTA-QA','createdAt':'2026-12-02T12:00:00Z'}})
    page.route('**/api/requests',requests)
    page.goto(url,wait_until='networkidle')
    page.get_by_role('button',name=re.compile('Let’s get it working')).click()
    request=page.locator('#request-dialog')
    request.locator('#request-message').fill(TEXT)
    request.locator('[name=mode][value=onsite]').check()
    request.locator('[name=customerType][value=business]').check()
    request.get_by_role('button',name=re.compile('A good time')).click()
    dt=request.locator('#request-date'); tm=request.locator('#request-time')
    published_date=page.evaluate("""async()=>{const {mountainDate}=await import('./domain.mjs');return mountainDate(new Date(Date.now()+86400000*9));}""")
    dt.fill(published_date);tm.select_option('evening')
    request.locator('#request-back').click()
    pick(request,'Feedback or complaint')
    request.get_by_role('button',name=re.compile('Contact details')).click()
    expect(dt).to_be_hidden();expect(dt).to_be_disabled()
    expect(tm).to_be_hidden();expect(tm).to_be_disabled()
    expect(request.locator('#request-message')).to_have_value(TEXT)
    request.locator('#request-back').click()
    pick(request,'Wi-Fi')
    request.get_by_role('button',name=re.compile('A good time')).click()
    expect(dt).to_be_visible();expect(dt).to_have_value(published_date)
    expect(tm).to_have_value('evening')
    expect(request.locator('[name=mode][value=onsite]')).to_be_checked()
    expect(request.locator('[name=customerType][value=business]')).to_be_checked()
    request.locator('#request-back').click()
    pick(request,'Feedback or complaint')
    request.get_by_role('button',name=re.compile('Contact details')).click()
    request.locator('#request-name').fill('Practice Tester')
    request.locator('#request-email').fill('test@example.invalid')
    request.get_by_role('button',name=re.compile('Review request')).click()
    review=request.locator('#request-review')
    expect(review).to_contain_text(TEXT)
    expect(review).not_to_contain_text(re.compile('best time|evening|appointment',re.I))
    request.locator('[name=consent]').check()
    request.get_by_role('button',name='Save feedback' if signed_in else 'Prepare feedback email').click()
    confirmation=request.locator('#request-success')
    expect(confirmation).to_contain_text('Your feedback is saved.' if signed_in else 'Your feedback is ready to send.')
    expect(confirmation).not_to_contain_text(re.compile('appointed|appointment|booked',re.I))
    href=confirmation.get_by_role('link',name='Email INTA' if signed_in else 'Open email app').get_attribute('href')
    body=parse_qs(urlsplit(href).query)['body'][0]
    assert TEXT in body and all(word not in body.lower() for word in ['evening','preferred date','appointment']),body
    if signed_in:
        assert len(writes)==1 and writes[0]['service']=='feedback',writes
        assert writes[0]['preferredDate']=='' and writes[0]['preferredTime']=='anytime',writes
        assert writes[0]['mode']=='remote' and writes[0]['customerType']=='household',writes
        confirmation.get_by_role('button',name='View my requests').click()
        entry=page.locator('#request-list .request-item')
        expect(entry).to_contain_text('Saved privately. Not sent to staff.')
        expect(entry).not_to_contain_text(re.compile('remote help|appointment|evening',re.I))
    else:
        assert not writes,writes
    assert not errors,errors
    print(f'PASS {"saved feedback" if signed_in else "guest draft"}: timing excluded, repair preferences restored, no real outbound message',flush=True)


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--browser',required=True);p.add_argument('--served-root',type=Path,default=Path(__file__).resolve().parents[1]);a=p.parse_args()
    s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(a.served_root)))
    threading.Thread(target=s.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path=a.browser)
            for width,height,touch,signed_in in [(1440,960,False,False),(390,844,True,True)]:
                ctx=b.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                verify(ctx.new_page(),f'http://127.0.0.1:{s.server_port}/',signed_in)
                ctx.close()
            b.close()
    finally:
        s.shutdown();s.server_close()


if __name__=='__main__':main()
