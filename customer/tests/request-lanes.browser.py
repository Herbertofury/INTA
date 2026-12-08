"""Verify the support and website-project entry points do not mix unsent notes."""
import argparse
import functools
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

SUPPORT='Synthetic repair draft: printer password is not shown.'
DESIGN='Synthetic design draft: create a small shop site.'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page,url,touch):
    writes=[]
    page.on('request',lambda request:writes.append(request.url) if request.method!='GET' else None)
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.goto(url,wait_until='networkidle')
    dialog=page.locator('#request-dialog')
    message=dialog.locator('#request-message')
    email=dialog.locator('#request-email')
    def click(locator):
        locator.tap() if touch else locator.click()
    def close():
        click(dialog.get_by_role('button',name='Close service request'))
    def design():
        click(page.locator('.main-nav a[href="#web-design"]'))
        click(page.get_by_role('button',name='Discuss your project'))
    def support():
        click(page.locator('.main-nav a[href="#home"]'))
        click(page.get_by_role('button',name=re.compile('Let’s get it working')))
    def next_step():
        click(dialog.get_by_role('button',name=re.compile('A good time')))
    def back():
        click(dialog.locator('#request-back'))
    support()
    message.fill(SUPPORT)
    next_step()
    email.fill('repair@example.invalid')
    close()

    design()
    expect(dialog.locator('#request-title')).to_have_text('Let’s talk about your website.')
    expect(message).to_have_value('')
    message.fill(DESIGN)
    next_step()
    expect(email).to_have_value('')
    email.fill('design@example.invalid')
    close()

    support()
    expect(email).to_be_visible()
    expect(email).to_have_value('repair@example.invalid')
    back()
    expect(message).to_have_value(SUPPORT)
    close()

    design()
    expect(email).to_be_visible()
    expect(email).to_have_value('design@example.invalid')
    back()
    expect(message).to_have_value(DESIGN)
    assert not writes,writes
    print(f'PASS {"touch" if touch else "mouse"}: both unsent drafts restored separately with correct steps and contacts',flush=True)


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
