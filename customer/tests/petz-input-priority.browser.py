"""Click real INTA controls with representative opaque pet pixels covering them."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


MOUNT = """async edition=>{
  window.gameInput=[];
  const probe=document.createElement('div');
  Object.assign(probe.style,{position:'fixed',top:'0',left:'0',width:'20px',height:'22px',zIndex:'65'});
  document.body.append(probe);
  if(edition==='catz'){
    const {mountPetzOverlay}=await import('/petz-overlay.mjs');
    const overlay=mountPetzOverlay({sendInput:(message)=>gameInput.push(message)});
    const pixels=new Uint8ClampedArray(64*64*4);pixels.fill(255);
    overlay.present(pixels,64,64);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  }else{
    const {mountPetz5DesktopBridge}=await import('/petz5-desktop-bridge.mjs');
    const stage=document.createElement('div'),canvas=document.createElement('canvas'),frame=document.createElement('canvas');
    canvas.tabIndex=0;frame.id='petz-native-desktop-alpha';
    frame.width=innerWidth;frame.height=innerHeight;
    Object.assign(frame.style,{position:'fixed',inset:0,width:'100%',height:'100%',pointerEvents:'none'});
    frame.getContext('2d').fillRect(0,0,frame.width,frame.height);
    stage.append(canvas,frame);document.body.append(stage);
    canvas.hidden=true;
    canvas.addEventListener('pointerdown',()=>gameInput.push(0x0201));
    canvas.addEventListener('pointerup',()=>gameInput.push(0x0202));
    mountPetz5DesktopBridge(canvas);
  }
}"""


def verify(page,url,edition,touch):
    page.add_init_script("localStorage.setItem('inta.customer.preferences.v1',JSON.stringify({companion:false,activityBubbles:false}));")
    page.goto(url,wait_until='networkidle')
    page.evaluate(MOUNT,edition)
    def click(locator):
        locator.tap() if touch else locator.click()
    if touch:
        page.touchscreen.tap(8,10)
    else:
        page.mouse.click(8,10)
    assert page.evaluate('gameInput.filter(x=>x===513).length')==1, 'pet input elsewhere was lost'
    field=page.locator('#home-problem-text')
    click(field)
    expect(field).to_be_focused()
    page.keyboard.type('Synthetic printer problem')
    expect(field).to_have_value('Synthetic printer problem')
    click(page.locator('#home-problem button'))
    expect(page.locator('#help-dialog')).to_be_visible()
    assert page.evaluate('gameInput.filter(x=>x===513).length')==1, 'a site control sent a native game press'
    print(f'PASS {edition} {"touch" if touch else "mouse"}: real input focus and help click win over opaque pixels',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--browser',required=True)
    ap.add_argument('--served-root',type=Path,required=True)
    args=ap.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.served_root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path=args.browser)
            for edition in ['catz','petz5']:
                for width,height,touch in [(1280,800,False),(390,844,True)]:
                    ctx=b.new_context(viewport={'width':width,'height':height},has_touch=touch,reduced_motion='reduce')
                    verify(ctx.new_page(),f'http://127.0.0.1:{server.server_port}/',edition,touch)
                    ctx.close()
            b.close()
    finally:
        server.shutdown();server.server_close()


if __name__=='__main__':
    main()
