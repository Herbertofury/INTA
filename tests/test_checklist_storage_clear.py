"""Cross-document explicit storage deletion must not revive cached checklist state."""
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


class ChecklistStorageClearTests(unittest.TestCase):
    def test_actual_storage_listener_respects_clear_and_removal(self):
        source = (ROOT / "portal/app.js").read_text(encoding="utf-8")
        listener = source[source.index("  window.addEventListener('storage', event => {"):]
        listener = listener[:listener.index("  });") + len("  });")]
        script = r"""
const assert = require('node:assert/strict');
const listener = JSON.parse(require('fs').readFileSync(0, 'utf8'));
function fixture() {
  const localStorage = {}, sessionStorage = {};
  const savedKey='inta:favorite-tools:v1', checksKey='inta:job-checklists:v1';
  const toolMap=new Map([['tool-a',{}],['tool-b',{}]]);
  let favorites=new Set(['tool-a']), checklists={job:{old:true}};
  let pendingCheckpoint={entries:[['old',true]]}, undoAction=()=>true, toastTimer=1;
  let callback, reads=0, migrations=0, renders=0, counts=0, filters=0, clearedTimer=0;
  const toast={hidden:false,children:1,replaceChildren(){this.children=0;}};
  const window={addEventListener(type,fn){assert.equal(type,'storage');callback=fn;}};
  let persisted={};
  const load=(key,fallback)=>{reads++;return Object.hasOwn(persisted,key)?persisted[key]:fallback;};
  const parseRoute=()=>({name:'checklist'});
  const updateCounts=()=>counts++, filterTools=()=>filters++, filterOnline=()=>filters++;
  const migrateChecklistState=()=>migrations++, render=()=>renders++;
  const clearTimeout=timer=>{assert.equal(timer,toastTimer);clearedTimer++;};
  const $=id=>{assert.equal(id,'#toast');return toast;};
  eval(listener);
  return {
    change(key,newValue,session=false,value={}) {
      persisted=value;callback({key,newValue,storageArea:session?sessionStorage:localStorage});
    },
    state:()=>({favorites:[...favorites],checklists,pending:!!pendingCheckpoint,undo:!!undoAction,
      toastHidden:toast.hidden,toastChildren:toast.children,reads,migrations,renders,counts,filters,clearedTimer}),
    mark(key){checklists.job??={};checklists.job[key]=true;return checklists;}
  };
}
const cases=[];
function verify(name,fn){try{fn();cases.push([name,true]);}catch(e){cases.push([name,false,e.message]);}}
verify('clear both caches and revoke stale restore/undo',()=>{
  const f=fixture();f.change(null,null);const s=f.state();
  assert.deepEqual(s.favorites,[]);assert.deepEqual(s.checklists,{});
  assert.equal(s.pending,false);assert.equal(s.undo,false);
  assert.equal(s.toastHidden,true);assert.equal(s.toastChildren,0);
  assert.equal(s.clearedTimer,1);assert.equal(s.renders,1);assert.equal(s.counts,1);
  assert.deepEqual(f.mark('new'),{job:{new:true}});
});
verify('individual checklist removal preserves favorites and revokes stale restore/undo',()=>{
  const f=fixture();f.change('inta:job-checklists:v1',null);const s=f.state();
  assert.deepEqual(s.favorites,['tool-a']);assert.deepEqual(s.checklists,{});
  assert.equal(s.pending,false);assert.equal(s.undo,false);assert.equal(s.renders,1);
});
verify('session storage events cannot clear or reload local caches',()=>{
  for(const key of [null,'inta:job-checklists:v1','inta:favorite-tools:v1']){
    const f=fixture();const before=f.state();f.change(key,null,true);
    assert.deepEqual(f.state(),before);
  }
});
verify('normal other-tab updates retain existing behaviors',()=>{
  const f=fixture();f.change('inta:job-checklists:v1','new',false,{'inta:job-checklists:v1':{job:{fresh:true}}});
  assert.deepEqual(f.state().checklists,{job:{fresh:true}});assert.equal(f.state().undo,true);
  f.change('inta:favorite-tools:v1','new',false,{'inta:favorite-tools:v1':['tool-b','unknown']});
  assert.deepEqual(f.state().favorites,['tool-b']);
});
verify('clear event rereads newer committed state, not the stale cache',()=>{
  const f=fixture();f.change(null,null,false,{'inta:job-checklists:v1':{job:{fresh:true}},'inta:favorite-tools:v1':['tool-b']});
  assert.deepEqual(f.state().checklists,{job:{fresh:true}});
  assert.deepEqual(f.state().favorites,['tool-b']);assert.equal(f.state().undo,false);
});
process.stdout.write(JSON.stringify(cases));
"""
        completed = subprocess.run(
            ["node", "-e", script], input=json.dumps(listener), text=True,
            capture_output=True, check=True,
        )
        cases = json.loads(completed.stdout)
        for name, passed, *error in cases:
            with self.subTest(name=name):
                self.assertTrue(passed, error)


if __name__ == "__main__":
    unittest.main()
