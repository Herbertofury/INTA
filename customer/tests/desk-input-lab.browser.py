"""Exercise local virtual keyboard and mouse, including safe Notepad and intake."""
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
    errors, writes = [], []
    page.on('pageerror', lambda error:errors.append(str(error)))
    page.on('request', lambda request:writes.append(request.url) if request.method not in ('GET','HEAD') else None)
    page.route('**/api/**',lambda route:route.fulfill(status=503,json={'fixture':True}))
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.goto(origin+'/',wait_until='domcontentloaded')

    def activate(locator):
        locator.tap() if touch else locator.click()

    page.locator('.desktop-scene').scroll_into_view_if_needed()
    for target in ('.desk-mouse-figure','.desk-keyboard','.disk','#scene-lamp','.notebook'):
        assert page.locator(target).evaluate('''e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}'''), (page.viewport_size,target)
    entry=page.get_by_role('button',name='Try the virtual mouse' if touch else 'Try the virtual keyboard')
    activate(entry)
    lab=page.locator('#workstation-input-lab')
    expect(lab).to_have_attribute('data-ready','true')
    desk=page.locator('.ws-desk-deck')
    keyboard=desk.get_by_role('region',name='Practice keyboard')
    mouse=desk.get_by_role('region',name='Virtual mouse')
    expect(keyboard).to_be_visible()
    expect(mouse).to_have_attribute('data-profile','classic')
    assert len(keyboard.locator('.dk-key').all())>=100
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), page.viewport_size
    field=lab.locator('[data-input-field]')
    key=lambda code:keyboard.locator(f'[data-dk-code={code}]')
    for code in ('ShiftLeft','KeyH','KeyI','Space','Digit2','Backspace','Enter'):
        activate(key(code))
    expect(field).to_have_value('Hi \n')
    problem=lab.get_by_role('combobox',name='Show a problem')
    problem.select_option('missing')
    activate(key('KeyE'))
    expect(field).to_have_value('Hi \n')
    expect(lab.locator('[data-input-status]')).to_contain_text('did not register')
    problem.select_option('repeat')
    activate(key('KeyX'))
    expect(field).to_have_value('Hi \nxxx')
    problem.select_option('normal')
    activate(lab.get_by_role('button',name='Type into Notepad instead'))
    notes=page.locator('.ws-notepad')
    expect(notes).to_be_visible()
    activate(key('KeyZ'))
    expect(notes).to_have_value('z')
    expect(lab.get_by_role('textbox',name='Virtual Notepad preview')).to_have_value('z')
    expect(field).to_have_value('Hi \nxxx')
    activate(lab.get_by_role('button',name='Use the practice typing box'))

    def hold(code):
        button=key(code)
        button.scroll_into_view_if_needed()
        dims=button.bounding_box()
        point={'x':dims['x']+dims['width']/2,'y':dims['y']+dims['height']/2}
        assert button.evaluate('(key, p) => key.contains(document.elementFromPoint(p.x, p.y))',point), (page.viewport_size, code, point)
        if touch:
            devtools=page.context.new_cdp_session(page)
            devtools.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[point]})
            return lambda cancel=False: devtools.send('Input.dispatchTouchEvent',{'type':'touchCancel' if cancel else 'touchEnd','touchPoints':[]})
        page.mouse.move(point['x'],point['y'])
        page.mouse.down()
        def release(cancel=False):
            if cancel: page.mouse.move(1,1)
            page.mouse.up()
        return release

    import re
    field.fill('')
    release=hold('KeyE')
    expect(field).to_have_value(re.compile(r'^e{2,}$'))
    release()
    stopped=field.input_value()
    page.wait_for_timeout(175)  # two repeat intervals, used to assert that output has stopped
    assert field.input_value()==stopped
    field.fill('abcdefgh')
    release=hold('Backspace')
    expect(field).to_have_value(re.compile(r'^a(?:b(?:c(?:d(?:e(?:f)?)?)?)?)?$'))
    release(True)
    stopped=field.input_value()
    page.wait_for_timeout(175)
    assert field.input_value()==stopped
    release=hold('CapsLock')
    page.wait_for_timeout(505)
    expect(key('CapsLock')).to_have_attribute('aria-pressed','false')
    release()
    expect(key('CapsLock')).to_have_attribute('aria-pressed','true')
    activate(key('CapsLock'))

    def blank_line_caret(textarea):
        def place(text):
            textarea.fill(text)
            textarea.press('Control+Home')
            assert textarea.evaluate('el=>el.selectionStart')==0
        place('\nabc')
        activate(key('Home'))
        assert textarea.evaluate('el=>el.selectionStart')==0
        place('\nabc')
        activate(key('ArrowDown'))
        assert textarea.evaluate('el=>el.selectionStart')==1
        place('\n\nabc')
        activate(key('ArrowDown'))
        assert textarea.evaluate('el=>el.selectionStart')==1

    blank_line_caret(field)
    activate(lab.get_by_role('button',name='Type into Notepad instead'))
    blank_line_caret(notes)
    notes.fill("z")
    activate(lab.get_by_role('button',name='Use the practice typing box'))

    cursor=lab.locator('[data-input-cursor]')
    grip=mouse.get_by_role('button',name='Move mouse with arrow keys')
    # Keyboard-operable alternative to moving the physical simulation.
    before=cursor.evaluate('(el)=>el.style.left')
    grip.focus()
    page.keyboard.press('ArrowRight')
    assert cursor.evaluate('(el)=>el.style.left')!=before
    lift=mouse.locator('[data-desk-mouse-lift]')
    activate(lift)
    expect(lift).to_have_attribute('aria-pressed','true')
    before=cursor.evaluate('(el)=>el.style.left')
    grip.focus()
    page.keyboard.press('ArrowRight')
    assert cursor.evaluate('(el)=>el.style.left')==before
    activate(lift)
    expect(lift).to_have_attribute('aria-pressed','false')
    activate(mouse.locator('[data-desk-mouse-button=right]'))
    expect(lab.locator('[data-input-menu]')).to_be_visible()
    activate(mouse.locator('[data-desk-mouse-wheel="96"]'))
    scroll=lab.locator('[data-input-scroll]')
    assert scroll.evaluate('(el)=>el.scrollTop')>0
    activate(mouse.locator('[data-desk-mouse-button=middle]'))
    expect(lab.locator('[data-input-status]')).to_contain_text('enabled auto-scroll')
    y=scroll.evaluate('(el)=>el.scrollTop')
    grip.focus()
    page.keyboard.press('ArrowUp')
    assert scroll.evaluate('(el)=>el.scrollTop')<y
    activate(mouse.locator('[data-desk-mouse-button=middle]'))
    expect(lab.locator('[data-input-status]')).to_contain_text('turned auto-scroll off')

    # Aim at the sample file by sliding the virtual mouse itself.
    if not touch:
        pad=lab.locator('[data-input-pad]')
        card=lab.locator('[data-input-card]')
        pr,cr=pad.bounding_box(),card.bounding_box()
        for _ in range(32):
            pos=cursor.bounding_box()
            dx=cr['x']+cr['width']/2-pos['x']
            dy=cr['y']+cr['height']/2-pos['y']
            if abs(dx)<13 and abs(dy)<13:break
            grip.focus()
            page.keyboard.press(('ArrowRight' if dx>0 else 'ArrowLeft') if abs(dx)>abs(dy) else ('ArrowDown' if dy>0 else 'ArrowUp'))
        activate(mouse.locator('[data-desk-mouse-button=left]'))
        expect(card).to_have_attribute('aria-pressed','true')
        control=mouse.locator('[data-desk-mouse-button=left]')
        control.scroll_into_view_if_needed()
        handle=control.bounding_box()
        hx,hy=handle['x']+handle['width']/2,handle['y']+handle['height']/2
        original=card.evaluate('el=>el.style.left')
        for interruption in ('lostpointercapture','blur'):
            device=mouse.locator('.desk-mouse-device')
            device.evaluate("el=>el.addEventListener('pointerdown',e=>el.testPointer=e.pointerId,{once:true})")
            page.mouse.move(hx,hy)
            page.mouse.down()
            page.mouse.move(hx+13,hy+10,steps=3)
            expect(lab.locator('[data-input-status]')).to_contain_text('Dragging')
            if interruption=='blur':
                page.evaluate("window.dispatchEvent(new Event('blur'))")
            else:
                device.evaluate('el=>el.releasePointerCapture(el.testPointer)')
                page.mouse.move(hx+14,hy+11)
            page.mouse.up()
            expect(lab.locator('[data-input-status]')).to_contain_text('interrupted')
            assert card.evaluate('el=>el.style.left')==original
            for _ in range(45):
                cr=card.bounding_box()
                pos=cursor.bounding_box()
                dx=cr['x']+cr['width']/2-pos['x']
                dy=cr['y']+cr['height']/2-pos['y']
                if abs(dx)<13 and abs(dy)<13:break
                grip.focus()
                page.keyboard.press(('ArrowRight' if dx>0 else 'ArrowLeft') if abs(dx)>abs(dy) else ('ArrowDown' if dy>0 else 'ArrowUp'))
            control.scroll_into_view_if_needed()
            handle=control.bounding_box()
            hx,hy=handle['x']+handle['width']/2,handle['y']+handle['height']/2
        page.mouse.move(hx,hy)
        page.mouse.down()
        page.mouse.move(hx+26,hy+19,steps=5)
        page.mouse.up()
        expect(lab.locator('[data-input-status]')).to_contain_text('dropped')
        assert card.bounding_box()['x']!=cr['x']
        activate(lab.get_by_role('button',name='Reset practice'))
        initial=card.evaluate('el=>el.style.left')
        status=lab.locator('[data-input-status]')
        grip.focus()
        for end_key in ('Escape','Tab','Enter'):
            grip.focus()
            for _ in range(60):
                item,point=card.bounding_box(),cursor.bounding_box()
                dx=item['x']+item['width']/2-point['x']
                dy=item['y']+item['height']/2-point['y']
                if abs(dx)<12 and abs(dy)<11:break
                page.keyboard.press(('ArrowRight' if dx>0 else 'ArrowLeft') if abs(dx)>abs(dy) else ('ArrowDown' if dy>0 else 'ArrowUp'))
            page.keyboard.press('Space')
            expect(grip).to_have_attribute('aria-pressed','true')
            page.keyboard.press('Shift+ArrowRight')
            expect(status).to_contain_text('Dragging')
            assert card.evaluate('el=>el.style.left')!=initial
            page.keyboard.press(end_key)
            expect(grip).to_have_attribute('aria-pressed','false')
            if end_key=='Enter':
                expect(status).to_contain_text('dropped')
                assert card.evaluate('el=>el.style.left')!=initial
            else:
                expect(status).to_contain_text('interrupted')
                assert card.evaluate('el=>el.style.left')==initial
    activate(mouse.get_by_text('Mouse settings',exact=True))
    mouse.locator('[data-desk-mouse-profile]').select_option('gaming')
    expect(mouse).to_have_attribute('data-profile','gaming')
    activate(keyboard.get_by_text('Keyboard settings',exact=True))
    keyboard.locator('select').select_option('gaming')
    expect(keyboard).to_have_attribute('data-profile','gaming')
    field.fill('PRIVATE DEMO TEXT')
    problem.select_option('wheel')
    activate(lab.get_by_role('button',name='Get input help'))
    help_dialog=page.locator('#help-dialog')
    expect(help_dialog).to_be_visible()
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value('My mouse wheel scrolls in the opposite direction to what I expect.')
    expect(help_dialog.get_by_role('heading', name='Let’s check your keyboard or mouse.')).to_be_visible()
    assert help_dialog.locator('.help-tools a').count()==0, 'Do not assume which device is affected'
    device=help_dialog.get_by_role('combobox', name='Device with the problem')
    device.fill('Windows 11')
    activate(help_dialog.get_by_role('option',name='Windows 11',exact=False).first)
    expect(help_dialog.locator('.help-tools a').first).to_have_attribute('href','https://support.microsoft.com/en-us/windows/hardware/input-devices/mouse-and-keyboard-problems-in-windows')
    page.keyboard.press('Escape')
    problem.select_option('repeat')
    activate(lab.get_by_role('button',name='Get input help'))
    expect(help_dialog.get_by_role('heading', name='Let’s check your keyboard or mouse.')).to_be_visible()
    expect(help_dialog.locator('[name=helpIssue]')).to_have_value('A single key press on my keyboard produces repeated characters.')
    page.keyboard.press('Escape')
    problem.select_option('wheel')
    activate(lab.get_by_role('button',name='Prepare a help request'))
    request=page.locator('#request-dialog')
    expect(request).to_be_visible()
    assert 'My mouse wheel scrolls' in request.locator('#request-message').input_value()
    assert 'PRIVATE DEMO TEXT' not in request.locator('#request-message').input_value()
    page.keyboard.press('Escape')
    for code in ('CapsLock','NumLock','ScrollLock','ControlLeft','ShiftLeft'):
        activate(key(code))
    expect(key('ControlLeft')).to_have_attribute('aria-pressed','true')
    activate(lab.get_by_role('button',name='Reset practice'))
    for code,pressed in (('CapsLock','false'),('NumLock','true'),('ScrollLock','false'),('ControlLeft','false'),('ShiftLeft','false')):
        expect(key(code)).to_have_attribute('aria-pressed',pressed)
    expect(keyboard).to_have_attribute('data-profile','gaming')
    expect(mouse).to_have_attribute('data-profile','gaming')
    expect(page.locator('.ws-notepad')).to_have_value('z')
    expect(field).to_have_value('')
    activate(key('KeyA'))
    activate(key('Numpad1'))
    expect(field).to_have_value('a1')
    field.focus()
    field.evaluate('(el)=>el.setSelectionRange(0,1)')
    activate(key('KeyQ'))
    expect(field).to_have_value('q1')
    # Real touch movement and touchCancel, including an intentional retry.
    if touch:
        problem.select_option('normal')
        activate(lab.get_by_role('button',name='Reset practice'))
        card=lab.locator('[data-input-card]')
        control=mouse.locator('[data-desk-mouse-button=left]')
        control.scroll_into_view_if_needed()
        def aim():
            for _ in range(60):
                cr=card.bounding_box()
                pos=cursor.bounding_box()
                dx=cr['x']+cr['width']/2-pos['x']
                dy=cr['y']+cr['height']/2-pos['y']
                if abs(dx)<12 and abs(dy)<11:return
                grip.focus()
                page.keyboard.press(('ArrowRight' if dx>0 else 'ArrowLeft') if abs(dx)>abs(dy) else ('ArrowDown' if dy>0 else 'ArrowUp'))
            raise AssertionError('Could not aim the virtual cursor at the sample file')
        cdp=page.context.new_cdp_session(page)
        def held_drag(phase):
            aim()
            control.scroll_into_view_if_needed()
            r=control.bounding_box()
            x,y=r['x']+r['width']/2,r['y']+r['height']/2
            cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
            cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+20,'y':y+14}]})
            cdp.send('Input.dispatchTouchEvent',{'type':phase,'touchPoints':[]})
        original=card.evaluate('el=>el.style.left')
        for _ in range(2):
            held_drag('touchCancel')
            expect(lab.locator('[data-input-status]')).to_contain_text('interrupted')
            assert card.evaluate('el=>el.style.left')==original
            expect(card).to_have_attribute('aria-pressed','false')
        held_drag('touchEnd')
        expect(lab.locator('[data-input-status]')).to_contain_text('dropped')
        assert card.evaluate('el=>el.style.left')!=original
        activate(lab.get_by_role('button',name='Reset practice'))
        problem.select_option('drag')
        held_drag('touchCancel')
        expect(lab.locator('[data-input-status]')).to_contain_text('dropped before the button was released')
        assert card.evaluate('el=>el.style.left')!=original
    assert not writes and not errors,(writes,errors)
    print(f'PASS {page.viewport_size["width"]}px: virtual keys, Notepad, mouse, scenarios, and private help handoff',flush=True)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--browser',type=Path,required=True)
    parser.add_argument('--served-root',type=Path,required=True)
    args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=args.served_root))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=str(args.browser))
            for width,height,touch in ((1366,860,False),(768,900,False),(390,844,True),(320,760,True)):
                context=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,is_mobile=touch,reduced_motion='reduce')
                verify(context.new_page(),f'http://127.0.0.1:{server.server_port}',touch)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__=='__main__':
    main()
