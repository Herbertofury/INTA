"""Actual INTA anonymous bubbles, input clearance and modal precedence."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ITEMS = [{'kind': kind, 'topic': topic, 'private': 'DO NOT DISPLAY'} for kind, topic in
         [('request', 'computer'), ('account', 'general'), ('fixed', 'wifi'), ('helped', 'printer')]]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(page, url, width, touch, shots):
    errors, writes = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: writes.append(request.url) if request.method != 'GET' else None)
    page.add_init_script("""Math.random=()=>.5;
        localStorage.setItem('inta.customer.preferences.v1', JSON.stringify({companion:false}));""")
    page.route('**/api/activity', lambda route: route.fulfill(json={'items': ITEMS}))
    page.goto(url, wait_until='networkidle')
    rows = page.locator('.shared-orb')
    expect(rows).to_have_count(2, timeout=8500)
    issues = rows.evaluate_all("""rows => {
      const seen = [];
      const selectors='main :is(button,a[href],input,select,textarea,[role="button"],[role="slider"]), header :is(a[href],button), .petz-dock button, footer :is(a[href],button), #companion-return';
      const controls=[...document.querySelectorAll(selectors)]
        .filter(c=>!c.disabled && c.getClientRects().length && getComputedStyle(c).visibility==='visible');
      const rects=controls.map(c=>[c,c.getBoundingClientRect()]);
      const range=document.createRange();
      for(const text of (innerWidth>640?document.querySelectorAll('#home-title,#view-home .lead'):[])){
         range.selectNodeContents(text);
         for(const box of range.getClientRects())if(box.width>0)rects.push([text,box]);
      }
      for (const row of rows) {
        const animations=[row.getAnimations()[0], row.querySelector('.shared-orb-caption').getAnimations()[0]];
        for (const animation of animations) animation.pause();
        for (let i=1;i<48;i++) {
          for (const animation of animations) animation.currentTime=animation.effect.getTiming().duration*i/48;
          for (const el of row.children) {
            const a=el.getBoundingClientRect();
            if (el.matches('.shared-orb-caption') && +getComputedStyle(el).opacity<.01) continue;
            for (const [c,b] of rects) {
              if(Math.max(a.left,b.left,0)<Math.min(a.right,b.right,innerWidth)
                && Math.max(a.top,b.top,0)<Math.min(a.bottom,b.bottom,innerHeight))
                seen.push([el.className,c.textContent.trim().slice(0,48),i]);
            }
          }
        }
        for (const animation of animations) animation.currentTime=animation.effect.getTiming().duration*.54;
      }
      return seen;
    }""")
    assert not issues, issues
    assert page.get_by_text('DO NOT DISPLAY', exact=True).count() == 0
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(shots / f'bubbles-{width}.png'))
    text = page.locator('#home-problem-text')
    if touch:
        text.tap()
    else:
        text.click()
    expect(text).to_be_focused()
    text.fill('My printer cannot connect')
    page.locator('#home-problem button').click()
    expect(page.locator('#help-dialog')).to_be_visible()
    expect(page.locator('#shared-activity')).to_be_hidden()
    assert not errors and not writes, (errors, writes)
    print(f'PASS {width}px: two anonymous bubbles; sampled faces and captions clear controls; issue entry and help dialog usable', flush=True)



def verify_keyboard(browser, url):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 800})
    page = ctx.new_page()
    page.add_init_script("""Math.random=()=>.5;
        localStorage.setItem('inta.customer.preferences.v1', JSON.stringify({companion:false}));
        const fetchOriginal=window.fetch.bind(window);
        const accountDelay=new Promise(resolve=>window.releaseAccount=resolve);
        window.fetch=(input,...args)=>location.hash==='#account'&&input==='./api/config'
            ? accountDelay.then(()=>fetchOriginal(input,...args)) : fetchOriginal(input,...args);""")
    page.route('**/api/activity', lambda route: route.fulfill(json={'items': [
        {'kind': 'request', 'topic': 'computer'}, {'kind': 'account', 'topic': 'general'},
    ]}))
    page.goto(url, wait_until='networkidle')
    request = page.get_by_role('button', name='A help request was saved')
    expect(request).to_be_attached(timeout=8000)
    request.focus()
    expect(request).to_be_focused()
    page.keyboard.press('Enter')
    expect(page.locator('#request-dialog')).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.locator('#request-dialog')).to_be_hidden()
    expect(page.locator('#main')).to_be_focused()
    account = page.get_by_role('button', name='A new INTA account was set up')
    expect(account).to_be_attached(timeout=8000)
    account.focus()
    page.keyboard.press('Enter')
    expect(page.locator('#account-title')).to_have_text('My space')
    expect(page.locator('#account-title')).to_be_focused()
    page.evaluate('releaseAccount()')
    expect(page.locator('#account-title')).to_have_text('A little space for you.')
    expect(page.locator('#account-title')).to_be_focused()
    contact = page.locator('#view-account').get_by_role('button', name='Call or email')
    contact.focus()
    page.keyboard.press('Enter')
    expect(page.locator('#info-dialog')).to_be_visible()
    page.keyboard.press('Escape')
    expect(contact).to_be_focused()
    print('PASS keyboard: disappearing request bubble restores focus; account heading survives update; ordinary dialog restores its opener', flush=True)
    ctx.close()



def verify_resize_focus(browser,url):
    ctx=browser.new_context(viewport={'width':1280,'height':800})
    page=ctx.new_page()
    page.add_init_script("""Math.random=()=>.5;
        localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false}));""")
    page.route('**/api/activity',lambda route:route.fulfill(json={'items':[
        {'kind':'request','topic':'computer'},{'kind':'helped','topic':'printer'},
    ]}))
    page.goto(url,wait_until='networkidle')
    request=page.get_by_role('button',name='A help request was saved')
    expect(request).to_be_visible(timeout=8000)
    request.evaluate('element=>element.focus({preventScroll:true})')
    expect(request).to_be_focused()
    page.set_viewport_size({'width':1150,'height':790})
    expect(request).to_have_count(0)
    expect(page.locator('#main')).to_be_focused()
    other=page.get_by_role('button',name='The printer guide helped')
    expect(other).to_be_visible(timeout=8000)
    field=page.locator('#home-problem-text')
    field.evaluate('element=>element.focus({preventScroll:true})')
    page.keyboard.type('Keep my draft')
    page.set_viewport_size({'width':1024,'height':768})
    expect(other).to_have_count(0)
    expect(field).to_be_focused()
    expect(field).to_have_value('Keep my draft')
    print('PASS resize: focused bubble falls back to main; a typing visitor keeps focus and draft',flush=True)
    ctx.close()



def verify_unanimated_feed(browser,url):
    ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,reduced_motion='reduce')
    ctx.add_cookies([{'name':'example_private','value':'not-for-public-activity','url':url}])
    page=ctx.new_page()
    requests=[]
    def feed(route):
        requests.append(route.request.all_headers())
        if len(requests)==2:
            route.fulfill(json={'items':[{'kind':'fixed','topic':'wifi','name':'PRIVATE FIXTURE'}]})
        else:
            route.fulfill(status=503,body='Fixture feed unavailable')
    page.route('**/api/activity',feed)
    page.goto(url,wait_until='networkidle')
    assert not requests
    assert page.locator('.site-footer [data-action="shared-activity"], .site-footer [data-action="activity"], .site-footer [data-action="privacy"]').count()==0
    page.get_by_role('button',name='Personalize this website').tap()
    page.get_by_role('button',name='Recent site activity').tap()
    panel=page.locator('#info-dialog')
    expect(panel).to_be_visible()
    expect(panel.locator('#shared-activity-reading')).to_contain_text('unavailable right now')
    panel.get_by_role('button',name='Try again').tap()
    expect(panel.get_by_role('list',name='Anonymous updates')).to_contain_text('A Wi-Fi issue was reported fixed')
    expect(panel).not_to_contain_text('PRIVATE FIXTURE')
    panel.get_by_role('button',name='Refresh updates').tap()
    expect(panel.locator('#shared-activity-reading')).to_contain_text('Showing the previous updates')
    expect(panel.get_by_role('list',name='Anonymous updates')).to_contain_text('A Wi-Fi issue was reported fixed')
    expect(page.locator('.shared-orb')).to_have_count(0)
    assert len(requests)==3 and not any('cookie' in headers for headers in requests),requests
    print('PASS reduced motion: manual anonymous list retry works; previous updates survive failure; no requests until opened',flush=True)
    ctx.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', required=True)
    parser.add_argument('--served-root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--screenshots', type=Path)
    parser.add_argument('--keyboard-only', action='store_true')
    args = parser.parse_args()
    service = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(args.served_root)))
    threading.Thread(target=service.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{service.server_port}/'
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.browser)
            for width, height, touch in ([] if args.keyboard_only else [(1280, 800, False), (390, 844, True), (360, 640, True)]):
                ctx = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch)
                verify(ctx.new_page(), url, width, touch, args.screenshots)
                ctx.close()
            verify_keyboard(browser, url)
            verify_resize_focus(browser, url)
            verify_unanimated_feed(browser, url)
            browser.close()
    finally:
        service.shutdown()
        service.server_close()


if __name__ == '__main__':
    main()
