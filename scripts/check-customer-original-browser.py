"""Verify the single website appearance against the built customer bundle."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def copyfile(self, source, output):
        try: super().copyfile(source, output)
        except (BrokenPipeError, ConnectionResetError): pass

def check(browser, origin, width, saved, device):
    ctx=browser.new_context(viewport={'width':width,'height':900},color_scheme=device,reduced_motion='reduce',service_workers='block')
    ctx.route('**/*',lambda route: route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
    if saved is not None:
        import json
        ctx.add_init_script("""if(!localStorage.getItem('fixture-seeded')){
          localStorage.setItem('fixture-seeded','1');
          localStorage.setItem('inta.customer.preferences.v1',JSON.stringify(%s));
        }""" % json.dumps(saved))
    page=ctx.new_page(); errors=[]
    page.on('pageerror',lambda problem:errors.append(str(problem)))
    page.goto(origin+'/')
    expect(page.locator('html')).to_have_attribute('data-theme','home')
    assert page.locator('html').evaluate("(el)=>getComputedStyle(el).getPropertyValue('--bg').trim()")=='#f6f1e9'
    if saved is not None:
        assert page.evaluate("JSON.parse(localStorage.getItem('inta.customer.preferences.v1'))")=={k:v for k,v in saved.items() if k!='theme'}
        page.reload()
        expect(page.locator('html')).to_have_attribute('data-theme','home')
    expect(page.locator('a[href^=tel]').first).to_be_visible()
    expect(page.locator('.inta-companion').first).to_be_attached()
    page.get_by_role('button',name='Personalize this website').click()
    dialog=page.locator('#settings-dialog')
    expect(dialog).to_be_visible()
    expect(dialog.locator('select[name=theme]')).to_have_count(0)
    expect(dialog.locator('select[name=background]')).to_be_visible()
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Use the interactive computer and PC builder').click()
    expect(page.get_by_role('region',name='Interactive computer and PC builder')).to_be_visible()
    page.goto(origin+'/#arcade')
    for mode in ('pinball','survivors','cards'):
        expect(page.locator('[data-game='+mode+']')).to_be_visible()
    page.get_by_role('button', name='Play Pinball',exact=True).click()
    expect(page.locator('[data-launch]')).to_be_enabled()
    page.goto(origin+'/#discover')
    expect(page.locator('.inta-discovery')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
    assert not errors, errors
    ctx.close()

def main():
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('--browser'); args=parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path('dist/client').resolve()))) as server:
        thread=Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            with sync_playwright() as runtime:
                browser=runtime.chromium.launch(executable_path=args.browser)
                origin='http://127.0.0.1:'+str(server.server_port)
                for theme,width,device in ((None,1366,'dark'),('light',390,'dark'),('dark',1366,'light'),('black',390,'light'),('system',390,'dark')):
                    check(browser,origin,width,None if theme is None else {'theme':theme,'background':'original','hints':False,'games':True,'companion':True},device)
                browser.close()
        finally:
            server.shutdown();thread.join()
    print('PASS: desktop/mobile original palette, device independence, four old preferences and reloads; settings, mascot, workstation, arcade and Discovery.')
if __name__=='__main__':main()
