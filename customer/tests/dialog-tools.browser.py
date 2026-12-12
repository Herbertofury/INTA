"""Actual Help and request forms: private inference, icons, search, custom details."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

def check(page,url,width,touch):
    errors=[]; io=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('request',lambda request: io.append((request.method,request.url,request.post_data)))
    page.goto(url);page.wait_for_load_state('networkidle')
    page.evaluate("""window.guidanceReceipts=[];document.addEventListener('inta:issue-guidance',({detail})=>window.guidanceReceipts.push([detail.active,detail.title,detail.hint]))""")
    issue='My Brother HL-L2350DW printer is offline on Windows 11'
    home=page.locator('#home-problem-text')
    home.fill('My application behaves differently at lunch')
    page.locator('#home-problem button').click()
    guide=page.locator('#help-dialog')
    expect(guide).to_be_visible()
    desc=guide.locator('[name=helpIssue]')
    dropdown=guide.get_by_role('combobox',name='Device with the problem')
    app=guide.get_by_role('combobox',name='App name')
    expect(dropdown).to_be_visible();expect(app).to_be_visible()
    dropdown.tap() if touch else dropdown.click()
    options=guide.get_by_role('listbox',name='Device with the problem')
    expect(options.get_by_role('option')).to_have_count(10)
    assert options.locator('svg').count()>=6
    dropdown.fill('Windows 1')
    expect(options.get_by_role('option')).to_have_count(2)
    dropdown.press('ArrowDown');dropdown.press('Enter')
    expect(guide.locator('[name=helpOS]')).to_have_value('windows11')
    app=guide.get_by_role('combobox',name='App name')
    app.fill('office excel')
    expect(guide.get_by_role('option',name='Microsoft Excel')).to_be_visible()
    app.press('ArrowDown');app.press('Enter')
    expect(guide.locator('[name=helpApp]')).to_have_value('Microsoft Excel')
    app=guide.get_by_role('combobox',name='App name')
    app.fill('INTA custom editor')
    choice=guide.get_by_role('option',name='Use “INTA custom editor”')
    expect(choice).to_be_visible()
    choice.tap() if touch else choice.click()
    expect(guide.locator('[name=helpApp]')).to_have_value('INTA custom editor')
    guide.locator('#help-root').get_by_role('button',name='Message INTA',exact=True).click()
    request=page.locator('#request-dialog')
    expect(request).to_be_visible();expect(guide).to_be_hidden()
    requestText=request.locator('[name=message]')
    expect(requestText).to_have_value(__import__('re').compile('App: INTA custom editor'))
    requestTip=request.locator('#request-issue-tip')
    requestText.fill('');expect(requestTip).to_be_hidden()
    io.clear()
    requestText.fill(issue);expect(requestTip).to_contain_text('Brother HL-L2350DW')
    href=requestTip.get_by_role('link').get_attribute('href')
    assert href.startswith('https://support.brother.com/') and 'hll2350dw' in href,href
    requestText.fill('');expect(requestTip).to_be_hidden()
    requestText.fill('Qzxvo lunch sometime PROOF_PRIVATE');expect(requestTip).to_contain_text('Start with one example.')
    assert requestTip.get_by_role('link').count()==0
    requestText.fill('Chrome fake virus notifications are showing on Windows 11 PROOF_PRIVATE')
    expect(requestTip).to_contain_text('Avoid the warning')
    assert requestTip.get_by_role('link').get_attribute('href').startswith('https://support.google.com/chrome/')
    assert not io,io
    assert 'PROOF_PRIVATE' not in str(page.evaluate('guidanceReceipts'))
    requestTip.get_by_role('button',name='See all steps').click()
    expect(guide).to_be_visible();expect(request).to_be_hidden()
    expect(guide.locator('[name=helpIssue]')).to_have_value(__import__('re').compile('PROOF_PRIVATE'))
    assert not errors,errors
    print(f'PASS {width}px: exact device icons, keyboard and searchable choices, known+custom app handoff, reviewed printer+browser source, unmatched/reset, no requests or raw-text events during edits',flush=True)


def check_display(page,url,width):
    requests=[]
    page.on('request',lambda request: requests.append(request.method))
    page.goto(url);page.wait_for_load_state('networkidle')
    home=page.locator('#home-problem-text')
    home.fill('My Windows 11 monitor says No signal')
    page.locator('#home-problem button').click()
    guide=page.locator('#help-dialog')
    expect(guide).to_contain_text('Check the screen and input')
    guide.locator('[data-help-outcome=solved]').click()
    expect(guide).to_contain_text('Glad that helped.')
    text=guide.locator('[name=helpIssue]')
    layout='My Windows 11 display resolution is wrong and the picture is stretched'
    text.fill(layout)
    guide.locator('#help-root').get_by_role('button',name='Message INTA',exact=True).click()
    request=page.locator('#request-dialog')
    expect(request).to_be_visible()
    sent=request.locator('[name=message]').input_value()
    assert layout in sent and 'reported resolved' not in sent and 'Check the screen and input' not in sent,sent
    request.locator('#request-issue-tip').get_by_role('button',name='See all steps').click()
    expect(guide).to_be_visible()
    expect(guide).to_contain_text('Select the affected display')
    expect(guide).to_contain_text('Scale & layout')
    link=guide.get_by_role('link',name='Microsoft display scale and resolution').first
    expect(link).to_have_attribute('href','https://support.microsoft.com/en-us/windows/hardware/display-graphics/change-your-screen-resolution-and-layout-in-windows')
    assert 'POST' not in requests,requests
    print(f'PASS {width}px: display route, official source, no stale resolved result or submission',flush=True)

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
                page.close()
                check_display(ctxt.new_page(),f'http://127.0.0.1:{service.server_port}/',width)
                ctxt.close()
            browser.close()
    finally: service.shutdown();service.server_close()

if __name__=='__main__': main()
