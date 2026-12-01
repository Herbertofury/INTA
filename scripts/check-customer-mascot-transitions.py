"""Real browser regression: authored entrance/greeting, named returns and motion safeguards."""
import argparse
from playwright.sync_api import expect, sync_playwright


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url',help='URL of local customer preview')
    parser.add_argument('--browser')
    args=parser.parse_args()
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=args.browser)
        for width,height,character in [(1366,900,'Dot'),(390,844,'Saeko')]:
            page=browser.new_page(viewport={'width':width,'height':height},has_touch=width<500)
            page.goto(args.url)
            page.evaluate("""async character=>{
              const {mountMascot}=await import('./mascot.js');
              document.body.innerHTML='<div id="transition-test"></div>';
              const api=window.intaFixture=mountMascot({container:document.querySelector('#transition-test'),
                roaming:true,settings:{character,idleReactions:false}});
              api.pause();
              await api.ready;
              if(api.getState().animating)throw Error('An entrance ran while paused');
              const changes=window.intaChanges=[];
              new MutationObserver(()=>{if(api.element.dataset.animating==='true'){
                const name=api.element.dataset.animation;
                if(changes.at(-1)!==name)changes.push(name);
              }}).observe(api.element,{attributes:true,attributeFilter:['data-animation','data-animating']});
              api.resume();
              api.setContext('services','Use the support guide.');
              window.intaAction=api.play('Hide');
            }""",character)
            assert page.evaluate('window.intaAction') is True
            changes=page.evaluate('window.intaChanges')
            assert changes[:3]==['Show','Greeting','Hide'],changes
            sprite=page.locator('.companion-actor .companion-sprite-layer').first
            assert 'map-strip-' in sprite.evaluate('(el)=>el.style.backgroundImage')
            page.emulate_media(reduced_motion='reduce')
            assert page.evaluate("window.intaFixture.play('Show')") is False
            expect(page.locator('.inta-companion')).to_have_attribute('data-motion','false')
            page.close()
            print(f'{width}x{height}: {character} Show → Greeting → requested action, split atlas, reduce motion',flush=True)

        page=browser.new_page()
        page.goto(args.url)
        result=page.evaluate("""async () => {
          const {mountMascot}=await import('./mascot.js');
          document.body.innerHTML='<div id="fixture"></div>';
          const run=async(character,action,next,returnName)=>{
            const api=mountMascot({container:document.querySelector('#fixture'),roaming:true,settings:{character,idleReactions:false}});
            await api.ready;api.stop();
            const frames=new Set();
            let queued = null;
            const obs=new MutationObserver(()=>{
              if(api.element.dataset.animating!=='true')return;
              if(api.element.dataset.animation===returnName)frames.add(api.element.dataset.frame);
              // The replacement arrives before the return starts, which used
              // to tear down the active clip and skip its return entirely.
              if(api.element.dataset.animation===action&&api.element.dataset.frame==='1')queued ||= api.play(next);
            });
            obs.observe(api.element,{attributes:true,attributeFilter:['data-frame','data-animation']});
            const played=await api.play(action);
            const nextPlayed=queued===null?false:await queued;
            obs.disconnect();api.destroy();
            return {played,nextPlayed,frames:frames.size};
          };
          return [await run('Earl','Pleased','Hide','PleasedReturn'),await run('Bonzi','GetAttention','Hide','GetAttentionReturn')];
        }""")
        assert result[0]['played'] and result[0]['nextPlayed'] and result[0]['frames']>=5,result
        assert result[1]['played'] and result[1]['nextPlayed'] and result[1]['frames']>=1,result
        print(f'Authored, case-insensitive Earl return and legacy Bonzi return: {result}',flush=True)
        exit_result=page.evaluate("""async () => {
          const {mountMascot}=await import('./mascot.js');
          const api=mountMascot({container:document.querySelector('#fixture'),roaming:true,
            settings:{character:'Robby',idleReactions:false}});
          await api.ready;api.stop();
          const clips=[];
          let requested;
          const observer=new MutationObserver(()=>{
            const data=api.element.dataset;
            if(data.animating!=='true'||data.animation!=='Alert')return;
            const frame=Number(data.frame);
            if(clips.at(-1)!==frame)clips.push(frame);
            if(frame===1)requested ||= api.play('LookLeft');
          });
          observer.observe(api.element,{attributes:true,
            attributeFilter:['data-frame','data-animation','data-transition']});
          const data=await (await fetch('assets/mascots/robby/agent.json')).json();
          await api.play('Alert');
          const played=await requested;
          observer.disconnect();
          const last=data.animations.LookLeft.frames.filter(frame=>frame.images?.length).at(-1);
          const layer=api.element.querySelector('.companion-actor .companion-sprite-layer');
          const actual=layer.style.backgroundPosition;
          api.pause();api.resume();
          const afterPause=layer.style.backgroundPosition;
          const expected=last.images[0].map(n=>String(-n)+'px').join(' ');
          api.destroy();
          return {clips,played,actual,expected,afterPause};
        }""")
        assert exit_result['clips']==[0,1,0,3] and exit_result['played'],exit_result
        assert exit_result['afterPause']==exit_result['actual']==exit_result['expected'],exit_result
        print(f'Robby uses authored Alert exit from live frame, then holds authored type-2 pose: {exit_result}',flush=True)
        browser.close()


if __name__=='__main__':
    main()
