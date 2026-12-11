"""Exercise the guest Wi-Fi recommendation and unsent handoff in Chromium."""
import argparse
import re
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

def check(page,url,width,touch):
    errors=[]; posted=[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.on('request',lambda request: posted.append(request.url) if request.method=='POST' else None)
    page.goto(url)
    page.wait_for_load_state('networkidle')
    dialog=page.locator('#help-dialog')
    home=page.locator('#home-problem-text')
    issue='My iPhone joins the hotel Wi-Fi but the sign-in page never opens'
    home.fill(issue)
    page.locator('#home-problem button').click()
    expect(dialog.locator('#help-guide-title')).to_have_text('Check the guest Wi-Fi sign-in.',timeout=3000)
    expect(dialog.locator('#help-step-title')).to_have_text('Confirm the venue’s network name')
    dialog.locator('[data-help-outcome=done]').click()
    expect(dialog.locator('#help-step-title')).to_have_text('Open the network’s sign-in page')
    expect(dialog.locator('.help-current')).to_contain_text('More Info')
    expect(dialog.locator('.help-current a')).to_have_attribute('href','https://support.apple.com/en-us/102554')
    expect(dialog.locator('.help-current')).to_contain_text('certificate warning')
    dialog.locator('[data-help-outcome=solved]').click()
    dialog.locator('[name=helpIssue]').fill('My iPhone has slow Wi-Fi at home.')
    dialog.locator('[data-help-action=message]').click()
    request=page.locator('#request-dialog')
    expect(request).to_be_visible()
    text=request.locator('[name=message]')
    expect(text).to_have_value(re.compile(r'slow Wi-Fi at home'))
    expect(text).not_to_have_value(re.compile(r'reported resolved|sign-in page'))
    assert not errors,errors
    assert not posted,posted
    print(f'PASS {width}px: venue sign-in route, official link and stale outcome-free unsent draft',flush=True)

def main():
    p=argparse.ArgumentParser();p.add_argument('--browser',required=True);p.add_argument('--served-root',type=Path,default=Path(__file__).resolve().parents[1]);args=p.parse_args()
    service=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=service.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.browser,headless=True)
            for width,height,touch in [(1440,960,False),(390,844,True)]:
                ctxt=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                page=ctxt.new_page()
                check(page,f'http://127.0.0.1:{service.server_port}/',width,touch)
                ctxt.close()
            browser.close()
    finally: service.shutdown();service.server_close()

if __name__=='__main__': main()
