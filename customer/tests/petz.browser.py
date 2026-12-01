"""Visible interaction regression for page-level GameSync Petz (no commercial assets)."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser', required=True)
    ap.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    opts=ap.parse_args()
    handler=partial(Handler,directory=str(opts.served_root))
    server=ThreadingHTTPServer(('127.0.0.1',0),handler)
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=opts.browser,headless=True,args=['--no-sandbox'])
            for width,height,motion,touch in [(1440,960,'no-preference',False),(390,844,'no-preference',True),(390,844,'reduce',True)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},reduced_motion=motion,has_touch=touch)
                page=ctx.new_page()
                requests=[]
                errors=[]
                page.on('request',lambda req: requests.append(req.url))
                page.on('pageerror',lambda error: errors.append(str(error)))
                page.goto(url,wait_until='networkidle')
                spawn=page.get_by_role('button',name='Play with a pet')
                expect(spawn).to_be_visible()
                assert not any('/assets/petz/' in req or req.endswith('/petz.js') or req.endswith('/petz.css') for req in requests),requests
                assert page.locator('.gs-petz-container').count()==0
                spawn.tap() if touch else spawn.click()
                own=page.get_by_role('region',name='GameSync Petz preview')
                companion=page.locator('.inta-petz-layer .gs-petz-container')
                expect(companion).to_be_visible()
                companion.locator('img').evaluate('(image) => image.decode()')
                node=companion.bounding_box()
                assert node and 52<=node['width']<=56 and 0<=node['x'] and node['x']+node['width']<=width
                assert companion.evaluate('(node) => getComputedStyle(node).position==="fixed" && node.parentNode.parentNode===document.body')
                if motion=='no-preference':
                    page.wait_for_function('Math.abs(document.querySelector(".gs-petz-container").getBoundingClientRect().x - '+str(node['x'])+')>=4')
                else:
                    page.wait_for_timeout(450)
                    assert companion.bounding_box()['x']==node['x']
                own.get_by_role('button',name='Pet',exact=True).click()
                expect(own.get_by_role('status')).to_have_text('Your pet is purring.')
                expect(companion.locator('img')).to_have_attribute('src',url+'assets/petz/cat-purr.svg')
                own.get_by_role('button',name='Toss toy').click()
                expect(page.locator('.inta-petz-toy[data-caught="true"]')).to_be_visible()
                expect(own.get_by_role('status')).to_contain_text('Caught it!')
                assert not any('/assets/petz/' in req and not req.startswith(url) for req in requests),requests
                page.get_by_role('button',name='Privacy',exact=True).click()
                expect(companion).to_be_hidden()
                page.keyboard.press('Escape')
                expect(companion).to_be_visible()
                own.get_by_role('button',name='Dismiss',exact=True).click()
                expect(companion).to_have_count(0)
                expect(spawn).to_have_attribute('aria-expanded','false')
                expect(spawn).to_be_focused()
                spawn.click()
                expect(companion).to_have_count(1)
                own.get_by_role('button',name='Dismiss',exact=True).click()
                assert not errors,errors
                print(f'PASS {width}x{height} {motion}: lazy, fixed at 54px, roams or stays still, pet/purr, catches toy, modal pause, dismiss returns focus, can re-adopt')
                ctx.close()
            browser.close()
    finally:
        server.shutdown(); server.server_close()

if __name__=='__main__': main()

