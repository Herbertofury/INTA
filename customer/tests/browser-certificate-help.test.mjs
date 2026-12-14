import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCES,buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,updateHelpState} from '../help-data.mjs';

test('browser certificate warnings stop credential entry and avoid certificate exceptions',()=>{
  const g=buildHelpGuide('Chrome says Your connection is not private');
  assert.deepEqual(g.steps.map(s=>s.id),['certificate-stop','certificate-scope','certificate-verify']);
  assert.match(g.firstActions[0],/Do not continue.*passwords/);
  assert.match(g.steps[0].instructions.join(' '),/Do not accept a certificate exception/);
  assert.match(g.steps[1].instructions.join(' '),/only one site.*several familiar sites warn/);
  assert.deepEqual(g.sources,[SOURCES.chromeCertificate]);
  const d=buildHelpGuide('Firefox SEC_ERROR_EXPIRED_CERTIFICATE');
  assert.match(d.steps[1].title,/Check the date/);
  assert.match(d.steps[1].instructions.join(' '),/correct clock does not prove/);
  assert.deepEqual(d.sources,[SOURCES.firefoxCertificate]);
});

test('fake warnings and non-certificate errors keep their own routes; a revised warning resets progress',()=>{
  for(const issue of ['Scam pop-up says your connection is not private','Virus alert in Chrome','Chrome website will not load']){
    assert.notEqual(buildHelpGuide(issue).steps[0].id,'certificate-stop');
  }
  const old=recordHelpOutcome(createHelpState('Chrome says Your connection is not private'),'solved');
  const issue='Chrome NET::ERR_CERT_DATE_INVALID';
  assert.deepEqual(updateHelpState(old,{issue}).outcomes,{});
  assert.equal(helpDraftRequest(old,issue).resolved,false);
});
