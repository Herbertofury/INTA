"""Run original Catz with only its four pinned local files; no hosted site or account."""
import argparse
import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page, url, touch, filenames):
    seen, external, errors = set(), [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    def observe(request):
        if not request.url.startswith(url) and request.url.startswith(('https://','http://')):
            external.append(request.url)
        if request.url.startswith(url+'petz-media/'):
            seen.add(request.url.split('/')[-1])
    page.on('request',observe)
    page.route('**/api/**',lambda route:route.fulfill(status=503,json={'fixture':True}))
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.goto(url,wait_until='domcontentloaded')
    launch=page.locator('#petz-launch')
    launch.tap() if touch else launch.click()
    welcome=page.get_by_role('dialog',name='Welcome')
    expect(welcome).to_be_visible(timeout=20000)
    ok=welcome.get_by_role('button',name='OK',exact=True)
    ok.tap() if touch else ok.click()
    expect(launch).to_have_attribute('aria-pressed','true',timeout=14000)
    expect(page.locator('#petz-adopt')).to_be_visible()
    assert seen==filenames and not external and not errors,(seen,external,errors)
    print(f'PASS {"phone" if touch else "desktop"}: four local hashes loaded, original Welcome and desktop reached, no external requests',flush=True)
    return launch


def verify_handoff(browser, url, filenames):
    ctx=browser.new_context(viewport={'width':1280,'height':800},reduced_motion='reduce')
    a,b=ctx.new_page(),ctx.new_page()
    first=verify(a,url,False,filenames)
    b.route('**/api/**',lambda route:route.fulfill(status=503,json={'fixture':True}))
    b.goto(url,wait_until='domcontentloaded')
    launch=b.locator('#petz-launch')
    launch.click()
    expect(b.locator('#petz-status')).to_contain_text('Catz is already open in another tab',timeout=20000)
    expect(launch).to_have_attribute('aria-pressed','false')
    expect(first).to_have_attribute('aria-pressed','true')
    first.click()
    expect(first).to_have_attribute('aria-pressed','false',timeout=15000)
    a.wait_for_function("()=>navigator.locks.query().then(state=>!state.held.some(lock=>lock.name==='inta-catz-profile-active'))")
    launch.click()
    welcome=b.get_by_role('dialog',name='Welcome')
    running=b.locator('#petz-launch[aria-pressed=true]')
    expect(welcome.or_(running)).to_be_visible(timeout=20000)
    if welcome.is_visible(): welcome.get_by_role('button',name='OK',exact=True).click()
    expect(running).to_be_visible(timeout=15000)
    ctx.close()
    print('PASS same-browser tabs: second original Catz is held until the first session releases its profile',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser',required=True)
    ap.add_argument('--served-root',type=Path,required=True)
    args=ap.parse_args()
    manifest=json.loads((args.served_root/'petz-release.json').read_text())
    files={item['file'] for item in manifest['artifacts'].values()}
    assert all((args.served_root/'petz-media'/file).is_file() for file in files),'Build with the four manifest-pinned local assets first'
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.browser)
            for width,height,touch in [(1280,800,False),(390,844,True)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                verify(ctx.new_page(),f'http://127.0.0.1:{server.server_port}/',touch,files)
                ctx.close()
            verify_handoff(browser,f'http://127.0.0.1:{server.server_port}/',files)
            browser.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
