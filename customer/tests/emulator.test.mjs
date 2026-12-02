import test from 'node:test';import assert from 'node:assert/strict';
import {mountEmulator,validateDisk} from '../emulator.js';
test('local guest images are size and extension bounded before reading',()=>{
  assert.equal(validateDisk({name:'boot.img',size:1474560}),'');assert.equal(validateDisk({name:'LIVE.ISO',size:20*1024*1024}),'');
  assert.equal(validateDisk({name:'disc.iso',size:314587136},'disc'),'');
  assert.equal(validateDisk({name:'windows.img',size:2*1024**3},'petz'),'');
  assert.ok(validateDisk({name:'disc.iso',size:2048},'petz'));
  assert.ok(validateDisk({name:'disk.img',size:2048},'disc'));
  for(const file of [null,{name:'empty.img',size:0},{name:'huge.iso',size:5*1024**3},{name:'setup.exe',size:1000},{name:'index.html',size:1024},{name:'truncated.iso',size:3000}])assert.ok(validateDisk(file));
});

const flush=async()=>{for(let i=0;i<18;i++)await Promise.resolve();};
function harness({fetchAsset,compile}={}){
  const original=new Map(),timers=new Map(),instances=[],requests=[];let timerId=0;
  const set=(key,value)=>{original.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});};
  const node=()=>({events:new Map(),hidden:false,disabled:false,textContent:'',value:'',files:[],dataset:{},classList:{add(){},remove(){},toggle(){}},addEventListener(name,callback,{signal}={}){this.events.set(name,callback);signal?.addEventListener('abort',()=>this.events.delete(name),{once:true});},append(){},remove(){this.removed=true;},focus(){},contains(other){return other===this;}});
  const nodes=new Map(['select','.emulator-disk input','.emulator-display','.emulator-status','[data-emulator=start]','[data-emulator=pause]','[data-emulator=release]','[data-emulator=fullscreen]','.emulator-controls','.emulator-controls form','.emulator-controls input','.emulator-disk','[data-emulator=diagnostics]','[data-emulator=check]','[data-emulator=exit-expanded]','[data-emulator=save-checkpoint]','[data-emulator=restore-checkpoint]','[data-emulator=checkpoint-status]','[data-emulator=download-checkpoint]','[data-emulator=import-checkpoint]','[data-emulator=portable-status]'].map(key=>[key,node()]));
  nodes.get('select').value='kolibri';
  const root={...node(),querySelector:key=>nodes.get(key)},document={...node(),hidden:false,createElement:name=>name==='section'?root:node(),head:node(),body:node(),pointerLockElement:null};
  class V86{
    constructor(config){this.config=config;this.listeners=new Map();this.runs=0;this.stops=0;this.destroys=0;this.keyboard=true;this.mouse=true;instances.push(this);}
    add_listener(name,callback){this.listeners.set(name,callback);}
    emit(name,value){this.listeners.get(name)?.(value);}
    keyboard_set_status(value){this.keyboard=value;}
    mouse_set_status(value){this.mouse=value;}
    async run(){this.runs++;}
    async stop(){this.stops++;}
    async destroy(){this.destroys++;await this.destroyWait;}
  }
  const window={...node(),V86,confirm:()=>true,setTimeout:fn=>queueMicrotask(fn)};
  set('document',document);set('window',window);set('setTimeout',callback=>{timers.set(++timerId,callback);return timerId;});set('clearTimeout',id=>timers.delete(id));
  set('fetch',async(url,options)=>{requests.push({url:String(url),...options});return fetchAsset?fetchAsset(url,options):{ok:true,arrayBuffer:async()=>new ArrayBuffer(1024)};});
  set('WebAssembly',{compile:compile|| (async()=>({})),Instance:class{constructor(){this.exports={};}}});
  const mounted=mountEmulator(node());
  return {mounted,nodes,root,document,window,timers,instances,requests,click:key=>nodes.get(key).events.get('click')?.({}),restore(){mounted.destroy();for(const[key,descriptor]of original){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}};
}

test('guest stays dormant until Start, creates one CPU, and releases input on pause and Escape',async()=>{
  const h=harness();
  try{
    assert.equal(h.requests.length,0);assert.equal(h.instances.length,0);
    h.click('[data-emulator=start]');h.click('[data-emulator=start]');await flush();
    assert.equal(h.instances.length,1);assert.equal(h.requests.length,4);assert.equal(h.mounted.getState().loading,true);
    const guest=h.instances[0];assert.ok(guest.config.fda.buffer instanceof ArrayBuffer);assert.equal(guest.config.autostart,false);
    guest.emit('emulator-ready');await flush();assert.equal(guest.runs,1);assert.equal(guest.keyboard,false);assert.equal(guest.mouse,false);assert.equal(h.timers.size,1,'only one bounded diagnostics check is scheduled');
    h.nodes.get('.emulator-display').events.get('pointerdown')();assert.equal(guest.keyboard,true);assert.equal(h.mounted.getState().controlled,true);
    let stopped=false;h.document.events.get('keydown')({key:'Escape',stopPropagation(){stopped=true;}});assert.equal(guest.keyboard,false);assert.equal(stopped,true);
    h.mounted.pause();await flush();assert.equal(guest.stops,1);assert.equal(h.mounted.getState().running,false);
    h.mounted.resume();await flush();assert.equal(guest.runs,1,'returning to a page must not resume the guest without a choice');
    await h.click('[data-emulator=pause]');assert.equal(guest.runs,2);
  }finally{h.restore();}
});

test('failed asset downloads restore retry controls and abort all peer downloads',async()=>{
  let broken=true;const h=harness({fetchAsset:async()=>({ok:!broken,arrayBuffer:async()=>new ArrayBuffer(1024)})});
  try{
    await h.click('[data-emulator=start]');await flush();
    assert.equal(h.instances.length,0);assert.equal(h.mounted.getState().loading,false);assert.equal(h.nodes.get('[data-emulator=start]').disabled,false);assert.equal(h.nodes.get('select').disabled,false);
    assert.ok(h.requests.every(request=>request.signal.aborted));assert.match(h.nodes.get('.emulator-status').textContent,/could not load/);
    broken=false;await h.click('[data-emulator=start]');await flush();assert.equal(h.instances.length,1);
  }finally{h.restore();}
});

test('startup timeout and disposal reject late assets and leave no retry timer',async()=>{
  const pending=[];const h=harness({fetchAsset:()=>new Promise(resolve=>pending.push(resolve))});
  try{
    h.click('[data-emulator=start]');await flush();assert.equal(pending.length,4);
    const timeout=[...h.timers.values()][0];timeout();
    assert.equal(h.mounted.getState().loading,false);assert.equal(h.nodes.get('[data-emulator=start]').disabled,false);assert.equal(h.timers.size,0);
    assert.ok(h.requests.every(request=>request.signal.aborted));
    for(const resolve of pending)resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(1024)});await flush();assert.equal(h.instances.length,0);
  }finally{h.restore();}
});

test('v86 initialization errors recover, and late-ready instances are destroyed without running',async()=>{
  const h=harness();
  try{
    await h.click('[data-emulator=start]');const guest=h.instances[0];guest.emit('download-error');await flush();
    assert.equal(h.mounted.getState().loading,false);assert.equal(h.nodes.get('[data-emulator=start]').disabled,false);assert.equal(guest.destroys,1);
    guest.emit('emulator-ready');await flush();assert.equal(guest.runs,0);assert.equal(guest.destroys,2);
    await h.click('[data-emulator=start]');const next=h.instances[1];h.mounted.destroy();next.emit('emulator-ready');await flush();assert.equal(next.runs,0);assert.equal(h.timers.size,0);
  }finally{h.restore();}
});

test('restart claims the boot before asynchronous teardown and ignores a second click',async()=>{
  const h=harness();
  try{
    await h.click('[data-emulator=start]');const first=h.instances[0];first.emit('emulator-ready');await flush();
    let finish;first.destroyWait=new Promise(resolve=>finish=resolve);
    h.click('[data-emulator=start]');h.click('[data-emulator=start]');await flush();assert.equal(h.instances.length,1);assert.equal(first.destroys,1);
    finish();await flush();assert.equal(h.instances.length,2);first.emit('emulator-ready');await flush();assert.equal(first.runs,1);
    h.instances[1].emit('emulator-ready');await flush();assert.equal(h.instances[1].runs,1);
  }finally{h.restore();}
});

test('an incompatible runtime has a recoverable keyboard message instead of throwing',async()=>{
  const h=harness();
  try{
    await h.click('[data-emulator=start]');const guest=h.instances[0];guest.emit('emulator-ready');await flush();
    guest.keyboard_set_status=undefined;guest.mouse_set_status=undefined;
    assert.doesNotThrow(()=>h.nodes.get('.emulator-display').events.get('pointerdown')());assert.equal(h.mounted.getState().controlled,false);assert.match(h.nodes.get('.emulator-status').textContent,/unavailable/);
  }finally{h.restore();}
});

test('invalid WASM bytes fail before a CPU is created and permit a fresh Start',async()=>{
  const h=harness({compile:async()=>{throw new Error('Invalid WebAssembly');}});
  try{
    await h.click('[data-emulator=start]');assert.equal(h.instances.length,0);assert.equal(h.mounted.getState().loading,false);assert.equal(h.nodes.get('[data-emulator=start]').disabled,false);assert.equal(h.timers.size,0);assert.match(h.nodes.get('.emulator-status').textContent,/Invalid WebAssembly/);
  }finally{h.restore();}
});

test('fullscreen denial has an in-page expansion with an accessible way back',async()=>{
  const h=harness();
  try{
    await h.click('[data-emulator=fullscreen]');assert.equal(h.mounted.getState().expanded,true);assert.equal(h.nodes.get('[data-emulator=exit-expanded]').hidden,false);
    h.document.events.get('keydown')({key:'Escape',stopPropagation(){}});assert.equal(h.mounted.getState().expanded,false);assert.equal(h.nodes.get('[data-emulator=exit-expanded]').hidden,true);
    await h.click('[data-emulator=fullscreen]');await h.click('[data-emulator=exit-expanded]');assert.equal(h.mounted.getState().expanded,false);
  }finally{h.restore();}
});

test('Enter activates a released screen once, then reaches the guest; helper text restores released input',async()=>{
  const h=harness();
  try{
    await h.click('[data-emulator=start]');const guest=h.instances[0];guest.emit('emulator-ready');await flush();
    let prevented=0;const enter={key:'Enter',preventDefault(){prevented++;},stopPropagation(){}};
    h.nodes.get('.emulator-display').events.get('keydown')(enter);assert.equal(prevented,1);assert.equal(guest.keyboard,true);
    h.nodes.get('.emulator-display').events.get('keydown')(enter);assert.equal(prevented,1,'controlled Enter must pass through to v86');
    await h.click('[data-emulator=release]');const sent=[];
    guest.keyboard_send_text=value=>{assert.equal(guest.keyboard,true);sent.push(value);return Promise.resolve();};
    const input=h.nodes.get('.emulator-controls input');input.value='VER';
    await h.nodes.get('.emulator-controls form').events.get('submit')({preventDefault(){}});
    assert.deepEqual(sent,['V','E','R','\n']);assert.equal(input.value,'');assert.equal(guest.keyboard,false);assert.equal(h.mounted.getState().controlled,false);
  }finally{h.restore();}
});

test('session checkpoints pause the CPU, preserve previous state on failure, and clear on restart',async()=>{
  const h=harness();
  try{
    const save='[data-emulator=save-checkpoint]',restore='[data-emulator=restore-checkpoint]';
    await h.click('[data-emulator=start]');const guest=h.instances[0];
    let running=false,seen=null,failSave=false;
    guest.run=async()=>{running=true;};
    guest.stop=async()=>{running=false;};
    guest.is_running=()=>running;
    guest.save_state=async()=>{assert.equal(running,false);if(failSave)throw Error();return new Uint8Array([42]).buffer;};
    guest.restore_state=async bytes=>{assert.equal(running,false);seen=new Uint8Array(bytes)[0];};
    guest.emit('emulator-ready');await flush();
    assert.equal(h.nodes.get(restore).disabled,true);
    await h.click(save);assert.equal(h.nodes.get(restore).disabled,false);assert.equal(running,true);
    failSave=true;await h.click(save);assert.equal(running,false);assert.equal(h.nodes.get(restore).disabled,false);
    h.window.confirm=()=>false;await h.click(restore);assert.equal(seen,null);
    h.window.confirm=()=>true;await h.click(restore);assert.equal(seen,42);assert.equal(running,false);
    await h.click('[data-emulator=start]');
    h.instances[1].save_state=guest.save_state;h.instances[1].restore_state=guest.restore_state;
    h.instances[1].emit('emulator-ready');await flush();
    assert.equal(h.nodes.get(restore).disabled,true);
  }finally{h.restore();}
});
