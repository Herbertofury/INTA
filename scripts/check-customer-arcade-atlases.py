"""Verify both original character portraits paint real pixels in the built arcade."""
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
            page.goto(address+'#arcade')
            select=page.locator('[data-arcade-character]')
            portrait=page.locator('[data-character-preview]')
            for character in ['dot','saeko']:
                select.select_option(character)
                expect(page.locator('[data-character-status]')).to_contain_text('Original character artwork.')
                assert portrait.evaluate("""canvas=>{const c=canvas.getContext('2d'),pixels=c.getImageData(0,0,canvas.width,canvas.height).data;return pixels.some((byte,index)=>index%4===3&&byte>100)}"""),character
            print(f'{width}×{height}: Dot and Saeko paint opaque original art in Arcade',flush=True)
            page.close()
    server.shutdown()
