"""Prove local-only PNG evidence using both real bundled v86 guests."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    csp = ''

    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header('Content-Security-Policy', self.csp)
        super().end_headers()


def verify(page, origin, system, touch, desk=False):
    errors, requests, download_events = [], [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: requests.append((request.method, request.url)))
    page.on('download', lambda download: download_events.append(download.suggested_filename))
    page.route('**/api/**', lambda route: route.fulfill(status=503, json={'fixture': True}))
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',
        JSON.stringify({companion:false, motion:'off', activityBubbles:false}));""")

    def activate(target):
        target.tap() if touch else target.click()

    page.goto(origin+'#workstation', wait_until='domcontentloaded')
    activate(page.locator('#view-workstation [data-open-computer-lab]').first)
    guest=page.locator('.inta-emulator')
    support=guest.locator('[data-emulator-evidence]')
    capture=support.get_by_role('button', name='Capture guest screen')
    preview=support.locator('[data-guest-evidence-preview]')
    activate(support.get_by_text('Show an issue', exact=True))
    expect(capture).to_be_disabled()
    expect(preview).to_be_hidden()
    guest.get_by_role('combobox', name='Vintage computer operating system').select_option(system)
    activate(guest.get_by_role('button', name='Start computer'))
    expect(guest.locator('.emulator-status')).to_contain_text('Running', timeout=45000)
    if system=='freedos':
        expect(guest.locator('.emulator-display')).to_contain_text('A:\\>', timeout=20000)
    else:
        page.wait_for_function("""() => {
          const canvas = document.querySelector('.emulator-display canvas');
          if (!canvas || getComputedStyle(canvas).display==='none' || !canvas.width || !canvas.height) return false;
          const p=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
          const colors=new Set();
          for(let i=0;i<p.length;i+=148){
            if(p[i+3])colors.add((p[i]<<16)|(p[i+1]<<8)|p[i+2]);
            if(colors.size>=16)return true;
          }
          return false;
        }""", timeout=35000)
    if desk and system=='freedos':
        connect=guest.get_by_role('button',name='Connect desk controls',exact=True)
        keyboard=page.locator('[data-ws-desk-hardware] .dk')
        expect(connect).to_be_enabled()
        activate(connect)
        disconnect=guest.get_by_role('button',name='Disconnect desk controls',exact=True)
        expect(disconnect).to_have_attribute('aria-pressed','true')
        if touch:
            keyboard.locator('[data-dk-code=KeyV]').evaluate("key => key.scrollIntoView({block:'start'})")
            page.wait_for_function("document.querySelector('.ws-screen').getBoundingClientRect().bottom<1")
            expect(disconnect).to_have_attribute('aria-pressed','true')
        for code in ['KeyV','KeyE','KeyR','Enter']:
            activate(keyboard.locator(f'[data-dk-code="{code}"]'))
        expect(guest.locator('.emulator-display')).to_contain_text('FreeCom',timeout=10000)
        activate(disconnect)
        expect(connect).to_have_attribute('aria-pressed','false')
        print(f'PASS FreeDOS ({"phone, monitor scrolled above viewport" if touch else "desktop"}): connected desk keyboard drove real guest VER command',flush=True)

    if desk and system=='kolibri':
        connect=guest.get_by_role('button',name='Connect desk controls',exact=True)
        expect(connect).to_be_enabled()
        activate(connect)
        disconnect=guest.get_by_role('button',name='Disconnect desk controls',exact=True)
        expect(disconnect).to_have_attribute('aria-pressed','true')
        board_mouse=page.locator('[data-ws-desk-hardware] .desk-mouse-grip')
        board_mouse.scroll_into_view_if_needed()
        board_mouse.focus()
        # Take only the guest framebuffer interior. Its top/bottom desktop
        # panels can animate independently, so don't let a clock prove input.
        frame=guest.locator('.emulator-display canvas')
        interior="""canvas => {
          const context=canvas.getContext('2d');
          return Array.from(context.getImageData(190,120,canvas.width-380,canvas.height-240).data);
        }"""
        before=frame.evaluate(interior)
        for _ in range(6):
            board_mouse.press('Shift+ArrowRight')
        expect(disconnect).to_have_attribute('aria-pressed','true')
        frame.evaluate("""(canvas, original) => new Promise((resolve, reject)=>{
          let checked=0;
          function read(){
            const pixels=canvas.getContext('2d').getImageData(190,120,canvas.width-380,canvas.height-240).data;
            if(pixels.some((item,i)=>item!==original[i])){resolve();return;}
            if(++checked>=120){reject(Error('Guest framebuffer did not react to desk mouse motion'));return;}
            requestAnimationFrame(read);
          }
          requestAnimationFrame(read);
        })""", before)
        activate(disconnect)
        expect(connect).to_have_attribute('aria-pressed','false')
        print('PASS KolibriOS: connected desk mouse changed native guest framebuffer',flush=True)

    expect(preview).to_be_hidden()
    assert not download_events
    request_baseline=len(requests)
    activate(capture)
    expect(preview).to_be_visible()
    img=preview.locator('img')
    page.wait_for_function("""() => {
      const image=document.querySelector('[data-guest-evidence-preview] img');
      return image?.complete && image.naturalWidth>0 && image.src.startsWith('blob:');
    }""")
    assert not download_events, 'Capturing/previewing should never download automatically'
    with page.expect_download() as received:
        activate(preview.get_by_role('link', name='Download PNG'))
    png=received.value
    assert png.suggested_filename=={'freedos':'inta-freedos-screen.png','kolibri':'inta-kolibrios-screen.png'}[system]
    image_bytes=png.path().read_bytes()
    assert image_bytes.startswith(b'\x89PNG\r\n\x1a\n') and len(image_bytes)<16*1024*1024
    with Image.open(BytesIO(image_bytes)) as image:
        width,height=image.size
        assert width*height<=4194304 and width>=320 and height>=200
        pixels=image.convert('RGB')
        pixels.thumbnail((360,240))
        assert len(pixels.getcolors(360*240) or []) >= (2 if system=='freedos' else 16)
    blob_url=img.get_attribute('src')
    activate(preview.get_by_role('button', name='Discard capture'))
    expect(preview).to_be_hidden()
    assert img.get_attribute('src') is None
    assert preview.locator('a').get_attribute('href') is None
    assert requests[request_baseline:]==[] or all(
        method=='GET' and urlsplit(url).scheme=='blob'
        for method,url in requests[request_baseline:]
    ), requests[request_baseline:]

    activate(capture)
    expect(preview).to_be_visible()
    assert img.get_attribute('src')!=blob_url
    page.evaluate("location.hash='services'")
    expect(page.locator('#view-services')).to_be_visible()
    page.evaluate("location.hash='workstation'")
    expect(guest.get_by_role('button',name='Resume',exact=True)).to_be_visible()
    expect(preview).to_be_hidden()
    if desk and system=='freedos':
        symptom=support.get_by_role('textbox',name='Describe what happened')
        expect(symptom).to_have_value('')
        symptom.fill('An example app did not open.')
        activate(support.get_by_role('button',name='Open help with this description'))
        expect(page.locator('#help-dialog')).to_be_visible()
        expect(page.locator('#help-dialog [name=helpIssue]')).to_have_value(
            'FreeDOS (emulated guest): An example app did not open.'
        )
        assert not any(method not in ['GET','HEAD'] for method,_ in requests), requests
    assert not errors,errors
    print(f'PASS {system}: guest-only {width}x{height} PNG; preview first, explicit local download, discard and route cleanup',flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser',required=True)
    parser.add_argument('--served-root',type=Path,required=True)
    parser.add_argument('--desk',action='store_true',help='Also exercise the integrated physical desk and existing Help bridge')
    args=parser.parse_args()
    worker=(Path(__file__).resolve().parents[1]/'worker.mjs').read_text(encoding='utf-8')
    Handler.csp=worker.split("headers.set('Content-Security-Policy', `",1)[1].split('`',1)[0].replace('${connect}',"'self'")
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(args.served_root)))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser=playwright.chromium.launch(executable_path=args.browser)
            cases=[('freedos',1440,940,False),('kolibri',390,844,True)]
            if args.desk:
                cases.append(('freedos',390,844,True))
            for system,width,height,touch in cases:
                context=browser.new_context(accept_downloads=True,viewport={'width':width,'height':height},has_touch=touch,is_mobile=touch)
                verify(context.new_page(),f'http://127.0.0.1:{server.server_port}/',system,touch,args.desk)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__=='__main__':
    main()
