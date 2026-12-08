import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WINDOWS_APPS,isModernWindows,matchingWindowsApps,mountWindowsPractice,windowsPracticeContent} from '../windows-practice.mjs';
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
  const buttons=['inbox','drafts','outbox','sent','junk'].map(key=>({dataset:{winFolder:key},setAttribute(name,value){this[name]=value;}}));
  let rendered=[],renders=0,focused=null;
  const list={
    set innerHTML(html){this.html=html;renders++;rendered=[...html.matchAll(/data-win-message="([^"]+)"/g)].map(match=>({dataset:{winMessage:match[1]},setAttribute(name,value){this[name]=value;},focus(){focused=this;}}));},
    get innerHTML(){return this.html;},querySelectorAll(){return rendered;}
  },reader={innerHTML:''};
  const events={};let detail;
  const root={querySelector(selector){return selector==='.win-mail-items'?list:reader;},querySelectorAll(){return buttons;},addEventListener(name,handler){events[name]=handler;}};
  mountWindowsPractice('email',root,{onHelp:value=>detail=value});
  assert.match(reader.innerHTML,/Welcome to your practice inbox/);
  const choose=dataset=>events.click({target:{closest:()=>({dataset})}});
  const inboxRows=rendered;
  let prevented=false;
  events.keydown({target:rendered[0],key:'ArrowDown',preventDefault(){prevented=true;}});
  assert.ok(prevented);
  assert.equal(focused,inboxRows[1]);
  assert.equal(focused['aria-pressed'],'true');
  assert.match(reader.innerHTML,/A message arrived on another device/);
  choose({winFolder:'inbox'});
  assert.equal(rendered,inboxRows);
  assert.equal(renders,1);
  choose({winFolder:'outbox'});
  assert.match(list.innerHTML,/Message stuck in Outbox/);
  assert.match(reader.innerHTML,/This looks like my problem/);
  assert.equal(buttons[2]['aria-pressed'],'true');
  choose({winHelp:'email'});
  assert.deepEqual(detail,{topic:'email',model:'Microsoft Outlook',message:'A message is stuck in the Outlook Outbox. I would like help checking whether Outlook is offline or unable to send.'});
  choose({winFolder:'drafts'});
  detail=null;choose({winHelp:'email'});assert.equal(detail,null);
  choose({winFolder:'inbox'});
  assert.match(reader.innerHTML,/A message arrived on another device/);
  choose({winFolder:'sent'});
  assert.match(reader.innerHTML,/view-sent-email/);
  detail=null;choose({winHelp:'email'});
  assert.match(detail.message,/Outlook Sent Items/);
  choose({winFolder:'junk'});
  assert.match(reader.innerHTML,/attachments unopened/);
  choose({winHelp:'email'});
  assert.match(detail.message,/Outlook Junk Email instead of the Inbox/);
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
