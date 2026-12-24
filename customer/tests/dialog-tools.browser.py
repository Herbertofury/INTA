"""Actual Help and request forms: private inference, icons, search, custom details."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright, expect

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check_album_retry(page,url,malformed):
    """Use only synthetic manifest entries; never open an original photo."""
    pending=[];blocked=[];errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
        companion:false,voice:false,sound:false,motion:'off',hints:false,screensavers:false,activityBubbles:false
    }));""")

    def local_only(route):
        request=route.request
        if request.method!='GET' or not request.url.startswith(url):
            blocked.append(request.method);route.abort();return
        path=urlsplit(request.url).path
        if path=='/assets/original/manifest.json':
            pending.append(path)
            route.fulfill(status=200,json=malformed if len(pending)==1 else {
                'images':[{'file':'fixture-a.jpg','displayFile':'fixture-a.jpg','role':'Synthetic first exhibit'}]
            })
        elif path=='/assets/original/testimonials.json':
            route.fulfill(status=200,json={'testimonials':[]})
        elif path in ('/api/config','/api/activity'):
            route.fulfill(status=404,json={})
        elif request.resource_type in ('image','font','media') or path.startswith('/assets/original/'):
            route.fulfill(status=204)
        else:
            route.continue_()

    page.route('**/*',local_only)
    page.goto(url+'#about')
    expect(page.locator('#testimonial-grid').get_by_text(
        'No customer stories are listed here right now.', exact=True)).to_be_visible()
    page.get_by_role('button',name='The INTA photo album',exact=True).press('Enter')
    album=page.locator('#info-dialog')
    error=album.get_by_text('The photo album couldn’t load. Please try again.',exact=True)
    expect(error).to_be_visible()
    assert len(pending)==1
    album.get_by_role('button',name='Open the album',exact=True).press('Enter')
    expect(album.get_by_text('Synthetic first exhibit.',exact=True)).to_be_visible()
    expect(error).to_have_count(0)
    assert len(pending)==2 and not blocked and not errors,(pending,blocked,errors)
    print(f'PASS About album: invalid images {type(malformed["images"]).__name__}, explicit Retry fetches once',flush=True)


def check_petz_retry(page,url):
    """Exercise the real launcher, but never start a session or load game assets."""
    pending=[];blocked=[];errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    manifest=url+'petz-release.json'

    def offline_petz(route):
        request=route.request
        target=urlsplit(request.url)
        if request.method!='GET' or not request.url.startswith(url) or (
            '/petz-media/' in target.path or '/petz5-media/' in target.path
            or target.path.endswith(('petz-session.mjs','petz5-session.mjs'))
        ):
            blocked.append(request.url);route.abort()
        elif request.url==manifest:
            pending.append(route)
        else:
            route.continue_()
    page.route('**/*',offline_petz)

    for move_focus in (False,True):
        pending.clear()
        page.goto(url);page.wait_for_load_state('networkidle')
        launch=page.locator('#petz-launch')
        launch.scroll_into_view_if_needed();launch.focus()
        before_scroll=page.evaluate('scrollY')
        with page.expect_request(manifest):
            page.keyboard.press('Enter')
        expect(launch).to_be_disabled()
        page.keyboard.press('Enter')
        if move_focus:
            elsewhere=page.locator('.site-header .brand')
            elsewhere.evaluate('node=>node.focus({preventScroll:true})')
            expect(elsewhere).to_be_focused()
            elsewhere.evaluate('node=>node.blur()')
        pending[0].fulfill(status=404,content_type='application/json',body='{}')
        expect(page.locator('#petz-status')).to_contain_text('temporarily unavailable')
        expect(launch).to_be_enabled()
        assert len(pending)==1 and page.evaluate('scrollY')==before_scroll
        if move_focus:
            expect(launch).not_to_be_focused()
        else:
            expect(launch).to_be_focused()
            with page.expect_request(manifest):
                page.keyboard.press('Enter')
            expect(launch).to_be_disabled()
            assert len(pending)==2
            pending[1].fulfill(status=404,content_type='application/json',body='{}')
            expect(launch).to_be_focused()
    assert not blocked and not errors,(blocked,errors)
    print('PASS Petz unavailable: keyboard retry, no duplicate or automatic launch, no focus steal or media',flush=True)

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
    outcome=guide.locator('[data-help-outcome=still]')
    outcome.tap() if touch else outcome.click()
    expect(guide.locator('.help-steps')).to_contain_text('Tried; still a problem')
    app=guide.get_by_role('combobox',name='App name')
    app.fill('INTA custom editor')
    choice=guide.get_by_role('option',name='Use “INTA custom editor”')
    expect(choice).to_be_visible()
    choice.tap() if touch else choice.click()
    expect(guide.locator('[name=helpApp]')).to_have_value('INTA custom editor')
    expect(guide.locator('.help-steps')).not_to_contain_text('Tried; still a problem')
    guide.locator('#help-root').get_by_role('button',name='Message INTA',exact=True).click()
    request=page.locator('#request-dialog')
    expect(request).to_be_visible();expect(guide).to_be_hidden()
    requestText=request.locator('[name=message]')
    expect(requestText).to_have_value(__import__('re').compile('App: INTA custom editor'))
    assert 'Checks:' not in requestText.input_value() and 'Microsoft Excel' not in requestText.input_value()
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

def check_printer_handoff(page,url,width,touch,case):
    """Inspect the composed draft, never open the mailer or send a request."""
    errors=[];blocked=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    def local_only(route):
        if route.request.method=='GET' and route.request.url.startswith(url):
            return route.continue_()
        blocked.append(route.request.method)
        route.abort()
    page.route('**/*',local_only)
    page.goto(url)
    page.wait_for_load_state('networkidle')
    def activate(selector):
        control=page.locator(selector)
        control.tap() if touch else control.click()
    def close_bubble():
        if page.locator('.companion-bubble-close').is_visible():
            activate('.companion-bubble-close')

    if case in ('model field then message','model field then schedule'):
        action=case.split()[-1]
        issue='My printer is offline on Windows 11'
        page.locator('#home-problem-text').fill(issue)
        activate('#home-problem button')
        model=page.locator('[name=helpModel]')
        model.fill('HP OfficeJet Pro 9015e')
        model.press('Tab')
        activate('[data-help-outcome="still"]')
        expect(page.locator('.help-steps')).to_contain_text('Tried')
        model.fill('Brother HL-L2460DW')
        # No preliminary blur: the very first click has to commit and hand off.
        activate(f'.help-contact [data-help-action="{action}"]')
        expect(page.locator('#request-dialog')).to_be_visible()
        expect(page.locator('#help-dialog')).to_be_hidden()
        text=page.locator('#request-message').input_value()
        assert text==issue+'\nModel: Brother HL-L2460DW\nDevice: Windows 11',text
        assert 'hll2460dw' in page.locator('#request-issue-tip a').get_attribute('href')
        assert not errors and not blocked,(errors,blocked)
        print(f'PASS {width}px: {case}, first activation, new model and no prior checks',flush=True)
        return

    original='My HP 9015e printer is offline on Windows 11'
    changed=case!='same printer reworded'
    if changed:
        activate('.hero-actions [data-action="schedule"]')
        page.locator('#request-message').fill(original)
        close_bubble()
        activate('#request-issue-tip button')
    else:
        page.locator('#home-problem-text').fill(original)
        activate('#home-problem button')
    expect(page.locator('[name=helpModel]')).to_have_value('HP OfficeJet Pro 9015e')
    page.locator('[name=helpConnection]').select_option('usb')
    activate('[data-help-outcome="still"]')
    expect(page.locator('.help-steps')).to_contain_text('Tried')

    issue={
        'new brand without model':'My Brother printer is offline',
        'same brand new model':'My HP ENVY 6055e printer is offline',
        'same printer reworded':'My HP printer is still offline. The tray is full.',
    }[case]
    page.locator('#help-issue').fill(issue)
    activate('.help-contact [data-help-action="message"]')
    expect(page.locator('#request-dialog')).to_be_visible()
    text=page.locator('#request-message').input_value()
    link=page.locator('#request-issue-tip a').get_attribute('href')
    if case=='new brand without model':
        assert text==issue,text
        assert urlsplit(link).hostname=='support.brother.com',link
    elif case=='same brand new model':
        assert text==issue+'\nModel: HP ENVY 6055e',text
        assert urlsplit(link).hostname=='support.hp.com' and '2100187510' in link,link
    else:
        assert text.startswith(issue) and 'HP OfficeJet Pro 9015e' in text
        assert 'Connection: usb' in text and 'tried; issue remains' in text
        assert urlsplit(link).hostname=='support.hp.com' and '37934143' in link,link

    close_bubble()
    if changed:
        activate('#previous-request-draft summary')
        expect(page.locator('#previous-request-draft textarea')).to_have_value(original)
        activate('#previous-request-draft summary')
    activate('#request-next')
    page.locator('#request-name').fill('Preview Fixture')
    page.locator('#request-email').fill('preview@example.invalid')
    activate('#request-next')
    assert page.locator('#request-review p').text_content()==text
    activate('[name=consent]')
    activate('#request-submit')
    draft=urlsplit(page.locator('#email-open').get_attribute('href'))
    assert draft.scheme=='mailto'
    body=parse_qs(draft.query)['body'][0]
    assert text in body
    if changed:
        assert all(token not in body for token in ('9015e','Windows 11','Connection: usb','Checks:')),body
    activate('#edit-request')
    assert page.locator('#request-message').input_value()==text
    assert not errors and not blocked,(errors,blocked)
    print(f'PASS {width}px: {case}, request, review, email draft and edit',flush=True)

def check_pending_guide(page,url,touch,offline):
    """Hold the lazy module. Neither Help nor the companion may gate a request."""
    pending=[];errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    def local(route):
        req=route.request
        if req.method!='GET' or not req.url.startswith(url):
            errors.append('Unexpected request');return route.abort()
        path=urlsplit(req.url).path
        if path.endswith('/api/config'):return route.abort('internetdisconnected')
        if '/api/' in path:
            errors.append('Unexpected API request');return route.abort()
        if path.endswith('/help.js'):pending.append(route);return
        return route.fallback()
    page.route('**/*',local)
    page.goto(url)
    root=page.locator('#help-root')
    request=root.get_by_role('button',name='Request help',exact=True)
    close=root.get_by_role('button',name='Close',exact=True)
    def start(issue):
        page.locator('#home-problem-text').fill(issue)
        find=page.locator('#home-problem button')
        find.tap() if touch else find.press('Enter')
        expect(root.get_by_role('status')).to_be_visible()
        expect(request).to_be_visible();expect(close).to_be_visible()
        if not touch:
            page.keyboard.press('Tab')
            expect(request).to_be_focused()
    try:
        start('Synthetic notebook issue')
        if touch:close.tap()
        else:
            page.keyboard.press('Tab');expect(close).to_be_focused()
            page.keyboard.press('Space')
        expect(page.locator('#help-dialog')).to_be_hidden()
        expect(page.locator('#home-problem button')).to_be_focused()
        start('A different synthetic issue')
        assert len(pending)==1
        if offline:
            pending.pop().abort('internetdisconnected')
            expect(root.get_by_role('link',name='Message INTA')).to_be_visible()
            if not touch:expect(request).to_be_focused()
        request.tap() if touch else page.keyboard.press('Enter')
        message=page.locator('#request-message')
        expect(message).to_be_visible();expect(message).to_have_value('')
        message.fill('My own unsent notes')
        if not offline:
            lazy=pending.pop()
            with page.expect_request_finished(lambda r:r==lazy.request):
                lazy.fallback()
            page.wait_for_load_state('networkidle')
        expect(page.locator('#help-dialog')).to_be_hidden()
        expect(message).to_be_focused();expect(message).to_have_value('My own unsent notes')
        expect(page.locator('[name=consent]')).not_to_be_checked()
        assert not pending and not errors,errors
        print(f'PASS pending guide: touch={touch}, offline={offline}, close/reopen and unsent request retained',flush=True)
    finally:
        for route in pending:route.abort()

def check_exact_service(page,url):
    """A real keyboard-only selection must stay editable and never submit a request."""
    blocked=[];errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    def local_only(route):
        request=route.request
        if request.method!='GET' or not request.url.startswith(url):
            blocked.append(request.method);return route.abort()
        if '/api/' in urlsplit(request.url).path:
            return route.fulfill(status=404,json={})
        return route.continue_()
    page.route('**/*',local_only)
    page.goto(url)
    page.get_by_role('button',name='Let’s get it working',exact=True).press('Enter')
    box=page.get_by_role('combobox',name='What can we help with?')
    native=page.locator('#request-service')
    label=native.locator('option[value="printer"]').text_content()
    before=native.input_value()
    assert before!='printer' and label
    box.fill(label[:3])
    box.press('Enter')
    expect(native).to_have_value(before)
    box.fill(label.lower())
    box.press('Enter')
    expect(native).to_have_value('printer')
    expect(box).to_have_value(label)
    expect(box).to_have_attribute('aria-expanded','false')
    box.press('Tab')
    expect(page.locator('#request-message')).to_be_visible()
    expect(page.locator('[name=consent]')).not_to_be_checked()
    assert not blocked and not errors,(blocked,errors)
    print('PASS exact service keyboard choice: partial refused, exact accepted, request unsent',flush=True)


def check_guide_topic_keyboard_focus(page,url,width):
    """A real keyboard topic change must not drop focus into the dialog shell."""
    errors=[];blocked=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.add_init_script("""localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({
        companion:false,voice:false,sound:false,motion:'off',hints:false,screensavers:false,activityBubbles:false
    }));""")
    def local_only(route):
        request=route.request
        if request.method=='GET' and request.url.startswith(url):
            return route.continue_()
        blocked.append(request.method);route.abort()
    page.route('**/*',local_only)
    page.goto(url)
    page.wait_for_load_state('networkidle')
    page.locator('#home-problem-text').fill('My application behaves differently at lunch')
    page.locator('#home-problem button').press('Enter')
    guide=page.locator('#help-dialog')
    expect(guide).to_be_visible()
    topic=guide.locator('[data-help-category=printer]')
    expect(topic).to_have_attribute('aria-pressed','false')
    topic.press('Enter')
    expect(topic).to_have_attribute('aria-pressed','true')
    expect(guide.locator('#help-guide-title')).to_be_visible()
    expect(topic).to_be_focused()
    assert topic.evaluate("""node=>{
        const r=node.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
        const hit=document.elementFromPoint(x,y);
        return x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&(hit===node||node.contains(hit));
    }"""),'Focused topic is outside the visible dialog'
    adjacent=topic.evaluate("""node=>node.nextElementSibling?.dataset.helpCategory||null""")
    if adjacent:
        page.keyboard.press('Tab')
        expect(guide.locator(f'[data-help-category="{adjacent}"]')).to_be_focused()
    else:
        previous=topic.evaluate("""node=>node.previousElementSibling?.dataset.helpCategory||null""")
        assert previous,'Printer topic has no keyboard neighbor'
        page.keyboard.press('Shift+Tab')
        expect(guide.locator(f'[data-help-category="{previous}"]')).to_be_focused()
    assert not errors and not blocked,(errors,blocked)
    print(f'PASS {width}px guided-help keyboard topic selection retains visible focus and neighbor order',flush=True)


def main():
    p=argparse.ArgumentParser();p.add_argument('--browser',required=True);p.add_argument('--served-root',type=Path,default=Path(__file__).resolve().parents[1]);args=p.parse_args()
    service=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=service.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.browser,headless=True)
            for malformed in ({'images':[]},{'images':{'length':1}}):
                with browser.new_context(viewport={'width':1280,'height':900},reduced_motion='reduce',service_workers='block') as album_context:
                    check_album_retry(album_context.new_page(),f'http://127.0.0.1:{service.server_port}/',malformed)
            ctxt=browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce',service_workers='block')
            check_petz_retry(ctxt.new_page(),f'http://127.0.0.1:{service.server_port}/')
            ctxt.close()
            for width,height,touch in [(1440,960,False),(390,844,True)]:
                ctxt=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                page=ctxt.new_page()
                check(page,f'http://127.0.0.1:{service.server_port}/',width,touch)
                ctxt.close()
            with browser.new_context(viewport={'width':1280,'height':900},reduced_motion='reduce',service_workers='block') as keyboard_context:
                check_exact_service(keyboard_context.new_page(),f'http://127.0.0.1:{service.server_port}/')
            for width,height,touch in [(1280,900,False),(390,844,True)]:
                for offline in (False,True):
                    ctxt=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce',service_workers='block')
                    check_pending_guide(ctxt.new_page(),f'http://127.0.0.1:{service.server_port}/',touch,offline)
                    ctxt.close()
                for case in ('new brand without model','same brand new model','same printer reworded','model field then message','model field then schedule'):
                    ctxt=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce',service_workers='block')
                    check_printer_handoff(ctxt.new_page(),f'http://127.0.0.1:{service.server_port}/',width,touch,case)
                    ctxt.close()
            for width,height in [(320,568),(1280,900)]:
                with browser.new_context(viewport={'width':width,'height':height},reduced_motion='reduce',service_workers='block') as topic_context:
                    check_guide_topic_keyboard_focus(topic_context.new_page(),f'http://127.0.0.1:{service.server_port}/',width)
            browser.close()
    finally: service.shutdown();service.server_close()

if __name__=='__main__': main()
