"""Use the actual INTA desk with mouse and touch, not a standalone SVG test."""
import argparse
import functools
import math
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def center(rect):
    return rect['x'] + rect['width']/2, rect['y'] + rect['height']/2


def close_rect(a, b):
    return all(abs(a[k]-b[k])<.2 for k in a)


def drag(page, locator, dx, dy, touch):
    x, y = center(locator.bounding_box())
    if not touch:
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+dx,y+dy,steps=5)
        page.mouse.up()
        return
    session=page.context.new_cdp_session(page)
    event=lambda kind, points: session.send('Input.dispatchTouchEvent',{'type': kind, 'touchPoints': points})
    point=lambda px,py: [{'x':px,'y':py,'id':1,'radiusX':1,'radiusY':1}]
    try:
        event('touchStart',point(x,y))
        for i in range(1,6):
            event('touchMove',point(x+dx*i/5,y+dy*i/5))
        event('touchEnd',[])
    finally:
        session.detach()


def verify(page, url, touch):
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.goto(url,wait_until='domcontentloaded')
    scene=page.locator('#desktop-scene')
    scene.scroll_into_view_if_needed()
    rig=scene.locator('#desk-lamp-rig')
    base=rig.get_by_role('button',name='Move the lamp base')
    power=rig.locator('#scene-lamp')
    lower=rig.get_by_role('slider',name='Lower lamp arm')
    upper=rig.get_by_role('slider',name='Upper lamp arm')
    shade=rig.get_by_role('slider',name='Lamp shade angle')
    disk=scene.locator('.disk')
    table=scene.locator('.desk-surface')
    original=rig.bounding_box();saved_disk=disk.bounding_box()
    assert math.isfinite(original['x'])
    foot=rig.locator('.lamp-base-rubber').bounding_box()
    sleeve=disk.locator('.disk-sleeve').bounding_box()
    gap=sleeve['y']-foot['y']-foot['height']
    assert gap>=8, f'Lamp and cassette rest only {gap:.1f}px apart'
    expect(power).to_have_attribute('aria-pressed','false')
    power.tap() if touch else power.click()
    expect(power).to_have_attribute('aria-pressed','true')
    expect(scene).to_have_class('desktop-scene lamp-lit')
    beam=scene.locator('#lamp-directed-beam')
    original_beam=beam.get_attribute('d')
    for joint in [lower,upper,shade]:
        others=[other for other in [lower,upper,shade] if other!=joint]
        joint.focus()
        page.keyboard.press('End')
        expect(joint).to_have_attribute('aria-valuenow',joint.get_attribute('aria-valuemax'))
        for other in others:
            expect(other).to_have_attribute('aria-valuenow','0')
        assert beam.get_attribute('d')!=original_beam
        page.keyboard.press('r')
        expect(joint).to_have_attribute('aria-valuenow','0')
    # Drag the gripped base up into the room, clear of the desk surface.
    _, start_y=center(base.bounding_box())
    move_y=table.bounding_box()['y']-start_y-18
    drag(page,base,0,move_y,touch)
    moved=rig.bounding_box()
    assert moved['y']<original['y']-20,(original,moved)
    assert center(base.bounding_box())[1]<table.bounding_box()['y']
    assert close_rect(disk.bounding_box(),saved_disk),(disk.bounding_box(),saved_disk)
    expect(power).to_have_attribute('aria-pressed','true')
    base.focus();page.keyboard.press('r')
    assert close_rect(rig.bounding_box(),original),(rig.bounding_box(),original)
    # A real pointer drag on the shade is separate from the base and arm state.
    drag(page,shade,19,0,touch)
    assert shade.get_attribute('aria-valuenow')!='0'
    expect(lower).to_have_attribute('aria-valuenow','0')
    expect(upper).to_have_attribute('aria-valuenow','0')
    assert close_rect(rig.bounding_box(),original)
    power.tap() if touch else power.click()
    expect(power).to_have_attribute('aria-pressed','false')
    assert close_rect(disk.bounding_box(),saved_disk)
    disk.tap() if touch else disk.click()
    expect(page.locator('#view-arcade')).to_be_visible()
    print(f'PASS {"touch" if touch else "mouse"}: independent joints and light, drag off desk and reset, cassette unchanged and playable',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser',required=True)
    ap.add_argument('--served-root',type=Path,default=Path(__file__).resolve().parents[1])
    args=ap.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path=args.browser)
            for width,height,touch in [(1280,800,False),(390,844,True),(360,640,True)]:
                ctx=b.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                verify(ctx.new_page(),f'http://127.0.0.1:{server.server_port}/',touch)
                ctx.close()
            b.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
