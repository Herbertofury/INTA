import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSettings,DEFAULT_SETTINGS,escapeHTML,mountainDate,requestDateWindow,emailRequestURL,guestEmailHandoff,requestText,receiptText} from '../domain.mjs';
test('settings reject injected keys and invalid enums while preserving explicit disabled choices',()=>{assert.deepEqual(normalizeSettings({theme:'javascript:alert(1)',motion:'off',companion:false,voice:true,admin:true}),{...DEFAULT_SETTINGS,motion:'off',companion:false,voice:true});});
test('legacy themes never survive settings normalization',()=>{for(const theme of ['home','light','dark','black','system'])assert.deepEqual(normalizeSettings({theme,games:false,character:'Merlin'}),{...DEFAULT_SETTINGS,games:false,character:'Merlin'});assert.equal('theme' in DEFAULT_SETTINGS,false);});
test('customer content cannot become HTML',()=>{assert.equal(escapeHTML('<img src=x onerror="oops"> & \'\''),'&lt;img src=x onerror=&quot;oops&quot;&gt; &amp; &#39;&#39;');});
test('Mountain date handles UTC midnight and daylight saving boundary',()=>{assert.equal(mountainDate(new Date('2026-12-01T01:00:00Z')),'2026-11-30');assert.equal(mountainDate(new Date('2026-07-01T05:59:00Z')),'2026-06-30');assert.equal(mountainDate(new Date('2026-07-01T06:00:00Z')),'2026-07-01');});
test('request date window follows Colorado midnight and the API noon cutoff',()=>{
  assert.deepEqual(requestDateWindow(new Date('2026-12-02T06:59:00Z')),{min:'2026-12-01',max:'2027-12-02'});
  assert.deepEqual(requestDateWindow(new Date('2026-12-02T07:00:00Z')),{min:'2026-12-02',max:'2027-12-02'});
  assert.equal(requestDateWindow(new Date('2026-12-02T12:00:00Z')).max,'2027-12-03');
});
test('email draft preserves Unicode and special input without adding recipients or headers',()=>{const d={name:'Zoë & Co',email:'test@example.test',phone:'',contactMethod:'email',service:'wifi',mode:'remote',customerType:'household',preferredDate:'',preferredTime:'evening',message:'Wi-Fi & printer? #help\nA second line'};const url=new URL(emailRequestURL(d));assert.equal(url.protocol,'mailto:');assert.equal(url.pathname,'herb@intacomputerservices.com');assert.equal(url.searchParams.get('body'),requestText(d));assert.equal(url.searchParams.has('bcc'),false);assert.match(requestText(d),/not a confirmed appointment/);});
test('saved receipt never claims a booking or delivery',()=>{const text=receiptText({reference:'INTA-TEST',createdAt:'2026-12-01T00:00:00Z',name:'Test',email:'test@example.test',phone:'',contactMethod:'email',service:'other',mode:'onsite',customerType:'household',preferredDate:'',preferredTime:'anytime',message:'A test request'});assert.match(text,/Saved to My space — appointment not yet confirmed/);assert.match(text,/INTA-TEST/);});

test('website projects get an explicit subject and no hourly repair language',()=>{
  const d={name:'Preview Tester',email:'preview@example.invalid',phone:'',contactMethod:'email',service:'web-design',mode:'remote',customerType:'business',preferredDate:'',preferredTime:'anytime',message:'A site for our shop.'};
  const url=new URL(emailRequestURL(d)), body=url.searchParams.get('body');
  assert.equal(url.searchParams.get('subject'),'INTA website project');
  assert.match(body,/Service: Professional web design/);
  assert.doesNotMatch(body,/Remote|hour|For: business/);
  assert.match(body,/not a confirmed appointment/);
});

test('classic is the default only without a recognized saved choice',()=>{
  assert.equal(normalizeSettings().followStyle,'classic');
  assert.equal(normalizeSettings({followStyle:'unknown'}).followStyle,'classic');
  assert.equal(normalizeSettings({followStyle:'smart'}).followStyle,'smart');
  assert.equal(normalizeSettings({background:'prism'}).followStyle,'classic');
  const saved=normalizeSettings({followStyle:'classic',motion:'off',roam:false});
  assert.equal(saved.followStyle,'classic');
  assert.equal(saved.motion,'off');
  assert.equal(saved.roam,false);
});

test('Stay put is a saved follow style independent of helpful hints',()=>{
  for(const hints of [true,false]){
    const settings=normalizeSettings({followStyle:'stay',hints,roam:true});
    assert.equal(settings.followStyle,'stay');
    assert.equal(settings.hints,hints);
    assert.equal(settings.roam,true);
  }
});

test('feedback never repeats older repair timing or claims delivery',()=>{
  const d={reference:'INTA-QA',createdAt:'2026-12-02T12:00:00Z',name:'Practice Tester',email:'test@example.invalid',phone:'',contactMethod:'email',service:'feedback',mode:'onsite',customerType:'business',preferredDate:'2027-01-07',preferredTime:'evening',message:'A synthetic complaint about the site.'};
  const url=new URL(emailRequestURL(d));
  assert.equal(url.searchParams.get('subject'),'INTA feedback or complaint');
  for(const text of [requestText(d),receiptText(d),url.searchParams.get('body')]){
    assert.match(text,/A synthetic complaint/);
    assert.doesNotMatch(text,/preferred|evening|2027-01-07|appointment|on-site/i);
  }
  assert.match(receiptText(d),/not sent to INTA/);
});


test('long guest email keeps all Unicode notes locally and opens a short address and subject only',()=>{
  const d={name:'Zoë',email:'test@example.test',phone:'',contactMethod:'email',service:'wifi',mode:'remote',customerType:'household',preferredDate:'',preferredTime:'evening',message:'Troubleshooting résumé 東京 😊 & note\n'.repeat(55)+' UNIQUE TAIL'};
  const handoff=guestEmailHandoff(d),url=new URL(handoff.href);
  assert.equal(handoff.copyFirst,true);
  assert.equal(url.pathname,handoff.address);
  assert.equal(url.searchParams.get('subject'),handoff.subject);
  assert.equal(url.searchParams.has('body'),false);
  assert.equal(handoff.text,requestText(d));
  assert.match(handoff.text,/UNIQUE TAIL/);
  const short=guestEmailHandoff({...d,message:'Bonjour & hello'});
  assert.equal(short.copyFirst,false);
  assert.equal(new URL(short.href).searchParams.get('body'),short.text);
  assert.match(guestEmailHandoff({...d,message:'😊 lone \ud800'}).text,/😊 lone �/u);
});
