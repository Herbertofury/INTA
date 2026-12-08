"""Run the real Windows 11 practice inbox and its fixture-only INTA handoff."""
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


def verify(page, url, touch):
    external, errors = [], []
    page.on('request', lambda request: external.append(request.url) if not request.url.startswith(url) or request.method != 'GET' else None)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""
        localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));
        Object.defineProperty(navigator, 'platform', {get:()=> 'Win32'});
        Object.defineProperty(navigator, 'userAgent', {get:()=> 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0.0.0 Safari/537.36'});
    """)
    page.goto(url+'#workstation', wait_until='networkidle')
    pinned = page.locator('[data-win-pin][data-ws-app="email"]')
    expect(pinned).to_be_visible()
    if touch:
        pinned.tap()
    else:
        pinned.click()
    root = page.locator('.win-mail')
    expect(root).to_contain_text('Sample mail only')
    rows = root.locator('[data-win-message]')
    expect(rows).to_have_count(2)
    expect(rows.first).to_have_attribute('aria-pressed','true')
    page.evaluate("window.firstPracticeMail=document.querySelector('[data-win-message=first]')")
    if touch:
        rows.nth(1).tap()
    else:
        rows.first.focus()
        page.keyboard.press('ArrowDown')
        expect(rows.nth(1)).to_be_focused()
        page.keyboard.press('Home')
        expect(rows.first).to_be_focused()
        page.keyboard.press('End')
        expect(rows.nth(1)).to_be_focused()
    expect(rows.nth(1)).to_have_attribute('aria-pressed','true')
    expect(root.locator('.win-mail-reading h3')).to_have_text('A message arrived on another device')
    assert page.evaluate("firstPracticeMail===document.querySelector('[data-win-message=first]')")
    root.get_by_role('button',name='Inbox',exact=True).click()
    expect(rows.nth(1)).to_have_attribute('aria-pressed','true')
    assert page.evaluate("firstPracticeMail===document.querySelector('[data-win-message=first]')")
    root.get_by_role('button',name='Outbox',exact=True).click()
    expect(root.locator('.win-mail-reading h3')).to_have_text('Message stuck in Outbox')
    root.get_by_role('button',name='This looks like my problem').click()
    help_dialog=page.locator('#help-dialog')
    expect(help_dialog).to_be_visible()
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value(re.compile('stuck in the Outlook Outbox'))
    page.keyboard.press('Escape')
    expect(help_dialog).to_be_hidden()
    folders=root.get_by_role('navigation',name='Mail folders')
    for name,heading,help_copy,link in [
        ('Sent Items','Sent, but not received','Outlook Sent Items','view-sent-email'),
        ('Junk Email','An expected message is in Junk Email','Outlook Junk Email','filter-junk-email-and-spam-in-outlook')
    ]:
        btn=folders.get_by_role('button',name=name,exact=True)
        btn.tap() if touch else btn.click()
        expect(btn).to_have_attribute('aria-pressed','true')
        reading=root.locator('.win-mail-reading')
        expect(reading.get_by_role('heading',name=heading,exact=True)).to_be_visible()
        expect(reading.get_by_role('link')).to_have_attribute('href',f'https://support.microsoft.com/en-us/outlook/{link}')
        reading.get_by_role('button',name='This looks like my problem').click()
        expect(help_dialog.locator('[name=helpIssue]')).to_have_value(re.compile(help_copy))
        page.keyboard.press('Escape')
        expect(help_dialog).to_be_hidden()
    root.get_by_role('button',name='Inbox',exact=True).click()
    expect(rows.nth(1)).to_have_attribute('aria-pressed','true')
    expect(root.locator('.win-mail-reading h3')).to_have_text('A message arrived on another device')
    assert folders.evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
    def activate(control):
        if touch:
            control.tap()
        else:
            control.focus()
            page.keyboard.press('Space')
    activate(page.locator('.win-quick'))
    network=page.locator('.win-network')
    expect(network).to_be_visible()
    expect(network).to_contain_text('not your network')
    assert network.evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
    wifi=network.get_by_role('button',name='Practice Wi-Fi')
    limited=network.get_by_role('button',name='No Internet',exact=True)
    status=network.get_by_role('status')
    expect(status).to_contain_text('Internet available')
    activate(limited)
    expect(limited).to_have_attribute('aria-pressed','true')
    expect(status).to_contain_text('Connected · No Internet')
    activate(network.get_by_role('button',name='Troubleshoot this example'))
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value(re.compile('Connected, No Internet'))
    page.keyboard.press('Escape')
    activate(wifi)
    expect(wifi).to_have_attribute('aria-pressed','false')
    expect(limited).to_be_disabled()
    expect(status).to_contain_text('Wi-Fi off')
    activate(network.get_by_role('button',name='Troubleshoot this example'))
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value(re.compile('Wi-Fi appears off'))
    page.keyboard.press('Escape')
    activate(wifi)
    expect(limited).to_be_enabled()
    expect(status).to_contain_text('Connected · No Internet')
    activate(network.get_by_role('button',name='Internet available',exact=True))
    activate(network.get_by_role('button',name='Troubleshoot this example'))
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value(re.compile('an app or website still fails'))
    page.keyboard.press('Escape')
    activate(page.locator('[data-win-pin][data-ws-app="explorer"]'))
    explorer=page.locator('.win-explorer')
    expect(explorer).to_be_visible()
    expect(explorer).to_contain_text('your device stays untouched')
    assert explorer.evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
    search=explorer.get_by_role('searchbox',name='Search practice Documents')
    search.fill('photo')
    expect(explorer.get_by_role('status')).to_have_text('No matching practice files.')
    activate(explorer.get_by_role('button',name='This PC',exact=True))
    search=explorer.get_by_role('searchbox',name='Search practice This PC')
    expect(search).to_have_value('')
    search.fill('  PHOTO  ')
    expect(explorer.get_by_role('status')).to_have_text('1 practice match')
    expect(explorer.locator('li')).to_have_count(1)
    expect(explorer.locator('li')).to_contain_text('Example photo.jpg')
    expect(explorer.locator('li')).to_contain_text('Downloads')
    activate(explorer.get_by_role('button',name='Clear search'))
    expect(search).to_be_focused()
    expect(search).to_have_value('')
    expect(explorer.locator('li')).to_have_count(2)
    search.fill('Synthetic local-only query')
    activate(explorer.get_by_role('button',name='Get help finding files'))
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value('I need help finding files on my Windows computer.')
    page.keyboard.press('Escape')
    activate(page.locator('.ws-start'))
    app_search=page.get_by_role('searchbox',name='Search practice apps and settings')
    app_search.fill('printer')
    app_search.press('Enter')
    printer=page.locator('.win-printer')
    expect(printer).to_be_visible()
    expect(printer).to_contain_text('no real printer connected')
    assert printer.evaluate('(el)=>el.scrollWidth<=el.clientWidth+1')
    queue=printer.get_by_role('region',name='Sample print queue')
    expect(queue).to_be_hidden()
    activate(printer.get_by_role('button',name='Open print queue'))
    expect(queue).to_be_visible()
    cancel=queue.get_by_role('button',name='Cancel sample job')
    activate(cancel)
    restore=queue.get_by_role('button',name='Restore sample job')
    expect(restore).to_be_focused()
    expect(cancel).to_be_hidden()
    expect(queue.get_by_role('status')).to_contain_text('still offline')
    activate(printer.get_by_role('button',name='Troubleshoot this example'))
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value(re.compile('queue is empty'))
    page.keyboard.press('Escape')
    activate(restore)
    expect(cancel).to_be_focused()
    expect(queue.get_by_role('status')).to_have_text('1 sample job waiting')
    activate(printer.get_by_role('button',name='Troubleshoot this example'))
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value(re.compile('stuck in the print queue'))
    page.keyboard.press('Escape')
    form=page.locator('.ws-window[data-app=printer] form')
    form.locator('[name=model]').fill('Brother HL-L2350DW')
    form.locator('[name=message]').fill('My own printer is not printing.')
    activate(form.get_by_role('button',name='Show me what to try'))
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value('My own printer is not printing.')
    page.keyboard.press('Escape')
    assert not external and not errors,(external,errors)
    print(f'PASS {"touch" if touch else "keyboard"}: Outlook, Wi-Fi, File Explorer and printer queue practice work with local Help; no outbound requests',flush=True)


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--browser',required=True)
    p.add_argument('--served-root',type=Path,default=Path(__file__).resolve().parents[1])
    args=p.parse_args()
    service=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=service.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.browser)
            for width,height,touch in [(1280,800,False),(390,844,True)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                verify(ctx.new_page(),f'http://127.0.0.1:{service.server_port}/',touch)
                ctx.close()
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__=='__main__':main()
