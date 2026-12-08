"""Check Catz close messaging with isolated success/failure results."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


SESSION = """
export async function startCatz(options){
  queueMicrotask(()=>{
    options.onAssetsReady();
    options.onScene(true);
    options.onReady();
  });
  return {stop(){
    if(window.fixtureSaveFails)options.onSaveError();
    options.onStopped({saved:!window.fixtureSaveFails});
  }};
}
"""


def verify(page, url, touch):
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route(re.compile(r'/petz-session\.mjs(?:[?].*)?$'),lambda route:route.fulfill(content_type='text/javascript',body=SESSION))
    page.route('**/petz5-media/petz5-release-v2.json',lambda route:route.fulfill(status=200,content_type='application/json',body=''))
    page.route('**/api/**',lambda route:route.fulfill(status=503,json={'fixture':True}))
    page.add_init_script("""
      localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));
      window.fixtureSaveFails=true;
    """)
    page.goto(url,wait_until='domcontentloaded')
    launch=page.locator('#petz-launch')
    status=page.locator('#petz-status')
    def click(el): el.tap() if touch else el.click()
    click(launch)
    try:
        expect(launch).to_have_attribute('aria-pressed','true')
    except AssertionError:
        raise AssertionError((status.text_content(),errors))
    switch=page.locator('[data-petz-edition="5"]')
    expect(switch).to_be_visible()
    click(switch)
    expect(status).to_contain_text('closed without saving the latest progress')
    expect(launch).to_have_attribute('aria-pressed','false')
    expect(launch).to_be_enabled()
    assert page.url==url
    page.evaluate('window.fixtureSaveFails=false')
    click(launch)
    expect(launch).to_have_attribute('aria-pressed','true')
    expect(status).to_be_hidden()
    click(launch)
    expect(launch).to_have_attribute('aria-pressed','false')
    expect(status).to_be_hidden()
    assert not errors,errors
    print('PASS '+('touch' if touch else 'desktop')+': save failure persists after close and prevents switching; successful retry clears it',flush=True)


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
            for width,height,touch in [(1280,800,False),(390,844,True)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                verify(ctx.new_page(),f'http://127.0.0.1:{server.server_port}/',touch)
                ctx.close()
            browser.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
