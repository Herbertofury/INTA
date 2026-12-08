"""Browser-level Smart follow and Classic isolation using the real companion."""
import argparse
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

FIXTURE = """<!doctype html><meta charset=utf-8><link rel=stylesheet href=/mascot.css>
<style>body{margin:0;min-height:100vh} #target{position:fixed;left:280px;top:180px;width:100px;height:42px}
#host{position:fixed;right:1px;bottom:1px;width:130px;height:130px}</style>
<main><button type=button id=target>Try this action</button></main><div id=host></div>
<script type=module>
import {mountMascot} from '/mascot.js';
const host=document.querySelector('#host'), target=document.querySelector('#target');
window.clicks=0;target.addEventListener('click',()=>window.clicks++);
window.testMascot=mountMascot({container:host,roaming:true,settings:{
  character:'Clippy',followStyle:'smart',enabled:true,roam:true,motion:false,hints:false,
  idleReactions:false,sounds:false}});
await testMascot.ready;
testMascot.dismiss();
const actor=host.querySelector('.companion-actor'),animate=actor.animate.bind(actor);
window.returnMotions=[];
actor.animate=(frames,options)=>{
  const animation=animate(frames,options);
  if(options.duration===150)window.returnMotions.push(animation);
  return animation;
};
window.initialized=true;
</script>"""


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args): pass


def verify(page, origin, *, reduced=False):
    page.route('**/companion-travel-fixture',lambda route:route.fulfill(content_type='text/html',body=FIXTURE))
    page.goto(origin+'companion-travel-fixture')
    page.wait_for_function('window.initialized===true')
    position=page.evaluate("""async()=>{await testMascot.moveTo(148,151,false,false); return testMascot.getState().position;}""")
    page.evaluate("testMascot.setSettings({motion:true})")
    rect=page.locator('.companion-actor').bounding_box()
    button=page.locator('#target').bounding_box()
    assert rect['x']>=120 and rect['x']+rect['width']<button['x'],(rect,button)
    y=button['y']+button['height']/2
    page.mouse.move(205,105)
    page.mouse.move(230,128)
    page.wait_for_function("p=>testMascot.getState().position.x!==p.x||testMascot.getState().position.y!==p.y",arg=position)
    yielded=page.evaluate('testMascot.getState().position')
    page.mouse.move(426,y+80)
    page.evaluate('''() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))''')
    assert page.evaluate('testMascot.getState().position')==yielded, 'Smart returned on one boundary sample'
    page.mouse.move(291,y)
    page.wait_for_timeout(185)
    assert page.evaluate('testMascot.getState().position')==yielded, 'Smart returned despite re-entry'
    page.mouse.click(button['x']+15,y)
    assert page.evaluate('clicks')==1
    page.mouse.move(426,y+80)
    page.wait_for_function("p=>testMascot.getState().position.x===p.x&&testMascot.getState().position.y===p.y",arg=position)
    if reduced:
        assert page.evaluate('returnMotions.length')==0, 'Reduced motion must not animate the Smart return'
    else:
        page.wait_for_function('returnMotions.length===1',timeout=1500)
        assert page.evaluate('''async () => {
          const motion=returnMotions[0];
          await motion.ready;
          motion.pause();motion.currentTime=75;
          const target=document.querySelector('#target'),r=target.getBoundingClientRect();
          const clear=document.elementFromPoint(r.left+10,r.top+12)===target;
          motion.finish();
          return clear;
        }'''), 'A returning actor covered the real button'
        page.evaluate('returnMotions[0].finished')
    page.evaluate("testMascot.setSettings({followStyle:'classic'})")
    expect(page.locator('.page-companion')).to_have_attribute('data-follow-style','classic')
    page.evaluate("testMascot.moveTo(148,151,false,false)")
    classic=page.evaluate('testMascot.getState().position')
    page.mouse.move(205,105)
    page.mouse.move(230,128)
    page.wait_for_timeout(180)
    assert page.evaluate('testMascot.getState().position')==classic
    print(f'PASS Smart holds clearance and keeps the target clickable; {"no animation with reduced motion" if reduced else "glides only on a clear path"}; Classic unchanged',flush=True)


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--browser',required=True)
    p.add_argument('--served-root',type=Path,default=Path(__file__).resolve().parents[1])
    a=p.parse_args()
    s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(a.served_root)))
    threading.Thread(target=s.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(executable_path=a.browser)
            for reduced in [False, True]:
                verify(b.new_page(viewport={'width':900,'height':640},reduced_motion='reduce' if reduced else 'no-preference'),
                    f'http://127.0.0.1:{s.server_port}/',reduced=reduced)
            b.close()
    finally:
        s.shutdown();s.server_close()


if __name__=='__main__':main()
