"""My space distinguishes a missing backend from a recoverable outage."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page, url, touch):
    state={'config':503,'session':503}
    reads=[]
    def config(route):
        reads.append('config')
        if state['config']==200:
            route.fulfill(json={'apiVersion':1,'booking':{'available':True}})
        else:
            route.fulfill(status=state['config'],content_type='text/html',body='<p>Fixture</p>')
    def session(route):
        reads.append('session')
        if state['session']==200:
            route.fulfill(json={'authenticated':False,'signInUrl':'/mock-signin','signOutUrl':'/mock-signout'})
        else:
            route.fulfill(status=state['session'],json={'error':'Fixture'})
    page.route('**/api/config',config)
    page.route('**/api/session',session)
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    def click(locator):
        locator.tap() if touch else locator.click()
    page.goto(url+'#account')
    heading=page.locator('#account-title')
    panel=page.locator('#account-content')
    retry=panel.get_by_role('button',name='Try My space again')
    title='My space is unavailable right now.'
    expect(heading).to_have_text(title)
    expect(panel.get_by_role('link',name='Open private preview')).to_have_count(0)
    click(panel.get_by_role('button',name='Call or email'))
    info=page.locator('#info-dialog')
    expect(info.locator('.contact-options a[href^="tel:"]')).to_be_visible()
    expect(info.locator('.contact-options a[href^="mailto:"]')).to_be_visible()
    click(info.get_by_role('button',name='Start a request'))
    request=page.locator('#request-dialog')
    expect(request).to_be_visible()
    request.locator('#request-message').fill('This is an unsent synthetic request.')
    click(request.get_by_role('button',name='Close service request'))

    state['config']=200
    click(retry)
    expect(heading).to_have_text(title)
    expect(heading).to_be_focused()
    expect(panel.get_by_role('link',name='Sign in with ChatGPT')).to_have_count(0)
    assert reads==['config','config','session']

    state['session']=200
    click(retry)
    expect(panel.get_by_role('link',name='Sign in with ChatGPT')).to_have_attribute('href','/mock-signin')
    expect(heading).to_be_focused()
    click(panel.get_by_role('button',name='Get help without signing in'))
    expect(request.locator('#request-message')).to_have_value('This is an unsent synthetic request.')
    click(request.get_by_role('button',name='Close service request'))

    state['config']=404
    page.reload()
    expect(panel.get_by_role('link',name='Open private preview')).to_have_attribute(
        'href','https://inta-computer-services.workspace-902914.chatgpt.site/#account')
    expect(retry).to_have_count(0)
    assert reads.count('session')==2
    print('PASS '+('touch' if touch else 'desktop')+': outage can retry, guest draft survives, static mirror keeps preview link')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--browser',type=Path,required=True)
    parser.add_argument('--served-root',type=Path,required=True)
    args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=args.served_root))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            b=p.chromium.launch(executable_path=str(args.browser))
            for touch in (False,True):
                page=b.new_page(viewport={'width':390 if touch else 1280,'height':850},has_touch=touch,is_mobile=touch)
                verify(page,f'http://127.0.0.1:{server.server_port}/',touch)
                page.close()
            b.close()
    finally:
        server.shutdown()
