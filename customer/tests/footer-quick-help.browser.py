"""Check centered Petz and working footer Help from built customer pages."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def verify(page, origin, touch):
    page.route('**/api/**', lambda route: route.fulfill(status=503, json={'fixture': True}))
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.goto(origin+'/#services', wait_until='domcontentloaded')
    footer=page.locator('.site-footer')
    petz=footer.get_by_role('button',name='Play with Petz')
    quick=footer.get_by_role('button',name='Quick Help')
    expect(petz).to_be_visible()
    expect(quick).to_be_visible()
    expect(footer.get_by_role('button',name='Feedback')).to_be_visible()
    expect(footer.get_by_role('link',name='Tech toolbox')).to_be_visible()
    assert footer.get_by_role('button',name='Privacy').count()==0
    assert footer.get_by_role('button',name='Activity').count()==0
    f,p,q=(loc.bounding_box() for loc in (footer,petz,quick))
    assert abs((p['x']+p['width']/2)-(f['x']+f['width']/2))<=1,(f,p)
    assert q['x']>=p['x']+p['width'] and q['x']+q['width']<=f['x']+f['width']+1,(q,f,p)
    if touch:
        assert q['height']>=44
        quick.tap()
    else:
        quick.focus()
        page.keyboard.press('Enter')
    dialog=page.locator('#help-dialog')
    expect(dialog).to_be_visible()
    expect(dialog.locator('[name=helpIssue]')).to_be_visible()
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    expect(quick).to_be_focused()
    print(f"PASS {page.viewport_size['width']}px: Petz centered, Quick Help opens from Services and restores focus")


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--browser',type=Path,required=True)
    parser.add_argument('--served-root',type=Path,required=True)
    args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=args.served_root))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as playwright:
            browser=playwright.chromium.launch(executable_path=str(args.browser))
            for width,height,touch in ((1440,850,False),(768,880,False),(390,844,True),(320,760,True)):
                context=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,is_mobile=touch,reduced_motion='reduce')
                verify(context.new_page(),f'http://127.0.0.1:{server.server_port}',touch)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__=='__main__':
    main()
