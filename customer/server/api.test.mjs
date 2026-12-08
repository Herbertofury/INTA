import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleCustomerApi, validateRequest, getRequestIdentity} from './api.mjs';
import {createSqliteD1} from './sqlite-d1.mjs';

const ORIGIN = 'https://inta.example';
const SCHEMA = ['0001_service_requests.sql','0002_customer_profiles.sql','0003_shared_activity.sql','0004_customer_continuity.sql'].map(name=>readFileSync(new URL('./migrations/'+name,import.meta.url),'utf8')).join('\n');
const example = () => ({name: 'Test Customer', email: 'customer@example.com', phone: '', service: 'printer', mode: 'remote', customerType: 'household', preferredDate: '', preferredTime: 'anytime', timezone: 'America/Denver', contactMethod: 'email', message: 'My test printer is not printing.', consent: true});

function fixture(t) {
  const DB = createSqliteD1({schema: SCHEMA});
  t.after(() => DB.close());
  const env = {DB};
  const identity = user => user ? {'oai-authenticated-user-id': user, 'oai-authenticated-user-email': `${user}@example.com`} : {};
  async function call(path, {user = 'alice', method = 'GET', headers = {}, body} = {}) {
    return handleCustomerApi(new Request(`${ORIGIN}${path}`, {method, headers: {...identity(user), ...headers}, ...(body === undefined ? {} : {body})}), env);
  }
  async function session(user = 'alice') {
    const response = await call('/api/session', {user});
    const content = await response.json();
    return {token: content.csrfToken, cookie: response.headers.get('set-cookie').split(';')[0], content, response};
  }
  async function submit({user = 'alice', key = crypto.randomUUID(), payload = example(), headers = {}, session: providedSession} = {}) {
    const state = providedSession ?? await session(user);
    return call('/api/requests', {user, method: 'POST', headers: {'Origin': ORIGIN, 'Content-Type': 'application/json', 'Cookie': state.cookie, 'X-INTA-CSRF': state.token || '', 'Idempotency-Key': key, ...headers}, body: JSON.stringify(payload)});
  }
  return {DB, env, call, session, submit};
}

test('a real SQL transaction persists a receipt with truthful appointment state', async t => {
  const f = fixture(t);
  const response = await f.submit();
  assert.equal(response.status, 201);
  const receipt = await response.json();
  assert.equal(receipt.request.status, 'received');
  assert.equal(receipt.notificationsSent, false);
  assert.match(receipt.message, /not a confirmed appointment/);
  assert.match(receipt.request.reference, /^INTA-[A-F0-9]{12}$/);
  const list = await (await f.call('/api/requests')).json();
  assert.equal(list.requests.length, 1);
  assert.equal(list.requests[0].id, receipt.request.id);
  assert.equal(list.requests[0].email, 'customer@example.com');
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS total FROM inta_service_requests').get().total, 1);
});

test('different accounts cannot enumerate or delete another account request', async t => {
  const f = fixture(t);
  const receipt = await (await f.submit()).json();
  const bob = await f.session('bob');
  const listing = await (await f.call('/api/requests', {user: 'bob'})).json();
  assert.deepEqual(listing.requests, []);
  const denied = await f.call(`/api/requests/${receipt.request.id}`, {user: 'bob', method: 'DELETE', headers: {'Origin': ORIGIN, 'Content-Type': 'application/json', 'Cookie': bob.cookie, 'X-INTA-CSRF': bob.token}});
  assert.equal(denied.status, 404);
  assert.equal((await (await f.call('/api/requests')).json()).requests.length, 1);
});

test('missing platform identity never gains access, including a bearer-only service call', async t => {
  const f = fixture(t);
  for (const method of ['GET', 'POST']) {
    const response = await f.call('/api/requests', {user: null, method, headers: {'OAI-Sites-Authorization': 'Bearer fixture-not-a-user'}});
    assert.equal(response.status, 401);
  }
  const session = await f.session(null);
  assert.equal(session.content.authenticated, false);
  assert.equal(session.content.csrfToken, null);
  assert.equal(session.content.user, null);
});

test('idempotent retry returns the original receipt and rejects changed data', async t => {
  const f = fixture(t);
  const key = crypto.randomUUID();
  const first = await f.submit({key});
  const receipt = await first.json();
  const retry = await f.submit({key});
  assert.equal(retry.status, 200);
  const replay = await retry.json();
  assert.equal(replay.replayed, true);
  assert.equal(replay.request.id, receipt.request.id);
  const conflict = await f.submit({key, payload: {...example(), service: 'wifi'}});
  assert.equal(conflict.status, 409);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS total FROM inta_service_requests').get().total, 1);
  const anotherOwner = await f.submit({user: 'bob', key});
  assert.equal(anotherOwner.status, 201);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS total FROM inta_service_requests').get().total, 2);
});

test('concurrent retries commit once under owner and idempotency uniqueness', async t => {
  const f = fixture(t);
  const key = crypto.randomUUID();
  const state = await f.session();
  const responses = await Promise.all(Array.from({length: 4}, () => f.submit({key, session: state})));
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 200, 200, 201]);
  const ids = new Set(await Promise.all(responses.map(async response => (await response.json()).request.id)));
  assert.equal(ids.size, 1);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS total FROM inta_service_requests').get().total, 1);
});

test('deletion erases submitted data and a delayed retry cannot resurrect it', async t => {
  const f = fixture(t);
  const key = crypto.randomUUID();
  const receipt = await (await f.submit({key})).json();
  const state = await f.session();
  const deletion = await f.call(`/api/requests/${receipt.request.id}`, {method: 'DELETE', headers: {'Origin': ORIGIN, 'Content-Type': 'application/json', 'Cookie': state.cookie, 'X-INTA-CSRF': state.token}});
  assert.equal(deletion.status, 200);
  assert.deepEqual((await (await f.call('/api/requests')).json()).requests, []);
  const row = f.DB.sqlite.prepare('SELECT status, payload_json, request_hash FROM inta_service_requests WHERE id = ?').get(receipt.request.id);
  assert.equal(row.status, 'deleted');
  assert.equal(row.payload_json, '{}');
  assert.equal(row.request_hash, '');
  assert.equal((await f.submit({key})).status, 410);
});

test('origin, same-origin fetch context, CSRF and JSON checks reject forged writes', async t => {
  const f = fixture(t);
  const state = await f.session();
  const mutations = [
    [{'Origin': 'https://other.example'}, 403],
    [{'Origin': ''}, 403],
    [{'Sec-Fetch-Site': 'cross-site'}, 403],
    [{'X-INTA-CSRF': ''}, 403],
    [{'X-INTA-CSRF': 'a'.repeat(64)}, 403],
    [{'Cookie': ''}, 403],
    [{'Content-Type': 'text/plain'}, 415],
    [{'Content-Type': 'application/json-malformed'}, 415],
    [{'Cookie': `${state.cookie}; ${state.cookie}`}, 403],
  ];
  for (const [headers, status] of mutations) assert.equal((await f.submit({session: state, headers})).status, status);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS total FROM inta_service_requests').get().total, 0);
  assert.match(state.response.headers.get('set-cookie'), /__Host-inta-csrf=.*; Path=\/; Secure; HttpOnly; SameSite=Strict/);
});

test('request validation rejects forged owner, absent consent and invalid date or phone', async t => {
  const f = fixture(t);
  for (const data of [
    {owner_id: 'bob'}, {consent: false}, {preferredDate: '2027-02-31'},
    {preferredDate: '1999-01-01'}, {contactMethod: 'phone', phone: ''},
    {timezone: 'Wrong/Zone'}, {preferredTime: 'confirmed-at-9'}, {service: 'unknown'},
    {message: 'a'.repeat(4001)}, {name: 'Test\nPerson'},
  ]) {
    const response = await f.submit({payload: {...example(), ...data}});
    assert.equal(response.status, 422, JSON.stringify(data));
  }
  const accepted = await f.submit({payload: {...example(), contactMethod: 'phone', phone: '+1 (720) 555-0123'}});
  assert.equal(accepted.status, 201);
});

test('Mountain calendar date is used at midnight UTC', () => {
  const now = new Date('2026-12-01T01:00:00Z');
  assert.equal(validateRequest({...example(), preferredDate: '2026-11-30'}, now).preferredDate, '2026-11-30');
  assert.throws(() => validateRequest({...example(), preferredDate: '2026-11-29'}, now), /highlighted/);
});

test('body limit also applies without a Content-Length header', async t => {
  const f = fixture(t);
  const state = await f.session();
  const response = await f.call('/api/requests', {method: 'POST', headers: {'Origin': ORIGIN, 'Content-Type': 'application/json', 'Cookie': state.cookie, 'X-INTA-CSRF': state.token, 'Idempotency-Key': crypto.randomUUID()}, body: JSON.stringify({...example(), message: 'a'.repeat(17000)})});
  assert.equal(response.status, 413);
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS total FROM inta_service_requests').get().total, 0);
});

test('owner submission rate is bounded and replay still works at the limit', async t => {
  const f = fixture(t);
  const key = crypto.randomUUID();
  assert.equal((await f.submit({key})).status, 201);
  for (let index = 0; index < 4; index++) assert.equal((await f.submit()).status, 201);
  const blocked = await f.submit();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '60');
  assert.equal((await f.submit({key})).status, 200);
  assert.equal((await f.submit({user: 'bob'})).status, 201);
});

test('configuration reports actual schema availability and no unconfigured OAuth claims', async t => {
  const f = fixture(t);
  const config = await (await f.call('/api/config')).json();
  assert.equal(config.storage, 'd1');
  assert.equal(config.booking.available, true);
  assert.equal(config.booking.notifications, false);
  assert.equal(config.account.externalProviders.some(provider => provider.available), false);
  assert.equal(config.development, false);
  const missing = await (await handleCustomerApi(new Request(`${ORIGIN}/api/config`), {})).json();
  assert.equal(missing.storage, 'unavailable');
  assert.equal(missing.booking.available, false);
  const brokenDB = createSqliteD1();
  t.after(() => brokenDB.close());
  const unmigrated = await (await handleCustomerApi(new Request(`${ORIGIN}/api/config`), {DB: brokenDB})).json();
  assert.equal(unmigrated.storage, 'unavailable');
});

test('database errors fail closed without leaking SQL, identity or form text', async t => {
  const f = fixture(t);
  f.env.DB = {prepare() {throw new Error('SECRET SQL customer@example.com alice');}, batch() {throw new Error('SECRET');}};
  const response = await f.call('/api/requests');
  assert.equal(response.status, 503);
  const text = await response.text();
  assert.doesNotMatch(text, /SECRET|customer@example|alice|SQL/);
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
});

test('identity decoding follows the platform encoding declaration', () => {
  const request = new Request(ORIGIN, {headers: {'oai-authenticated-user-id': 'user-id', 'oai-authenticated-user-email': 'test@example.com', 'oai-authenticated-user-full-name': 'Test%20Visitor', 'oai-authenticated-user-full-name-encoding': 'percent-encoded-utf-8'}});
  assert.equal(getRequestIdentity(request).name, 'Test Visitor');
});

test('API routing cannot fall through to HTML for unknown routes or wrong methods', async t => {
  const f = fixture(t);
  assert.equal(await f.call('/'), null);
  assert.equal((await f.call('/api/not-real')).status, 404);
  const response = await f.call('/api/requests', {method: 'PUT'});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, POST');
  assert.equal((await f.call('/api/config', {method: 'POST'})).status, 405);
});

test('My space profile creation is explicit, owner-scoped, and only returns created once',async t=>{
  const f=fixture(t);
  assert.equal((await f.call('/api/profile',{user:null})).status,401);
  assert.deepEqual(await (await f.call('/api/profile')).json(),{ready:false});
  const a=await f.session();
  const post=()=>f.call('/api/profile',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',Cookie:a.cookie,'X-INTA-CSRF':a.token},body:'{}'});
  const unauth=await f.call('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal(unauth.status,403);
  const created=await post();assert.equal(created.status,201);assert.deepEqual(await created.json(),{ready:true,created:true});
  const repeated=await post();assert.equal(repeated.status,200);assert.deepEqual(await repeated.json(),{ready:true,created:false});
  assert.deepEqual(await (await f.call('/api/profile',{user:'bob'})).json(),{ready:false});
  assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM inta_customer_profiles').get().n,1);
});

test('a complaint saved privately never claims it was sent to staff',async t=>{
  const f=fixture(t), result=await f.submit({payload:{...example(),service:'feedback',message:'A synthetic complaint about the service.'}});
  assert.equal(result.status,201);
  const receipt=await result.json();
  assert.equal(receipt.request.service,'feedback');
  assert.equal(receipt.notificationsSent,false);
  const other=await (await f.call('/api/requests',{user:'bob'})).json();
  assert.deepEqual(other.requests,[]);
});

test('real account, help request, feedback and chosen guide outcomes cross sessions without exposing private details', async t=>{
  const f=fixture(t),alice=await f.session(),bob=await f.session('bob');
  const post=(path,state,body,user='alice')=>f.call(path,{user,method:'POST',body:JSON.stringify(body),headers:{
    'Origin':ORIGIN,'Content-Type':'application/json','Cookie':state.cookie,'X-INTA-CSRF':state.token||'',
  }});
  assert.equal((await post('/api/profile',alice,{})).status,201);
  assert.equal((await post('/api/profile',alice,{})).status,200);
  const rKey=crypto.randomUUID();
  assert.equal((await f.submit({key:rKey})).status,201);
  assert.equal((await f.submit({key:rKey})).status,200);
  assert.equal((await f.submit({payload:{...example(),service:'feedback'}})).status,201);
  assert.equal((await post('/api/activity',alice,{kind:'fixed',topic:'printer',message:'private detail'})).status,422);
  assert.equal((await post('/api/activity',alice,{kind:'account',topic:'general'})).status,422);
  assert.equal((await post('/api/activity',alice,{kind:'fixed',topic:'printer'},null)).status,401);
  assert.equal((await post('/api/activity',alice,{kind:'fixed',topic:'printer'})).status,204);
  assert.equal((await post('/api/activity',alice,{kind:'helped',topic:'wifi'})).status,429);
  assert.equal((await post('/api/activity',bob,{kind:'helped',topic:'email'},'bob')).status,204);
  assert.deepEqual(await (await f.call('/api/activity',{user:null})).json(),{items:[]});
  f.DB.sqlite.exec('UPDATE inta_public_activity SET bucket=bucket-2');
  for(const user of [null,'alice','bob','unrelated']){
    const output=await f.call('/api/activity',{user}),json=await output.json();
    assert.equal(output.status,200);
    assert.equal(output.headers.has('set-cookie'),false);
    assert.deepEqual(json,{items:[
      {kind:'account',topic:'general'},{kind:'feedback',topic:'general'},{kind:'fixed',topic:'printer'},{kind:'helped',topic:'email'},{kind:'request',topic:'general'},
    ]});
    assert.doesNotMatch(JSON.stringify(json),/alice|bob|example|email@|Test Customer|bucket|owner|reference|private/);
  }
  f.DB.sqlite.exec('UPDATE inta_public_activity SET bucket=bucket-96');
  assert.deepEqual(await (await f.call('/api/activity',{user:null})).json(),{items:[]});
});

test('private save compare-and-swap, replay, recovery and owner checks use the actual SQL schema', async t=>{
  const f=fixture(t), path='/api/saves/preferences', alice=await f.session(), bob=await f.session('bob');
  const put=(user,state,base,value,key=crypto.randomUUID(),owner=user)=>f.call(path,{user,method:'PUT',headers:{
    Origin:ORIGIN,'Content-Type':'application/json',Cookie:state.cookie,'X-INTA-CSRF':state.token,'Idempotency-Key':key
  },body:JSON.stringify({schema:1,owner,base,value})});
  const key=crypto.randomUUID(), first={motion:'calm'};
  assert.equal((await put('alice',alice,0,first,key)).status,201);
  assert.equal((await put('alice',alice,0,first,key)).status,200);
  assert.equal((await put('alice',alice,0,{motion:'off'},key)).status,409);
  const concurrent=await Promise.all([put('alice',alice,1,{motion:'off'}),put('alice',alice,1,{motion:'full'})]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,409]);
  const old=await (await f.call(path+'?revision=1')).json();
  assert.deepEqual(old.value,first);
  assert.equal((await f.call(path+'?revision=1',{user:'bob'})).status,404);
  assert.equal((await put('bob',bob,0,first,crypto.randomUUID(),'alice')).status,409);
  assert.equal((await f.call(path,{user:null})).status,401);
  assert.equal((await put('alice',{...alice,token:''},2,null)).status,403);
  assert.equal((await put('alice',alice,2,null)).status,201);
  assert.equal((await (await f.call(path)).json()).value,null);
  assert.equal((await (await f.call(path,{user:'bob'})).json()).revision,0);
});

test('unconfigured providers stay disabled and callback failures never create identities',async t=>{
  const f=fixture(t);
  const config=await (await f.call('/api/config')).json();
  assert.equal(config.account.externalProviders.length,8);
  assert.ok(config.account.externalProviders.every(p=>p.available===false));
  const response=await f.call('/api/auth/callback?code=unexpected',{user:null});
  assert.equal(response.status,303);
  assert.equal(response.headers.get('location'),'/?accountLogin=retry#account');
  assert.equal(f.DB.sqlite.prepare('SELECT count(*) AS n FROM inta_provider_subjects').get().n,0);
});

test('structured PC review is saved on one private hardware request without quoting or ordering', async t => {
  const f = fixture(t);
  const key = crypto.randomUUID();
  const partsRequest = {version: 1, name: 'SSD replacement', service: 'sourcing', items:[
    {slot:'bootStorage', catalogId:'samsung-990-pro-2tb', label:'Samsung 990 PRO 2 TB (MZ-V9P2T0B/AM)'},
  ]};
  const payload = {...example(), service:'hardware', partsRequest};
  const response = await f.submit({key, payload});
  assert.equal(response.status, 201);
  assert.deepEqual((await response.json()).request.partsRequest, partsRequest);
  const retry = await f.submit({key, payload});
  assert.equal(retry.status, 200);
  const list = await (await f.call('/api/requests')).json();
  assert.equal(list.requests.length,1);
  assert.deepEqual(list.requests[0].partsRequest, partsRequest);
  assert.deepEqual((await (await f.call('/api/requests',{user:'bob'})).json()).requests,[]);
  const invalid = await f.submit({payload:{...payload,service:'printer'}});
  assert.equal(invalid.status,422);
  const repeated = await f.submit({payload:{...payload,partsRequest:{...partsRequest,items:[...partsRequest.items,...partsRequest.items]}}});
  assert.equal(repeated.status,422);
});
