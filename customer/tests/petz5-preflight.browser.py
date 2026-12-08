"""Check that unsupported graphics does not trigger a Petz 5 download."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy','same-origin')
        self.send_header('Cross-Origin-Embedder-Policy','require-corp')
        super().end_headers()


def verify(ctx, url, touch, graphics_available):
    page=ctx.new_page()
    requests, errors=[],[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('request',lambda request:requests.append(request.url) if '/petz5-media/' in request.url else None)
    page.route('**/petz5-media/*',lambda route:route.fulfill(status=503,body='Fixture: no download'))
    page.add_init_script("""
        localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));
        Object.defineProperty(Navigator.prototype,'gpu',{get:()=>({requestAdapter:async()=>RENDERER})});
    """.replace('RENDERER','({})' if graphics_available else 'null'))
    page.goto(url+'?petz=5&fixture=1#home',wait_until='domcontentloaded')
    launch=page.locator('#petz-launch')
    launch.tap() if touch else launch.click()
    status=page.locator('#petz-status')
    expect(status).to_contain_text('Petz 5 needs a browser with WebGPU' if not graphics_available else 'download is temporarily unavailable')
    expect(launch).to_be_enabled()
    assert len(requests)==(1 if graphics_available else 0), requests
    if requests:
        assert requests[0].endswith('/petz5-release-v2.json'), requests
    fallback=status.get_by_role('link',name='Open original Catz instead')
    assert fallback.get_attribute('href')==url+'?fixture=1#home'
    fallback.tap() if touch else fallback.click()
    page.wait_for_url(url+'?fixture=1#home')
    expect(page.locator('#petz-launch')).to_be_enabled()
    assert not errors,errors
    print('PASS '+('download failure keeps Catz accessible' if graphics_available else 'missing WebGPU requests no Petz 5 files and leaves Catz accessible'),flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser',required=True)
    ap.add_argument('--served-root',type=Path,required=True)
    args=ap.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path=args.browser)
            for width,height,touch,gpu in [(1280,800,False,False),(390,844,True,True)]:
                ctx=b.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                verify(ctx,f'http://127.0.0.1:{server.server_port}/',touch,gpu)
                ctx.close()
            b.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
