"""Exercise original sprite rendering and screen-space pointing in Chromium."""
import argparse
import functools
import http.server
import pathlib
import threading

from playwright.sync_api import expect, sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser',required=True)
parser.add_argument('--client',type=pathlib.Path,default=pathlib.Path('dist/client'))
args=parser.parse_args()

class Fixture(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Fixture,directory=args.client.resolve())) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    address=f'http://127.0.0.1:{server.server_port}/'
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,executable_path=args.browser)
        page=browser.new_page(viewport={'width':1180,'height':460},reduced_motion='no-preference')
        page.route('**/*',lambda r: r.continue_() if r.request.url.startswith(address) and r.request.method=='GET' else r.abort())
        page.goto(address)
        result=page.evaluate("""
        async () => {
          location.hash='home';
          const {mountMascot}=await import('./mascot.js');
          document.body.innerHTML='<div id="fixture"></div><button id="above">Above</button><button id="below">Below</button>';
          Object.assign(document.querySelector('#above').style,{position:'fixed',left:'0',top:'0',width:'100vw',height:'145px'});
          Object.assign(document.querySelector('#below').style,{position:'fixed',left:'0',bottom:'0',width:'100vw',height:'145px'});
          const api=mountMascot({container:document.querySelector('#fixture'),roaming:true,settings:{character:'Clippy',idleReactions:false}});
          await api.ready;
          api.stop();api.dismiss();
          const bubble=api.element.querySelector('.companion-bubble');
          const leftRight=[];
          for(const [x,expected,clip] of [[1010,'Left','GestureRight'],[20,'Right','GestureLeft']]){
            await api.moveTo(x,170,false);
            const playback=api.speak('This is the real popup.', 'Explain',{expanded:true,pointToBubble:true});
            leftRight.push([bubble.dataset.direction,api.element.dataset.animation,expected,clip]);
            await playback;
          }
          const inspect=async (character,clip)=>{
            const item=mountMascot({container:document.querySelector('#fixture'),roaming:true,settings:{character,idleReactions:false}});
            await item.ready;item.stop();
            const actor=item.element.querySelector('.companion-actor');
            const layers=actor.querySelectorAll('.companion-sprite-layer');
            const frames=new Set(),positions=new Set();
            let blank=0,done=false;
            const sample=new Promise(resolve=>{
              const frame=()=>{
                frames.add(item.element.dataset.frame);
                positions.add(layers[0].style.backgroundPosition);
                if(actor.dataset.frameVisible==='false'||getComputedStyle(layers[0]).display==='none')blank++;
                if(done)resolve();else requestAnimationFrame(frame);
              };
              requestAnimationFrame(frame);
            });
            await item.play(clip);done=true;await sample;
            item.destroy();
            return {character,clip,blank,frames:frames.size,positions:positions.size};
          };
          const visible=[await inspect('Merlin','GestureLeft'),await inspect('Clippy','Greeting')];
          api.destroy();
          return {leftRight,visible};
        }
        """)
        assert result['leftRight']==[['Left','GestureRight','Left','GestureRight'],['Right','GestureLeft','Right','GestureLeft']],result
        for row in result['visible']:
            assert row['blank']==0 and row['frames']>3 and row['positions']>3,row
        print(result)
    server.shutdown()
