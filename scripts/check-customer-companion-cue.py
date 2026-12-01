"""Check placement and handoff on the built customer page with Chromium."""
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
            expect(page.locator('.page-companion')).to_have_attribute('data-loaded','true')
            greeting=page.get_by_role('button',name='Close companion speech bubble')
            if greeting.is_visible(): greeting.click()
            wifi=page.locator('[data-service="wifi"][data-help]')
            wifi.scroll_into_view_if_needed()
            expect(wifi).not_to_have_attribute('title',wifi.get_attribute('data-help'))
            wifi.focus() if phone else wifi.hover()
            bubble=page.locator('.page-companion .companion-bubble')
            pointer=page.locator('.page-companion .companion-bubble-pointer')
            actor=page.locator('.page-companion .companion-actor')
            expect(bubble).to_contain_text('Wi-Fi dropouts')
            expect(pointer).to_be_visible()
            b,a,t=[element.bounding_box() for element in (bubble,actor,pointer)]
            direction=bubble.get_attribute('data-direction')
            px,py=t['x']+t['width']/2,t['y']+t['height']/2
            edge={'Up':(py,b['y']+b['height']),'Down':(py,b['y']),
                  'Left':(px,b['x']+b['width']),'Right':(px,b['x'])}[direction]
            assert abs(edge[0]-edge[1])<=1, (direction,a,b,t)
            assert {'Up':b['y']+b['height']<=a['y'],'Down':b['y']>=a['y']+a['height'],
                    'Left':b['x']+b['width']<=a['x'],'Right':b['x']>=a['x']+a['width']}[direction], (direction,a,b)
            assert b['x']>=0 and b['y']>=0 and b['x']+b['width']<=width and b['y']+b['height']<=height, b
            # Activate the action within the actual bubble, then check modal focus and stale-cue cleanup.
            bubble.get_by_role('button',name='Solve a problem').click()
            dialog=page.locator('#help-dialog')
            expect(dialog).to_be_visible()
            assert page.evaluate("document.querySelector('#help-dialog').contains(document.activeElement)")
            expect(bubble).not_to_be_visible()
            expect(pointer).not_to_be_visible()
            page.keyboard.press('Escape')
            expect(dialog).not_to_be_visible()
            assert not errors,errors
            ctx.close()
            print(f'{width}x{height}: Wi-Fi cue points {direction.lower()} to the actual bubble; help opens and clears the old cue')
    server.shutdown()
