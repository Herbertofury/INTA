import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

const moduleFrom=async path=>{
  const base=new URL(path,import.meta.url),source=(await readFile(base,'utf8')).replace(/from\s+(['"])(\.[^'"]+)\1/g,(_,quote,relative)=>`from ${quote}${new URL(relative,base).href}${quote}`);
  return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
};
const {sampleCharacterFrame,createArcadeCharacter,arcadeCompanionEvent}=await moduleFrom('../arcade.js');
const {CHARACTERS}=await moduleFrom('../mascot.js');
const fixture={framesize:[24,32],animations:{RestPose:{frames:[{duration:100,images:[[0,0]]}]},MoveLeft:{frames:[{duration:40,images:[[24,0]]},{duration:60,images:[[48,0]]},{duration:20,holdPrevious:true}]}}};

test('all twenty actual shipped characters have in-bounds game frames in their original atlases',async()=>{
  assert.equal(CHARACTERS.length,20);
  for(const character of CHARACTERS){
    const directory=new URL(`../assets/mascots/${character.id}/`,import.meta.url);
    const data=JSON.parse(await readFile(new URL('agent.json',directory),'utf8'));
    const png=await readFile(new URL('map.png',directory)),width=png.readUInt32BE(16),height=png.readUInt32BE(20);
    for(const action of ['idle','left','right','up','down','start','celebrate','think','recover']){
      for(const elapsed of [0,70,650,1200,4000,20000]){
        const frame=sampleCharacterFrame(data,action,elapsed);assert.ok(frame,`${character.id}: ${action}`);
        assert.ok(frame.images.length>0);
        for(const [x,y] of frame.images){assert.ok(x>=0&&y>=0&&x+data.framesize[0]<=width&&y+data.framesize[1]<=height,`${character.id} ${action} ${x},${y}`);}
      }
    }
  }
});

test('sprite playback follows the game clock, holds blank delta frames, and freezes with reduced motion',()=>{
  assert.deepEqual(sampleCharacterFrame(fixture,'left',10).images,[[24,0]]);
  assert.deepEqual(sampleCharacterFrame(fixture,'left',45).images,[[48,0]]);
  assert.deepEqual(sampleCharacterFrame(fixture,'left',105).images,[[48,0]]);
  assert.deepEqual(sampleCharacterFrame(fixture,'left',125).images,[[24,0]]);
  assert.deepEqual(sampleCharacterFrame(fixture,'left',1000,false).images,[[0,0]]);
  assert.equal(sampleCharacterFrame({framesize:[-1,3],animations:{}}),null);
});

function fakeImages(){
  const images=[];
  return {images,create(){const image={onload:null,onerror:null,_src:'',set src(value){this._src=value;if(value)queueMicrotask(()=>this.onload?.());},get src(){return this._src;}};images.push(image);return image;}};
}
const tick=()=>new Promise(resolve=>queueMicrotask(resolve));

test('the loader requests only the selected atlas and JSON, rejects unknown characters, and releases replacements',async()=>{
  const requested=[],events=[],images=fakeImages();
  const player=createArcadeCharacter({assetBase:new URL('https://inta.example/characters/'),fetcher:async url=>{requested.push(url.href);return{ok:true,json:async()=>fixture};},imageFactory:()=>images.create(),onChange:event=>events.push(event)});
  player.setCatalog(CHARACTERS);
  assert.equal(await player.select('../private'),false);assert.equal(requested.length,0);
  assert.equal(await player.select('rover'),true);assert.equal(player.id,'rover');
  assert.deepEqual(requested,['https://inta.example/characters/rover/agent.json']);
  assert.equal(images.images[0].src,'https://inta.example/characters/rover/map.png');
  const drawn=[];assert.equal(player.draw({drawImage:(...args)=>drawn.push(args)},50,50,32,45,'left'),true);
  assert.equal(drawn.length,1);assert.equal(drawn[0][1],48);
  await player.select('merlin');assert.equal(images.images[0].src,'');assert.equal(player.id,'merlin');
  assert.equal(requested.length,2);assert.equal(images.images.length,2);
  player.destroy();assert.equal(images.images[1].src,'');assert.equal(player.draw({},0,0,20),false);
  assert.equal(await player.select('clippy'),false);assert.equal(events.length,2);
});

test('a slow old selection and a disposed request cannot overwrite the latest selected character',async()=>{
  const pending=[],events=[],images=fakeImages();
  const player=createArcadeCharacter({assetBase:new URL('https://inta.example/characters/'),fetcher:(url,{signal})=>new Promise(resolve=>pending.push({url,signal,resolve})),imageFactory:()=>images.create(),onChange:event=>events.push(event)});
  player.setCatalog(CHARACTERS);
  const old=player.select('clippy'),latest=player.select('bonzi');
  assert.equal(pending[0].signal.aborted,true);
  pending[1].resolve({ok:true,json:async()=>fixture});await latest;
  pending[0].resolve({ok:true,json:async()=>fixture});await old;
  assert.equal(player.id,'bonzi');assert.deepEqual(events,[{id:'bonzi',status:'ready'}]);assert.equal(images.images.length,1);
  const disposed=player.select('rover');player.destroy();pending[2].resolve({ok:true,json:async()=>fixture});await disposed;await tick();
  assert.equal(player.id,null);assert.equal(events.length,1);
});

test('unavailable character assets leave the game renderer free to use its fallback and can be retried',async()=>{
  let fail=true;const events=[],images=fakeImages();
  const player=createArcadeCharacter({assetBase:new URL('https://inta.example/characters/'),fetcher:async()=>({ok:!fail,json:async()=>fixture}),imageFactory:()=>images.create(),onChange:event=>events.push(event)});
  player.setCatalog(CHARACTERS);assert.equal(await player.select('clippy'),false);assert.equal(player.draw({},0,0,20),false);
  fail=false;assert.equal(await player.select('clippy'),true);assert.deepEqual(events.map(event=>event.status),['unavailable','ready']);player.destroy();
});

test('all three games expose contextual companion reactions with the chosen character',()=>{
  for(const [game,types] of Object.entries({pinball:['start','circuit','ball-lost','defeat'],survivors:['start','level','victory','defeat'],cards:['start','turn','victory','defeat','draw']})){
    for(const type of types){const event=arcadeCompanionEvent(game,type,'merlin',{score:42});assert.equal(event.character,'merlin');assert.equal(event.game,game);assert.equal(event.type,type);assert.ok(event.text.length>20);assert.ok(event.animation);assert.equal(event.score,42);}
  }
  assert.equal(arcadeCompanionEvent('cards','every-frame','clippy'),null);
});

test('character presentation leaves shared real-time game rules and role names unchanged',()=>{
  const require=createRequire(import.meta.url),engine=require('../../portal/cyber-survivors.js');
  const first=engine.newRun(42,'analyst','endpoint',120),second=engine.newRun(42,'analyst','endpoint',120);
  for(let i=0;i<120;i++){engine.step(first,1/60,1,0);sampleCharacterFrame(fixture,'right',i*1000/60);engine.step(second,1/60,1,0);}
  assert.deepEqual(first,second);assert.equal(engine.roles.analyst.name,'SOC Analyst');
});

test('the shared Survivors renderer uses its game frame and leaves no frames after blur, pause or destroy',()=>{
  const require=createRequire(import.meta.url),engine=require('../../portal/cyber-survivors.js');
  const originals=new Map(),pending=new Map(),rootEvents=new Map();let serial=0,draws=0;
  const set=(key,value)=>{originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});};
  const node=()=>({events:new Map(),innerHTML:'',textContent:'',hidden:false,disabled:false,value:'',dataset:{},addEventListener(type,callback){this.events.set(type,callback);},removeEventListener(type){this.events.delete(type);},focus(){}});
  const ctx=new Proxy({},{get(target,key){return target[key]??(()=>{});},set(target,key,value){target[key]=value;return true;}});
  const canvas={...node(),getContext:()=>ctx},elements=new Map([['canvas',canvas],...['.cs-overlay','.cs-hud','[data-pause]','[data-role]','[data-stage]','[data-duration]','.cs-build','.cs-archive'].map(key=>[key,node()])]);
  const host={...node(),isConnected:true,querySelector:key=>elements.get(key)};
  elements.get('[data-role]').value='analyst';elements.get('[data-stage]').value='endpoint';elements.get('[data-duration]').value='120';
  set('requestAnimationFrame',callback=>{pending.set(++serial,callback);return serial;});set('cancelAnimationFrame',id=>pending.delete(id));
  set('addEventListener',(type,callback)=>rootEvents.set(type,callback));set('removeEventListener',type=>rootEvents.delete(type));
  set('document',{...node(),hidden:false});set('localStorage',{getItem:()=>null,setItem(){}});
  let mounted;
  try{
    const reactions=[];mounted=engine.mount(host,{characterName:'Rover',drawCharacter:()=>{draws++;return true;},onCompanionEvent:event=>reactions.push(event)});
    assert.equal(pending.size,0,'mount must remain dormant');
    const start={hasAttribute:key=>key==='data-start',dataset:{}};
    host.events.get('click')({target:{closest:()=>start}});
    assert.equal(pending.size,1);assert.equal(reactions[0].type,'start');assert.equal(reactions[0].character,'Rover');assert.ok(draws>0);
    const [id,frame]=pending.entries().next().value;pending.delete(id);frame(100);assert.equal(pending.size,1);
    rootEvents.get('blur')();assert.equal(pending.size,0);
    mounted.setCharacter({name:'Merlin',draw:()=>true});assert.equal(pending.size,0);
    mounted.pause();assert.equal(pending.size,0);mounted.destroy();assert.equal(pending.size,0);
  }finally{
    mounted?.destroy();for(const [key,descriptor]of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
  }
});
