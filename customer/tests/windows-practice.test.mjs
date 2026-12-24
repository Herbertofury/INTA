import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WINDOWS_APPS,installWindowsShell,isModernWindows,matchingWindowsApps,mountWindowsPractice,windowsPracticeContent} from '../windows-practice.mjs';
test('Windows practice has search aliases without changing unrelated appearances',()=>{
  assert.equal(isModernWindows('windows'),true);
  assert.equal(isModernWindows('windows-11'),true);
  for(const legacy of ['windows-10','windows-xp','macos','linux'])assert.equal(isModernWindows(legacy),false);
  assert.deepEqual(matchingWindowsApps('Outb0x'),[]);
  assert.deepEqual(matchingWindowsApps(' outlook  sync '),['email']);
  assert.deepEqual(matchingWindowsApps('local files'),[]);
  assert.deepEqual(matchingWindowsApps('wifi'),['network']);
  assert.ok(matchingWindowsApps('').length>=13);
});
test('the workstation bundles genuine pinned Microsoft Fluent icons and their MIT license',()=>{
  const read=name=>readFileSync(new URL('../assets/workstation/fluent/'+name,import.meta.url),'utf-8');
  assert.match(read('LICENSE.txt'),/MIT License.*Microsoft Corporation/s);
  for(const file of new Set([...Object.values(WINDOWS_APPS).map(x=>x.icon),'apps','search','person','send'])){
    assert.match(read(file+'.svg'),/<svg[^>]+viewBox="0 0 24 24"/);
    assert.match(read('sources.txt'),new RegExp('^'+file+'\\.svg https://raw\\.githubusercontent\\.com/microsoft/fluentui-system-icons/a3de63245b4fa49c30e20d9838593a105affe774/','m'));
  }
});
test('Outlook practice opens sample folders and hands an Outbox symptom to the INTA guide',()=>{
  const buttons=['inbox','drafts','outbox'].map(key=>({dataset:{winFolder:key},setAttribute(name,value){this[name]=value;}}));
  const list={innerHTML:'',querySelectorAll(){return[];}},reader={innerHTML:''};
  let click,detail;
  const root={querySelector(selector){return selector==='.win-mail-items'?list:reader;},querySelectorAll(){return buttons;},addEventListener(name,handler){assert.equal(name,'click');click=handler;}};
  mountWindowsPractice('email',root,{onHelp:value=>detail=value});
  assert.match(reader.innerHTML,/Welcome to your practice inbox/);
  const choose=dataset=>click({target:{closest:()=>({dataset})}});
  choose({winFolder:'outbox'});
  assert.match(list.innerHTML,/Message stuck in Outbox/);
  assert.match(reader.innerHTML,/This looks like my problem/);
  assert.equal(buttons[2]['aria-pressed'],'true');
  choose({winHelp:'email'});
  assert.deepEqual(detail,{topic:'email',model:'Microsoft Outlook',message:'A message is stuck in the Outlook Outbox. I would like help checking whether Outlook is offline or unable to send.'});
  choose({winFolder:'drafts'});
  detail=null;choose({winHelp:'email'});assert.equal(detail,null);
  const html=windowsPracticeContent('email');
  assert.match(html,/no account connected/);
  assert.match(html,/what-version-of-outlook-do-i-have/);
  assert.doesNotMatch(html,/<form|contenteditable|mailto:|type="password"/);
});
test('Explorer and Quick Settings describe simulation boundaries and offer relevant help',()=>{
  assert.match(windowsPracticeContent('explorer'),/Practice files · your device stays untouched.*data-win-help="data-recovery"/s);
  assert.match(windowsPracticeContent('network'),/not your network.*data-win-help="wifi"/s);
  assert.equal(windowsPracticeContent('calculator'),null);
});
test('Windows practice search leaves IME confirmation alone',()=>{
  const keys={}, launches=[];
  const query={value:'notes',addEventListener:(name,handler)=>keys[name]=handler};
  const results=Object.keys(WINDOWS_APPS).map(id=>({dataset:{wsApp:id},click(){launches.push(id);}}));
  const insert={insertAdjacentHTML(){}};
  const menu={...insert,querySelector:s=>s==='[data-win-query]'?query:{},querySelectorAll:()=>results};
  const taskbar={querySelector:()=>insert};
  const root={querySelector:s=>s==='.ws-start-menu'?menu:s==='.ws-taskbar'?taskbar:insert};
  installWindowsShell(root);
  keys.input();
  const press=(key,options={})=>{
    let prevented=false;
    keys.keydown({key,...options,preventDefault(){prevented=true;}});
    return prevented;
  };
  assert.equal(press('Enter',{isComposing:true,keyCode:13}),false);
  assert.equal(press('Enter',{isComposing:false,keyCode:229}),false);
  assert.deepEqual(launches,[]);
  assert.equal(press('Enter',{isComposing:false,keyCode:13}),true);
  assert.deepEqual(launches,['notes']);
  query.value='no example match';
  keys.input();
  assert.equal(press('Enter'),true);
  assert.equal(press('Escape'),false);
  assert.deepEqual(launches,['notes']);
});
