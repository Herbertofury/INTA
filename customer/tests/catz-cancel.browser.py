"""Hold the first Catz request, cancel it, then let a real offline retry open."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page, url, touch, timeout):
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.add_init_script("""
      localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));
      const oldFetch=window.fetch.bind(window);
      window.started=0;window.aborted=0;
      window.fetch=(url,init)=>{
        if(new URL(url,location.href).pathname==='/petz-release.json' && ++started===1) {
          if(init?.signal)init.signal.addEventListener('abort',()=>aborted++,{once:true});
          return new Promise((_,reject)=>window.releaseStale=()=>reject(new DOMException('Stale fixture','AbortError')));
        }
        return oldFetch(url,init);
      };
    """)
    page.goto(url,wait_until='domcontentloaded')
    if timeout:
        page.clock.install()
    launch=page.locator('#petz-launch')
    launch.tap() if touch else launch.click()
    status=page.locator('#petz-status')
    cancel=status.get_by_role('button',name='Cancel Catz download')
    expect(cancel).to_be_visible()
    if timeout:
        page.clock.fast_forward(45001)
        expect(status).to_contain_text('took too long')
        page.clock.resume()
    else:
        cancel.tap() if touch else cancel.click()
        expect(status).to_contain_text('download canceled')
        expect(launch).to_be_focused()
    expect(launch).to_be_enabled()
    assert page.evaluate('aborted')==1
    launch.tap() if touch else launch.click()
    page.evaluate('releaseStale()')
    welcome=page.get_by_role('dialog',name='Welcome')
    expect(welcome).to_be_visible(timeout=16000)
    expect(cancel).to_be_hidden()
    ok=welcome.get_by_role('button',name='OK',exact=True)
    ok.tap() if touch else ok.click()
    expect(launch).to_have_attribute('aria-pressed','true',timeout=15000)
    expect(status).to_be_hidden()
    assert page.evaluate('started')==2
    assert not errors,errors
    print(f'PASS {"timeout" if timeout else "cancel"}: original Catz retry started; late old response did not reset it',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser',required=True)
    ap.add_argument('--served-root',type=Path,required=True)
    args=ap.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.browser)
            for width,height,touch,timeout in [(1280,800,False,False),(390,844,True,True)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                verify(ctx.new_page(),f'http://127.0.0.1:{server.server_port}/',touch,timeout)
                ctx.close()
            browser.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
