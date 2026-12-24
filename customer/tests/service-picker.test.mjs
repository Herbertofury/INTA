import test from 'node:test';
import assert from 'node:assert/strict';
import {enhanceChoice,markedOptions} from '../dialog-tools.mjs';
import {SERVICES} from '../domain.mjs';

const options=markedOptions(SERVICES.map(s=>({...s,label:s.name,aliases:s.description})));
const printer=options.find(item=>item.id==='printer');

// Exercise the real picker and its change event without bringing a DOM dependency into CI.
function picker(id='request-service',items=options,allowCustom=false){
  const node=()=>Object.assign(new EventTarget(),{
    dataset:{},classList:{toggle(){}},append(){},prepend(){},after(){},replaceChildren(){},focus(){},scrollIntoView(){},
    attributes:{},setAttribute(key,value){this.attributes[key]=value;},removeAttribute(key){delete this.attributes[key];},
  });
  const native=Object.assign(node(),{ownerDocument:{createElement:node,querySelectorAll:()=>[]},id,name:'service',value:'windows'});
  const changes=[];
  native.addEventListener('change',()=>changes.push(native.value));
  const {field}=enhanceChoice(native,items,{label:'What can we help with?',allowCustom});
  const type=text=>{field.value=text;field.dispatchEvent(new Event('input'));};
  const key=(key,extra={})=>field.dispatchEvent(Object.assign(new Event('keydown',{cancelable:true}),{key,...extra}));
  return {native,field,changes,type,key};
}

test('Enter commits the sole exact service label once and Tab preserves the canonical choice',()=>{
  const {native,field,changes,type,key}=picker();
  type('  '+printer.label.toLowerCase()+'  ');
  assert.equal(key('Enter'),false);
  assert.equal(field.attributes['aria-expanded'],'false');
  assert.equal(native.value,'printer');
  key('Tab');
  assert.equal(field.value,printer.label);
  assert.deepEqual(changes,['printer']);
});

test('partial text, description matches, ties and other pickers do not imply a service choice',()=>{
  for(const query of ['Printers','print queues','setup','nothing matches here',printer.label]){
    const items=query===printer.label?[...options,{...printer,id:'another-printer'}]:options;
    const {native,changes,type,key}=picker('request-service',items);
    type(query);key('Enter');key('Escape');
    assert.equal(native.value,'windows');
    assert.deepEqual(changes,[]);
  }
  const other=picker('different-choice');
  other.type(printer.label);other.key('Enter');
  assert.deepEqual(other.changes,[]);
});

test('a composing Enter neither submits nor selects; explicit arrow choice still works',()=>{
  const {native,changes,type,key}=picker();
  type(printer.label);
  assert.equal(key('Enter',{isComposing:true}),false);
  key('ArrowDown');
  assert.equal(key('Enter',{keyCode:229}),false);
  assert.equal(native.value,'windows');
  assert.deepEqual(changes,[]);
  key('Enter');
  assert.deepEqual(changes,['printer']);
});

for(const [kind,extra] of [['modern',{isComposing:true}],['legacy',{keyCode:229}]]){
  const cases=[
    {label:'device list',id:'help-os',allowCustom:false,query:'Linux',arrow:true,expected:'linux'},
    {label:'custom app',id:'help-app',allowCustom:true,query:'新しい アプリ',arrow:false,expected:'新しい アプリ'},
    {label:'highlighted app',id:'help-app',allowCustom:true,query:'Linux',arrow:true,expected:'linux'},
  ];
  for(const {label,id,allowCustom,query,arrow,expected} of cases){
    test(kind+' composing Enter leaves '+label+' open until deliberate confirmation',()=>{
      const {native,field,changes,type,key}=picker(id,[{id:'windows',label:'Windows'},{id:'linux',label:'Linux'}],allowCustom);
      type(query);
      if(arrow)key('ArrowDown');
      const before=native.value,highlight=field.attributes['aria-activedescendant'];
      assert.equal(key('Enter',extra),false);
      assert.equal(native.value,before);
      assert.deepEqual(changes,[]);
      assert.equal(field.attributes['aria-expanded'],'true');
      assert.equal(field.attributes['aria-activedescendant'],highlight);
      assert.equal(key('Enter'),false);
      assert.equal(native.value,expected);
      assert.equal(field.attributes['aria-expanded'],'false');
      assert.deepEqual(changes,[expected]);
    });
  }
}
