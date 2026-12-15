import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,createHelpState,helpDraftRequest,recordHelpOutcome,safeHelpURL,updateHelpState} from '../help-data.mjs';
const lookup='Windows 11 ERR_NAME_NOT_RESOLVED';
const network='Windows 11 Wi-Fi drops every few minutes';

test('literal DNS errors reach the name scope comparison before generic network settings',()=>{
  for (const issue of [lookup,"Windows 10 DNS server isn't responding",'DNS_PROBE_FINISHED_NXDOMAIN','DNS lookup failed']){
    const g=buildHelpGuide(issue);
    assert.equal(g.category,'wifi');
    assert.equal(g.steps[0].id,'dns-scope');
    assert.match(g.steps[0].instructions.join(' '),/do not change the whole network for one site/);
    assert.match(g.steps[0].instructions.join(' '),/cellular data/);
  }
});
test('the optional Windows lookup is read-only and preserves managed settings',()=>{
  const g=buildHelpGuide(lookup);
  assert.equal(g.steps[1].id,'dns-readonly');
  assert.match(g.steps[1].instructions.join(' '),/nslookup example\.com/);
  assert.match(g.steps[1].instructions.join(' '),/server name and address at the top are not the answer/);
  assert.match(g.steps[1].instructions.join(' '),/ask IT before changing DNS, secure DNS or VPN/);
  const source=g.sources.find(x=>x.url.endsWith('/nslookup'));
  assert.ok(source);
  assert.equal(safeHelpURL(source.url),source.url);
  assert.equal(safeHelpURL(source.url+'?other=path'),null);
  assert.equal(safeHelpURL('https://learn.microsoft.com/unreviewed'),null);
  for(const issue of ['Mac DNS lookup failed','DNS_PROBE_FINISHED_NXDOMAIN']){
    assert.equal(buildHelpGuide(issue).steps[1].id,'dns-report');
  }
});
test('ordinary Wi-Fi and alarm pop-ups keep their own first steps',()=>{
  assert.equal(buildHelpGuide(network).steps[0].id,'wifi-scope');
  assert.equal(buildHelpGuide('Windows 11 shows DNS_PROBE_FINISHED_NO_INTERNET after Wi-Fi dropped').steps[0].id,'wifi-scope');
  assert.equal(buildHelpGuide('fake virus pop-up says DNS lookup failed').steps[0].id,'close-warning');
});
test('switching between generic network and name lookup clears reported steps but rephrasing does not',()=>{
  for(const [from,to] of [[lookup,network],[network,lookup]]){
    const before=recordHelpOutcome(recordHelpOutcome(createHelpState(from),'done'),'solved');
    assert.deepEqual(updateHelpState(before,{issue:to}).outcomes,{});
    assert.equal(updateHelpState(before,{issue:to}).index,0);
    assert.deepEqual(helpDraftRequest(before,to).attemptedSteps,[]);
    assert.equal(helpDraftRequest(before,to).resolved,false);
    assert.equal(helpDraftRequest(before,from+' this morning').resolved,true);
  }
});
