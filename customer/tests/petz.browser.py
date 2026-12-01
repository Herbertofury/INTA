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
                # Real pointer input on the site sprite, not only the accessibility button.
                x,y=(companion.bounding_box()[k]+27 for k in ('x','y'))
                if touch:
                    page.touchscreen.tap(x,y)
                else:
                    page.mouse.move(x,y)
                    page.mouse.down()
                    page.mouse.move(x+10,y+2,steps=3)
                    page.mouse.up()
                expect(own.get_by_role('status')).to_have_text('Your pet is purring.')
                expect(companion.locator('img')).to_have_attribute('src',url+'assets/petz/cat-purr.svg')
                own.get_by_role('button',name='Toss toy').click()
                expect(page.locator('.inta-petz-toy[data-caught="true"]')).to_be_visible()
                expect(own.get_by_role('status')).to_contain_text('Caught it!')
                # Carry moves the exact pet; release lands it instead of moving the site.
                if motion == 'no-preference':
                    x,y=(companion.bounding_box()[k]+27 for k in ('x','y'))
                    target=(max(29,min(width-29,x+77)),max(30,y-105))
                    if touch:
                        cdp=ctx.new_cdp_session(page)
                        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
                        expect(companion).to_have_class('gs-petz-container dragging')
                        cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':target[0],'y':target[1]}]})
                    else:
                        page.mouse.move(x,y)
                        page.mouse.down(button='right')
                        expect(companion).to_have_class('gs-petz-container dragging')
                        page.mouse.move(*target,steps=5)
                    carried=companion.bounding_box()
                    assert abs(carried['y']+27-target[1])<8,carried
                    assert abs(carried['x']+27-target[0])<8,carried
                    if touch: cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
                    else: page.mouse.up(button='right')
                    expect(companion).not_to_have_class('gs-petz-container dragging')
                    expect(own.get_by_role('status')).to_have_text('Four paws back down.')
                    page.wait_for_function('y => document.querySelector(".gs-petz-container").getBoundingClientRect().top > y + 60',arg=carried['y'])
                else:
                    ctx_page=ctx.new_cdp_session(page)
                    x,y=(companion.bounding_box()[k]+27 for k in ('x','y'))
                    ctx_page.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
                    page.wait_for_timeout(420)
                    expect(companion).not_to_have_class('gs-petz-container dragging')
                    ctx_page.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
                assert not any('/assets/petz/' in req and not req.startswith(url) for req in requests),requests
                page.get_by_role('button',name='Privacy',exact=True).click()
                expect(companion).to_be_hidden()
                page.keyboard.press('Escape')
                expect(companion).to_be_visible()
                expect(page.locator('.hero-actions .quiet-call')).to_have_attribute('href','tel:+17206219202')
                page.locator('.hero-actions [data-action=schedule]').click()
                expect(page.locator('#request-dialog')).to_be_visible()
                expect(companion).to_be_hidden()
                page.keyboard.press('Escape')
                expect(companion).to_be_visible()
                own.get_by_role('button',name='Dismiss',exact=True).click()
                expect(companion).to_have_count(0)
                expect(spawn).to_have_attribute('aria-expanded','false')
                expect(spawn).to_be_focused()
                requests.clear()
                page.reload(wait_until='networkidle')
                expect(companion).to_have_count(0)
                assert not any('/assets/petz/' in req or req.endswith('/petz.js') or req.endswith('/petz.css') for req in requests),requests
                spawn.click()
                expect(companion).to_have_count(1)
                expect(own.get_by_role('status')).to_have_text('Your pet remembers you in this tab.')
                if motion == 'no-preference':
                    page.emulate_media(reduced_motion='reduce')
                    expect(companion).to_have_count(1)
                    expect(own.get_by_text('Tap the pet or use Pet.',exact=False)).to_be_visible()
                own.get_by_role('button',name='Pet',exact=True).focus()
                page.keyboard.press('Enter')
                expect(own.get_by_role('status')).to_have_text('Your pet is purring.')
                own.get_by_role('button',name='Dismiss',exact=True).click()
                assert not errors,errors
                print(f'PASS {width}x{height} {motion}: no preload, direct petting/touch, toy, carry/land or reduced-motion tap, modal pause, tab memory, live motion change, keyboard, dismiss',flush=True)
                ctx.close()
            browser.close()
    finally:
        server.shutdown(); server.server_close()

if __name__=='__main__': main()

