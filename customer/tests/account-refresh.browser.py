"""My space keeps verified records through a failed refresh, using fake accounts only."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def record(id, text):
    return {'id':id,'reference':'INTA-QA-'+id,'service':'printer','mode':'remote',
            'preferredDate':'','preferredTime':'anytime','message':text}


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page, url, touch):
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    owner={'id':'qa','name':'Practice Tester','email':'test@example.invalid'}
    page.route('**/api/config',lambda route:route.fulfill(json={'apiVersion':1,'booking':{'available':True}}))
    session={'authenticated':True,'user':owner,'csrfToken':'synthetic',
             'signInUrl':'/mock-signin','signOutUrl':'/mock-signout'}
    page.route('**/api/session',lambda route:route.fulfill(json=session))
    page.route('**/api/profile',lambda route:route.fulfill(json={'ready':True}))
    requests, deletes = [], []
    def read(route):
        assert route.request.method=='GET'
        requests.append(route)
    def delete(route):
        assert route.request.method=='DELETE'
        deletes.append(route.request.url.rsplit('/',1)[-1])
        route.fulfill(status=204)
    page.route('**/api/requests',read)
    page.route('**/api/requests/*',delete)
    def pending(count=1):
        for _ in range(150):
            if len(requests)>=count:
                return
            page.wait_for_timeout(20)
        raise AssertionError(f'Expected {count} request(s); received {len(requests)}')
    def click(locator):
        locator.tap() if touch else locator.click()
    page.goto(url+'#account')
    status=page.locator('#request-list-status')
    btn=page.get_by_role('button',name='Refresh requests')
    rows=page.locator('.request-item')
    first=page.locator('[data-delete-request="A"]')
    request_help=page.get_by_role('button',name=re.compile('Request a little help'))
    expect(status).to_have_text('Checking your requests…')
    a=record('A','Synthetic original detail')
    b=record('B','Synthetic second detail')
    pending()
    requests.pop(0).fulfill(json={'requests':[a,b]})
    expect(rows).to_have_count(2)
    expect(status).to_have_text('2 saved requests.')

    click(btn)
    expect(status).to_have_text('Checking your requests…')
    expect(rows).to_have_count(2)
    click(btn)
    first.focus()
    assert len(requests)==1
    pending()
    requests.pop(0).fulfill(status=503,content_type='text/html',body='<p>Fixture outage</p>')
    expect(status).to_have_text('Could not refresh. Showing the last loaded requests.')
    expect(first).to_be_focused()
    expect(rows).to_have_count(2)

    click(btn)
    expect(status).to_have_text('Checking your requests…')
    first.focus()
    pending()
    requests.pop(0).fulfill(json={'requests':[record('A','Synthetic updated detail'),b]})
    expect(rows.first).to_contain_text('Synthetic updated detail')
    expect(first).to_be_focused()

    click(btn)
    expect(status).to_have_text('Checking your requests…')
    click(request_help)
    expect(page.locator('#request-dialog')).to_be_visible()
    page.locator('#request-dialog [data-close-dialog]').click()
    click(first)
    click(page.get_by_role('button',name='Delete request',exact=True))
    expect(first).to_have_count(0)
    assert deletes==['A']
    expect(btn).to_be_focused()
    # Resolve the older read after the delete: the deleted record must not return.
    page.wait_for_function("document.querySelector('#request-list').getAttribute('aria-busy')==='true'")
    pending(2)
    requests.pop(0).fulfill(json={'requests':[a,b]})
    pending()
    requests.pop(0).fulfill(status=503,content_type='text/html',body='<p>Fixture outage</p>')
    expect(rows).to_have_count(1)
    expect(status).to_have_text('Could not refresh. Showing the last loaded requests.')
    expect(rows.first).to_contain_text('Synthetic second detail')

    click(btn)
    expect(status).to_have_text('Checking your requests…')
    pending()
    click(page.locator('[data-delete-request="B"]'))
    expect(page.get_by_role('button',name='Delete request',exact=True)).to_be_visible()
    requests.pop(0).fulfill(status=401,json={'error':{'message':'Fixture signed out'}})
    expect(status).to_contain_text('Your requests are hidden.')
    expect(rows).to_have_count(0)
    assert 'Synthetic second detail' not in page.content()
    expect(page.get_by_role('button',name='Delete request',exact=True)).to_be_hidden()
    session.update(authenticated=False,user=None)
    click(btn)
    expect(page.get_by_role('link',name='Sign in with ChatGPT')).to_be_visible()
    expect(page.locator('#account-title')).to_be_focused()
    assert not requests and deletes==['A']
    print(f'PASS {"touch" if touch else "keyboard"}: read retry keeps focus, delete stays deleted, sign-out clears private rows')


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
            for width,height,touch in [(1280,900,False),(390,844,True)]:
                page=browser.new_page(viewport={'width':width,'height':height},has_touch=touch,is_mobile=touch)
                verify(page,f'http://127.0.0.1:{server.server_port}/',touch)
                page.close()
            browser.close()
    finally:
        server.shutdown()
