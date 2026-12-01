import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSettings,DEFAULT_SETTINGS,escapeHTML,mountainDate,emailRequestURL,requestText,receiptText} from '../domain.mjs';
test('settings reject injected keys and invalid enums while preserving explicit disabled choices',()=>{assert.deepEqual(normalizeSettings({theme:'javascript:alert(1)',motion:'off',companion:false,voice:true,admin:true}),{...DEFAULT_SETTINGS,motion:'off',companion:false,voice:true});});
test('customer content cannot become HTML',()=>{assert.equal(escapeHTML('<img src=x onerror="oops"> & \'\''),'&lt;img src=x onerror=&quot;oops&quot;&gt; &amp; &#39;&#39;');});
test('Mountain date handles UTC midnight and daylight saving boundary',()=>{assert.equal(mountainDate(new Date('2026-12-01T01:00:00Z')),'2026-11-30');assert.equal(mountainDate(new Date('2026-07-01T05:59:00Z')),'2026-06-30');assert.equal(mountainDate(new Date('2026-07-01T06:00:00Z')),'2026-07-01');});
test('email draft preserves Unicode and special input without adding recipients or headers',()=>{const d={name:'Zoë & Co',email:'test@example.test',phone:'',contactMethod:'email',service:'wifi',mode:'remote',customerType:'household',preferredDate:'',preferredTime:'evening',message:'Wi-Fi & printer? #help\nA second line'};const url=new URL(emailRequestURL(d));assert.equal(url.protocol,'mailto:');assert.equal(url.pathname,'herb@intacomputerservices.com');assert.equal(url.searchParams.get('body'),requestText(d));assert.equal(url.searchParams.has('bcc'),false);assert.match(requestText(d),/not a confirmed appointment/);});
test('saved receipt never claims a booking or delivery',()=>{const text=receiptText({reference:'INTA-TEST',createdAt:'2026-12-01T00:00:00Z',name:'Test',email:'test@example.test',phone:'',contactMethod:'email',service:'other',mode:'onsite',customerType:'household',preferredDate:'',preferredTime:'anytime',message:'A test request'});assert.match(text,/Received — appointment not yet confirmed/);assert.match(text,/INTA-TEST/);});

test('appearance is restricted to the two approved palettes and migrates old preferences safely',()=>{
  assert.equal(DEFAULT_SETTINGS.theme,'dark');
  assert.equal(normalizeSettings({theme:'dark'}).theme,'dark');
  assert.equal(normalizeSettings({theme:'home'}).theme,'home');
  assert.equal(normalizeSettings({theme:'light'}).theme,'home');
  assert.equal(normalizeSettings({theme:'system'}).theme,'dark');
  assert.equal(normalizeSettings({theme:'green'}).theme,'dark');
});
