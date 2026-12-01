"""Exercise a settled ACS exit-branch pose and its next real browser animation."""
import argparse
from playwright.sync_api import sync_playwright


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url',help='URL of local customer preview')
    parser.add_argument('--browser')
    args=parser.parse_args()
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=args.browser)
        page=browser.new_page(viewport={'width':1180,'height':680})
        page.goto(args.url)
        result=page.evaluate("""async () => {
          const {mountMascot}=await import('./mascot.js');
          document.body.innerHTML='<div id="fixture"></div>';
          const api=mountMascot({container:document.querySelector('#fixture'),roaming:true,
            settings:{character:'Robby',idleReactions:false,hints:false}});
          await api.ready;api.stop();
          const el=api.element, layer=el.querySelector('.companion-actor .companion-sprite-layer');
          const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
          let observed=[];
          const observer=new MutationObserver(()=>{
            if(el.dataset.animating!=='true')return;
            const entry=[el.dataset.animation,el.dataset.transition,Number(el.dataset.frame)];
            if(JSON.stringify(observed.at(-1))!==JSON.stringify(entry))observed.push(entry);
          });
          observer.observe(el,{attributes:true,attributeFilter:['data-animation','data-transition','data-animating','data-frame']});
          await api.play('Alert');
          const first={still:layer.style.backgroundPosition,settled:!api.getState().animating};
          observed=[];
          api.setContext('services');
          first.invalid=await api.play('not an existing animation');
          first.success=await api.play('LookLeft'); first.events=[...observed];
          await api.play('Alert'); observed=[];
          api.setSettings({motion:false});
          await api.play('LookLeft');
          api.setSettings({motion:true});
          await api.play('LookLeft');
          const reduced=[...observed];
          await api.play('Alert'); observed=[];
          api.setSettings({character:'Dot'});
          for(let i=0;i<100&&!api.getState().loaded;i++)await new Promise(resolve=>setTimeout(resolve,20));
          await api.play('Hide');
          const selection=[...observed];
          api.destroy();
          const disposable=mountMascot({container:document.querySelector('#fixture'),roaming:true,
            settings:{character:'Robby',idleReactions:false}});
          await disposable.ready;disposable.stop();await disposable.play('Alert');
          const pending=disposable.play('LookLeft');
          const runningAtRemoval=disposable.element.dataset.transition==='exit';
          disposable.destroy();
          const cancelled=!(await pending);
          await wait();
          return {first,reduced,selection,runningAtRemoval,cancelled,
            afterDestroy:document.querySelectorAll('.inta-companion').length};
        }""")
        assert result['first']['settled'] and result['first']['still']=='-1024px 0px',result
        assert not result['first']['invalid'] and result['first']['success'] and result['first']['events'][:4]==[
            ['Alert','exit',1],['Alert','exit',0],['Alert','exit',3],['LookLeft','play',0],
        ],result
        for name in ['reduced','selection']:
            assert not any(clip=='Alert' for clip,_,_ in result[name]),result
        assert result['runningAtRemoval'] and result['cancelled'] and result['afterDestroy']==0,result
        browser.close()
        print('PASS: settled Robby pose → authored 1,0,3 exit → LookLeft; motion, character replacement and destruction clear old source.')


if __name__=='__main__':
    main()
