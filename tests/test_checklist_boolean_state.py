"""Test the Hub's persisted completion reader using only synthetic checklist values."""
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


class ChecklistBooleanStateTests(unittest.TestCase):
    def test_only_explicit_true_counts_as_verified(self):
        source = (ROOT / "portal/app.js").read_text(encoding="utf-8")
        checked = next(line.strip() for line in source.splitlines()
                       if line.startswith("  function checked("))
        progress = "function progress(job)" + source.split("  function progress(job)", 1)[1].split("  function progressCard", 1)[0]
        script = r"""
const input = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const checklistKey = (_job, type, index, _title) => type + ':' + index;
const array = value => Array.isArray(value) ? value : [];
const text = value => String(value);
const job = {id:'fixture', steps:input.values.map((_,i)=>({title:'step '+i})), verify:['verify true','verify invalid']};
const checklists = {fixture:Object.fromEntries(input.values.map((value,i)=>['step:'+i,value]))};
checklists.fixture['verify:0']=true;
checklists.fixture['verify:1']='false';
const closeoutRows = job => job.steps.map((step,index)=>({step,index}));
let route='checklist';
const parseRoute = () => ({name:route});
""" + checked + '\n' + progress + r"""
const states = job.steps.map((s,i)=>checked(job,'step',i,s.title));
const focused=progress(job);
route='job';
const full=progress(job);
const missing=[{}, {fixture:null}, {fixture:[]}, {fixture:'malformed'}].map(value=>{
  delete checklists.fixture;
  Object.assign(checklists,value);
  return checked(job,'step',0,'step 0');
});
process.stdout.write(JSON.stringify({states,focused,full,missing}));
"""
        values = [True, False, "false", "true", 1, 0, {}, [], None, "0", 0.5]
        result = subprocess.run(["node", "-e", script], input=json.dumps({"values": values}),
                                text=True, capture_output=True, check=True)
        actual = json.loads(result.stdout)
        self.assertEqual(actual["states"], [True] + [False] * (len(values) - 1))
        self.assertEqual(actual["focused"], {"done": 1, "total": 11, "percentage": 9})
        self.assertEqual(actual["full"], {"done": 2, "total": 13, "percentage": 15})
        self.assertEqual(actual["missing"], [False] * 4)
