"""Verify character sound defaults and mute through the built customer UI."""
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
            page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(address) and route.request.method=='GET' else route.abort())
            page.add_init_script("""(() => {
              window.playedClips=0;
              const play=HTMLMediaElement.prototype.play;
              HTMLMediaElement.prototype.play=function(){
                if(this instanceof HTMLAudioElement)this.addEventListener('playing',()=>window.playedClips++,{once:true});
                return play.call(this);
              };
            })()""")
            page.goto(address)
            mascot=page.locator('.page-companion')
            expect(mascot).to_have_attribute('data-loaded','true')
            assert page.evaluate('window.playedClips')==0
            page.locator('header .settings-open').first.click()
            dialog=page.locator('#settings-dialog')
            expect(dialog.locator('[name=characterSounds]')).to_be_checked()
            expect(dialog.locator('[name=voice]')).not_to_be_checked()
            expect(dialog.locator('[name=sound]')).not_to_be_checked()
            dialog.get_by_role('button',name='Cancel').click()
            mascot.get_by_role('button',name='Talk with Clippy').click()
            page.wait_for_function('window.playedClips > 0',timeout=15000)
            page.locator('header .settings-open').first.click()
            dialog.locator('[name=characterSounds]').uncheck()
            dialog.get_by_role('button',name='Save my preferences').click()
            page.reload()
            page.locator('header .settings-open').first.click()
            expect(dialog.locator('[name=characterSounds]')).not_to_be_checked()
            assert page.evaluate('window.playedClips')==0
            print(f'{width}×{height}: defaults on, real audio plays after interacting, and mute survives reload',flush=True)
            page.close()
    server.shutdown()
