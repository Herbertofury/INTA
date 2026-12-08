import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeBuild,changeBuildPreset,describeBuild,buildSummary,makeWorkstationContext,calculate,createScreensaverRenderer,BUILD_PLATFORMS,SCREEN_SAVERS} from '../workstation.js';

test('untrusted saved builds normalize into one known component platform',()=>{
  for(const source of [null,[],42,'gaming',{preset:'__proto__',cpu:500,ram:-1},{preset:'gaming',cpu:999,ram:1.2,case:'script',monitor:'crt'}]){
    const build=normalizeBuild(source),platform=BUILD_PLATFORMS[build.preset];
    assert.ok(Object.hasOwn(BUILD_PLATFORMS,build.preset));
    for(const [field,options]of Object.entries({cpu:'cpus',ram:'rams',board:'boards',gpu:'gpus',storage:'storage',power:'power',cooling:'cooling'}))assert.ok(platform[options][build[field]],`${field} is a valid platform choice`);
    assert.ok(['crt','wide'].includes(build.monitor));assert.ok(['beige','glass'].includes(build.case));
  }
});

test('switching the platform resets incompatible component choices and keeps styles intentional',()=>{
  const old=normalizeBuild({preset:'gaming',cpu:1,ram:1,storage:2,power:2,case:'glass'});
  const classic=changeBuildPreset(old,'classic'),modern=changeBuildPreset(classic,'everyday');
  assert.equal(classic.preset,'classic');assert.equal(classic.ram,1);assert.equal(classic.storage,0);assert.equal(classic.case,'beige');assert.equal(classic.monitor,'crt');
  assert.equal(modern.preset,'everyday');assert.equal(modern.monitor,'wide');assert.match(describeBuild(modern).ram,/DDR5/);
  assert.deepEqual(changeBuildPreset(old,'unknown'),old);assert.equal(old.preset,'gaming');
});

test('build handoff keeps selected parts and useful compatibility boundary',()=>{
  const build=normalizeBuild({preset:'gaming',cpu:1,ram:1,storage:2});
  const text=buildSummary(build);assert.match(text,/12-core AM5 processor/);assert.match(text,/64 GB DDR5/);assert.match(text,/4 TB NVMe SSD/);assert.match(text,/Exact models, compatibility, firmware, power and fit still need review/);
  const ctx=makeWorkstationContext({part:'ram',model:' My PC ',message:'Please help.',build});
  assert.equal(ctx.category,'slow');assert.equal(ctx.topic,'slow');assert.equal(ctx.part,'ram');assert.equal(ctx.model,'My PC');assert.equal(ctx.build.ram,'64 GB DDR5');
  assert.equal(makeWorkstationContext({topic:'__proto__'}).category,'other');
  assert.equal(makeWorkstationContext({part:'storage'}).category,'data');
  assert.equal(makeWorkstationContext({model:'x'.repeat(1000),message:'x'.repeat(5000)}).model.length,120);
  assert.equal(makeWorkstationContext({message:'x'.repeat(5000)}).message.length,3000);
});

test('calculator handles precedence, parentheses, unary signs, percentages and decimals',()=>{
  for(const [expression,answer]of [['2+3*4',14],['(2+3)*4',20],['-2*3+4',-2],['12 ÷ (2+1)',4],['.5 + .25',.75],['200 × 10%',20],['10--2',12],['2/-2',-1],['0.1+0.2',.3],['-(1+2)',-3]])assert.equal(calculate(expression),answer,expression);
});

test('calculator rejects code, malformed input, zero division and excessive expressions',()=>{
  for(const expression of ['','alert(1)','globalThis.x=1','2**4','1/0','0/0','(2+3','1.2.3','1 2','1e309','[]','constructor','()','9'.repeat(161),'('.repeat(25)+'1'+')'.repeat(25)])assert.throws(()=>calculate(expression),undefined,expression);
});

function canvasStub(){
  let calls=0;const context={save(){},restore(){},translate(){},scale(){},beginPath(){calls++;},closePath(){},moveTo(){},lineTo(){},fillRect(){calls++;},stroke(){calls++;},fill(){calls++;},arc(x,y,r){assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&r>0);},fillText(){calls++;},measureText(text){return {width:text.length*10};}};
  return {width:320,height:220,getContext:name=>name==='2d'?context:null,calls:()=>calls};
}
test('all shared screensaver painters are finite-call renderers and stop irreversibly',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'Path2D');
  Object.defineProperty(globalThis,'Path2D',{configurable:true,value:class {}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'Path2D',previous);else delete globalThis.Path2D;});
  for(const {id}of SCREEN_SAVERS){const canvas=canvasStub(),painter=createScreensaverRenderer(canvas,id);for(let i=0;i<300;i++)painter.draw();assert.equal(painter.getState().frames,300);assert.ok(canvas.calls()>1);painter.destroy();const count=canvas.calls();painter.draw();assert.equal(canvas.calls(),count);assert.equal(painter.getState().stopped,true);}
  assert.throws(()=>createScreensaverRenderer({getContext:()=>null}));
});
