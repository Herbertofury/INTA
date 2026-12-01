"""Verify out-of-order customer account reads using synthetic identities and the built site."""
import argparse
import functools
import http.server
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser',required=True)
parser.add_argument('--client',type=Path,default=Path('dist/client'))
parser.add_argument('--graphical',action='store_true',help='Boot KolibriOS and verify its real graphical display.')
args=parser.parse_args()

class Fixture(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Fixture,directory=args.client.resolve())) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    address=f'http://127.0.0.1:{server.server_port}/'
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=args.browser)
        for width,height in [(1366,900),(390,844)]:
            page=b.new_page(viewport={'width':width,'height':height})
            page.set_default_timeout(8_000)
            held_sessions=[]
            held_requests=[]
            signed=True
            request_mode='initial'
            record={'id':'case','reference':'INTA-FIXTURE','service':'wifi','mode':'remote','preferredDate':'','preferredTime':'anytime','message':'Synthetic appointment draft.'}
            def handle(route):
                url=route.request.url
                if not url.startswith(address) or route.request.method!='GET':
                    route.abort()
                elif url.endswith('/api/config'):
                    route.fulfill(json={'apiVersion':1,'booking':{'available':True}})
                elif url.endswith('/api/session'):
                    if len(held_sessions)==0: held_sessions.append(route)
                    else: route.fulfill(json={'authenticated':signed,'user':{'name':'Fixture Current','email':'guest@example.invalid'},'signInUrl':'/login','signOutUrl':'/logout'})
                elif url.endswith('/api/requests'):
                    if request_mode=='hold' and not held_requests: held_requests.append(route)
                    else: route.fulfill(json={'requests':[dict(record,reference='INTA-NEWEST')]})
                else: route.continue_()
            page.route('**/*',handle)
            page.goto(address+'#account')
            expect(page.get_by_role('status').filter(has_text='Checking your account')).to_be_visible()
            page.wait_for_function("document.documentElement.dataset.view==='account'")
            for _ in range(40):
                if held_sessions: break
                page.wait_for_timeout(25)
            assert held_sessions
            page.evaluate("location.hash='home'")
            expect(page.locator('#account-content')).to_be_empty()
            page.evaluate("location.hash='account'")
            expect(page.get_by_role('heading',name='Welcome, Fixture.')).to_be_visible()
            held_sessions[0].fulfill(json={'authenticated':False,'signInUrl':'/login'})
            expect(page.locator('#request-list')).to_contain_text('INTA-NEWEST')
            request_mode='hold'
            refresh=page.get_by_role('button',name='Refresh requests')
            refresh.click()
            for _ in range(40):
                if held_requests: break
                page.wait_for_timeout(25)
            assert held_requests
            refresh.click()
            expect(page.locator('#request-list')).to_contain_text('INTA-NEWEST')
            held_requests[0].fulfill(json={'requests':[dict(record,reference='INTA-STALE')]})
            page.wait_for_load_state('networkidle')
            expect(page.locator('#request-list')).to_contain_text('INTA-NEWEST')
            expect(page.locator('#request-list')).not_to_contain_text('INTA-STALE')
            page.evaluate("location.hash='home'")
            expect(page.locator('#account-content')).to_be_empty()
            page.close()
            print(f'{width}×{height}: old account and request replies cannot replace current data',flush=True)
    server.shutdown()
