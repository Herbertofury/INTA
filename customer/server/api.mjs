import {normalizePartsRequest} from '../parts-request.mjs';
/**
 * INTA customer request API for the Sites Worker dispatch boundary.
 * The dispatch service owns authentication and strips/replaces its identity
 * headers. Never expose this handler behind an untrusted header-pass-through
 * proxy. This module does not implement or impersonate an identity provider.
 */

import {brokerIdentity, brokerRoute, providerRegistry} from './customer-auth.mjs';

const API_VERSION = 1;
const MAX_BODY_BYTES = 16384;
const CSRF_COOKIE = '__Host-inta-csrf';
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const UUID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const SIGN_IN = '/signin-with-chatgpt?return_to=%2F%23account';
const SIGN_OUT = '/signout-with-chatgpt?return_to=%2F%23account';
const SERVICES = Object.freeze(['windows', 'malware', 'wifi', 'printer', 'email', 'data-recovery', 'hardware', 'business', 'web-design', 'feedback', 'other']);
const TIMES = Object.freeze(['morning', 'afternoon', 'evening', 'anytime']);
const REQUEST_FIELDS = new Set(['name', 'email', 'phone', 'service', 'mode', 'customerType', 'preferredDate', 'preferredTime', 'timezone', 'contactMethod', 'message', 'consent', 'partsRequest']);
const RECEIPT_MESSAGE = 'Your request is saved. This is not a confirmed appointment. Call or email INTA if you need a prompt response.';

class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function json(value, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store, max-age=0',
      'Pragma': 'no-cache',
      'Vary': 'Cookie, oai-authenticated-user-id',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      ...extraHeaders,
    },
  });
}

function cookieValue(request, name) {
  const values = (request.headers.get('cookie') || '').split(';')
    .map(part => part.trim()).filter(part => part.startsWith(`${name}=`));
  // Duplicate names are ambiguous; rotate on read and reject on mutation.
  return values.length === 1 ? values[0].slice(name.length + 1) : '';
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function equalToken(left, right) {
  if (!TOKEN_PATTERN.test(left) || !TOKEN_PATTERN.test(right)) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

export function getRequestIdentity(request) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email') || '';
  if (!id || id.length > 256 || /[\u0000-\u001f\u007f]/u.test(id)) return null;
  let name = request.headers.get('oai-authenticated-user-full-name') || '';
  if (request.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try { name = decodeURIComponent(name); } catch { name = ''; }
  }
  name = name.replace(/[\u0000-\u001f\u007f]/gu, '').slice(0, 160).trim();
  return {id, email: email.slice(0, 254), name: name || email.slice(0, 160) || 'INTA visitor'};
}

function requireIdentity(identity) {
  if (!identity) throw new ApiError(401, 'sign_in_required', 'Sign in to save or view your service requests.');
  return identity;
}

function requireMutationProtection(request, mediaType='application/json') {
  const origin = request.headers.get('origin');
  if (origin !== new URL(request.url).origin) throw new ApiError(403, 'origin_rejected', 'Open the INTA site directly and try again.');
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') throw new ApiError(403, 'origin_rejected', 'The request must come from this INTA site.');
  if ((request.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase() !== mediaType) {
    throw new ApiError(415, 'json_required', 'Send the request as JSON.');
  }
  if (!equalToken(cookieValue(request, CSRF_COOKIE), request.headers.get('x-inta-csrf') || '')) {
    throw new ApiError(403, 'csrf_rejected', 'Refresh your account session and try again. Your form has not been submitted.');
  }
}

function requireDatabase(env) {
  if (!env?.DB?.prepare || !env.DB.batch) throw new ApiError(503, 'storage_unavailable', 'Online requests are unavailable. Please call or email INTA.');
  return env.DB;
}

async function readBytes(request, limit) {
  const advertised = Number(request.headers.get('content-length'));
  if (Number.isFinite(advertised) && advertised > limit) throw new ApiError(413, 'body_too_large', 'The request is too large. Shorten your description and try again.');
  if (!request.body) throw new ApiError(400, 'invalid_json', 'A request body is required.');
  const reader = request.body.getReader();
  const parts = [];
  let length = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new ApiError(413, 'body_too_large', 'The request is too large. Shorten your description and try again.');
      }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
  return bytes;
}

async function readJsonBody(request,limit=MAX_BODY_BYTES) {
  const bytes=await readBytes(request,limit);
  try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)); }
  catch { throw new ApiError(400, 'invalid_json', 'The request could not be read. Check the form and try again.'); }
}

function localDate(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(date);
  const part = type => parts.find(item => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function validateRequest(input, now = new Date()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(422, 'validation_failed', 'Check the request form.', {form: 'Expected an object.'});
  const errors = Object.create(null);
  for (const key of Object.keys(input)) if (!REQUEST_FIELDS.has(key)) errors[key] = 'Unsupported field.';
  const text = (key, min, max, multiline = false) => {
    if (typeof input[key] !== 'string') {
      if (min) errors[key] = 'This field is required.';
      else if (input[key] !== undefined && input[key] !== null) errors[key] = 'Use text for this field.';
      return '';
    }
    const value = input[key].replace(/\r\n?/g, '\n').trim();
    if (value.length < min || value.length > max || (multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u : /[\u0000-\u001f\u007f]/u).test(value)) {
      errors[key] = `Use ${min ? `${min} to ` : 'up to '}${max} characters${multiline ? '' : ' on one line'}.`;
    }
    return value;
  };
  const choice = (key, allowed, fallback) => {
    const value = input[key] ?? fallback;
    if (!allowed.includes(value)) errors[key] = 'Choose one of the listed options.';
    return value;
  };
  const payload = {
    name: text('name', 1, 100),
    email: text('email', 3, 254),
    phone: text('phone', 0, 40),
    service: choice('service', SERVICES),
    mode: choice('mode', ['remote', 'onsite']),
    customerType: choice('customerType', ['household', 'business']),
    preferredDate: text('preferredDate', 0, 10),
    preferredTime: choice('preferredTime', TIMES, 'anytime'),
    timezone: choice('timezone', ['America/Denver'], 'America/Denver'),
    contactMethod: choice('contactMethod', ['email', 'phone'], 'email'),
    message: text('message', 10, 4000, true),
    consent: input.consent === true,
  };
  if (input.partsRequest !== undefined) {
    try {
      if (payload.service !== 'hardware') throw Error('A parts list belongs with a hardware request.');
      payload.partsRequest = normalizePartsRequest(input.partsRequest);
    } catch (error) {
      errors.partsRequest = error.message;
    }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(payload.email)) errors.email = 'Enter a valid email address.';
  if (payload.phone && (!/^[+\d() .\-xext]+$/iu.test(payload.phone) || payload.phone.replace(/\D/g, '').length < 7)) errors.phone = 'Enter a phone number with at least seven digits.';
  if (payload.contactMethod === 'phone' && !payload.phone) errors.phone = 'Enter a number so INTA can call you.';
  if (!payload.consent) errors.consent = 'Confirm that INTA may use these details to respond to your request.';
  if (payload.preferredDate) {
    const date = /^\d{4}-\d{2}-\d{2}$/u.test(payload.preferredDate) ? new Date(`${payload.preferredDate}T12:00:00Z`) : new Date(NaN);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== payload.preferredDate) errors.preferredDate = 'Choose a valid date.';
    else if (payload.preferredDate < localDate(now, 'America/Denver')) errors.preferredDate = 'Choose today or a future date.';
    else if (date.getTime() > now.getTime() + 366 * 86400000) errors.preferredDate = 'Choose a date within the next year.';
  }
  if (Object.keys(errors).length) throw new ApiError(422, 'validation_failed', 'Check the highlighted request details.', errors);
  return payload;
}

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

function publicRequest(row) {
  return {
    id: row.id, reference: row.reference, status: row.status,
    createdAt: row.created_at, updatedAt: row.updated_at,
    ...JSON.parse(row.payload_json),
  };
}

async function createRequest(request, env, identity) {
  const database = requireDatabase(env);
  const key = request.headers.get('idempotency-key') || '';
  if (!UUID_PATTERN.test(key)) throw new ApiError(400, 'idempotency_key_required', 'Use one unique request key and keep it when retrying.');
  const now = new Date();
  const payload = validateRequest(await readJsonBody(request), now);
  const serialized = JSON.stringify(payload);
  const hash = await digest(serialized);
  const id = crypto.randomUUID();
  const reference = `INTA-${id.replaceAll('-', '').slice(0, 12).toUpperCase()}`;
  const timestamp = now.toISOString();
  const windowStart = new Date(now.getTime() - 60000).toISOString();
  // INSERT and readback are one transaction. Quotas and owner/key uniqueness
  // therefore hold under concurrent requests, including independent Workers.
  const batch = await database.batch([
    database.prepare(`INSERT INTO inta_service_requests
      (id, owner_id, reference, status, payload_json, request_hash, idempotency_key, created_at, updated_at)
      SELECT ?, ?, ?, 'received', ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM inta_service_requests WHERE owner_id = ? AND status = 'received') < 50
        AND (SELECT COUNT(*) FROM inta_service_requests WHERE owner_id = ? AND created_at >= ?) < 5
      ON CONFLICT(owner_id, idempotency_key) DO NOTHING`).bind(id, identity.id, reference, serialized, hash, key.toLowerCase(), timestamp, timestamp, identity.id, identity.id, windowStart),
    database.prepare('SELECT id, reference, status, payload_json, request_hash, created_at, updated_at FROM inta_service_requests WHERE owner_id = ? AND idempotency_key = ?').bind(identity.id, key.toLowerCase()),
  ]);
  if (batch.length !== 2 || batch.some(result => result?.success === false) || ![0, 1].includes(batch[0]?.meta?.changes)) {
    throw new ApiError(503, 'storage_unavailable', 'Your request could not be verified. Keep your form and retry with the same request key.');
  }
  const row = batch[1]?.results?.[0];
  if (!row) throw new ApiError(429, 'request_limit', 'Please wait a minute before trying again, or delete older requests if you have reached your request limit. You can also call or email INTA.');
  if (row.status === 'deleted') throw new ApiError(410, 'request_deleted', 'This request was deleted. Start a new request if you still need help.');
  if (row.request_hash !== hash) throw new ApiError(409, 'idempotency_conflict', 'This request key was already used for different details. Review the existing request or start a new one.');
  const replayed = batch[0]?.meta?.changes === 0;
  if (!replayed) await recordActivity(database, payload.service === 'feedback' ? 'feedback' : 'request');
  return json({request: publicRequest(row), replayed, message: RECEIPT_MESSAGE, notificationsSent: false}, replayed ? 200 : 201);
}

async function listRequests(env, identity) {
  const database = requireDatabase(env);
  const rows = await database.prepare('SELECT id, reference, status, payload_json, created_at, updated_at FROM inta_service_requests WHERE owner_id = ? AND status = ? ORDER BY created_at DESC, id DESC LIMIT 50').bind(identity.id, 'received').all();
  return json({requests: rows.results.map(publicRequest), notificationsEnabled: false, confirmation: 'request-received'});
}

async function deleteRequest(request, env, identity, id) {
  if (!UUID_PATTERN.test(id)) throw new ApiError(404, 'not_found', 'That request was not found.');
  const database = requireDatabase(env);
  // Clear personal form data; retain an opaque tombstone so a delayed retry
  // cannot recreate the request after the customer deletes it.
  const result = await database.prepare("UPDATE inta_service_requests SET status = 'deleted', payload_json = '{}', request_hash = '', updated_at = ? WHERE owner_id = ? AND id = ? AND status = 'received'").bind(new Date().toISOString(), identity.id, id).run();
  if (result.meta.changes !== 1) throw new ApiError(404, 'not_found', 'That request was not found.');
  return json({deleted: true, id, message: 'Your request and contact details have been removed from My requests.'});
}

async function storageAvailable(env) {
  if (!env?.DB?.prepare || !env.DB.batch) return false;
  try { await env.DB.prepare('SELECT id FROM inta_service_requests LIMIT 0').all(); return true; }
  catch { return false; }
}

const BUCKET_MS = 15 * 60 * 1000;
const ACTIVITY_TOPICS = new Set(['general', 'printer', 'wifi', 'email', 'computer']);
const bucketNow = () => Math.floor(Date.now() / BUCKET_MS);
const insertActivity = 'INSERT INTO inta_public_activity (bucket, kind, topic) VALUES (?, ?, ?) ON CONFLICT DO NOTHING';

async function recordActivity(db, kind) {
  const bucket = bucketNow();
  try {
    await db.batch([
      db.prepare(insertActivity).bind(bucket, kind, 'general'),
      db.prepare('DELETE FROM inta_public_activity WHERE bucket < ?').bind(bucket - 96),
    ]);
  } catch { /* Decorative activity must not invalidate a saved private record. */ }
}

async function readActivity(env) {
  const db = requireDatabase(env), bucket = bucketNow();
  // Release only closed buckets after one further full bucket. Publish no timestamp,
  // counts, IDs, links, actor keys, exact issue wording or contact information.
  const result = await db.prepare('SELECT kind, topic FROM inta_public_activity WHERE bucket BETWEEN ? AND ? ORDER BY bucket DESC, kind, topic LIMIT 64').bind(bucket - 96, bucket - 2).all();
  const unique = new Map();
  for (const {kind, topic} of result.results) unique.set(kind + ':' + topic, {kind, topic});
  return json({items: [...unique.values()].slice(0, 12)}, 200, {
    'Cache-Control': 'public, max-age=60', 'Pragma': '', 'Vary': '',
  });
}

async function reportGuideActivity(request, env, identity) {
  requireIdentity(identity);
  requireMutationProtection(request);
  const input = await readJsonBody(request);
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== 2 || !['fixed', 'helped'].includes(input.kind) || !ACTIVITY_TOPICS.has(input.topic)) {
    throw new ApiError(422, 'invalid_activity', 'Only a general troubleshooting result may be shared.');
  }
  const db = requireDatabase(env), bucket = bucketNow(), quotaBucket = Math.floor(bucket / 2);
  const actorKey = await digest('inta-guide-quota:' + quotaBucket + ':' + identity.id);
  const results=await db.batch([
    db.prepare('DELETE FROM inta_guide_activity_quota WHERE bucket < ?').bind(quotaBucket),
    db.prepare('DELETE FROM inta_public_activity WHERE bucket < ?').bind(bucket - 96),
    db.prepare('INSERT INTO inta_guide_activity_quota (bucket, actor_key) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(quotaBucket, actorKey),
    db.prepare('INSERT INTO inta_public_activity (bucket, kind, topic) SELECT ?, ?, ? WHERE changes() = 1 ON CONFLICT DO NOTHING').bind(bucket, input.kind, input.topic),
  ]);
  if(results[2]?.meta?.changes===0)throw new ApiError(429,'activity_limit','You already shared a result recently.');
  return new Response(null, {status: 204, headers: {'Cache-Control': 'no-store'}});
}

/** Return null for a non-API route so the owning Worker can serve assets. */
export async function handleCustomerApi(request, env = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return null;
  try {
    const user = getRequestIdentity(request) || await brokerIdentity(request,env);
    if (url.pathname.startsWith('/api/auth/')) return await brokerRoute(request,env,user,requireMutationProtection);
    if (url.pathname === '/api/activity') {
      if (request.method === 'GET') return await readActivity(env);
      if (request.method === 'POST') return await reportGuideActivity(request, env,user);
      return json({error:{code:'method_not_allowed',message:'Use GET or POST.'}},405,{'Allow':'GET, POST'});
    }
    if (url.pathname === '/api/config' && request.method === 'GET') {
      const identity = user;
      const ready = await storageAvailable(env);
      return json({
        apiVersion: API_VERSION,
        development: env.INTA_DEVELOPMENT === true || env.INTA_DEVELOPMENT === 'true',
        storage: ready ? 'd1' : 'unavailable',
        account: {
          provider: 'chatgpt', authenticated: Boolean(identity), signInUrl: SIGN_IN, signOutUrl: SIGN_OUT,
          externalProviders: providerRegistry(env,url),
          privateFiles: Boolean(env.SAVES?.put && Number(env.INTA_PRIVATE_BYTES_PER_OWNER)>0),
        },
        booking: {available: ready, requiresSignIn: true, confirmation: 'request-received', notifications: false, services: SERVICES, times: TIMES, timezone: 'America/Denver'},
      });
    }
    if (url.pathname === '/api/session' && request.method === 'GET') {
      const old = cookieValue(request, CSRF_COOKIE);
      const token = TOKEN_PATTERN.test(old) ? old : randomToken();
      const headers = {'Set-Cookie': `${CSRF_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=3600`};
      return json({authenticated: Boolean(user), user, csrfToken: user ? token : null, signInUrl: SIGN_IN, signOutUrl: SIGN_OUT}, 200, headers);
    }
    const chunk = /^\/api\/save-chunks\/([a-f0-9]{64})$/u.exec(url.pathname);
    if (chunk) {
      const owner=requireIdentity(user).id, db=requireDatabase(env);
      if (!env.SAVES?.put || !env.SAVES?.get || !(Number(env.INTA_PRIVATE_BYTES_PER_OWNER)>0)) throw new ApiError(503,'binary_unavailable','Private file storage is unavailable.');
      const objectKey='accounts/'+await digest(owner)+'/chunks/'+chunk[1];
      if (request.method==='GET') {
        const object=await env.SAVES.get(objectKey);
        if (!object) throw new ApiError(404,'not_found','File chunk unavailable.');
        return new Response(object.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
      }
      if (request.method!=='PUT') return json({error:{code:'method_not_allowed'}},405,{Allow:'GET, PUT'});
      requireMutationProtection(request,'application/octet-stream');
      if (request.headers.get('x-inta-owner')!==owner) throw new ApiError(409,'owner_changed','Reopen My space.');
      const bytes=await readBytes(request,1024*1024);
      const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
      if (!bytes.length || actual!==chunk[1]) throw new ApiError(422,'invalid_checksum','File chunk checksum mismatch.');
      const [,check]=await db.batch([
        db.prepare('INSERT INTO inta_private_chunks SELECT ?,?,? WHERE (SELECT COALESCE(SUM(bytes),0) FROM inta_private_chunks WHERE owner_id=?)+?<=? ON CONFLICT DO NOTHING').bind(owner,actual,bytes.length,owner,bytes.length,Number(env.INTA_PRIVATE_BYTES_PER_OWNER)),
        db.prepare('SELECT bytes FROM inta_private_chunks WHERE owner_id=? AND digest=?').bind(owner,actual)
      ]);
      if (!check.results.length) throw new ApiError(413,'quota','Account private file storage is full.');
      if (!await env.SAVES.head(objectKey)) await env.SAVES.put(objectKey,bytes,{sha256:actual});
      return json({digest:actual,bytes:bytes.length});
    }
    const save = /^\/api\/saves\/(preferences|arcade|builds|capsule|environment|discovery|workstation|voices|pet-file|freedos|kolibri)$/u.exec(url.pathname);
    if (save) {
      const owner = requireIdentity(user).id, db = requireDatabase(env), feature = save[1];
      const latest = 'SELECT revision,saved_at,payload FROM inta_save_versions WHERE owner_id=? AND feature=? ORDER BY revision DESC LIMIT 1';
      if (request.method === 'GET') {
        const revision = url.searchParams.get('revision');
        if (revision !== null && !/^[1-9]\d{0,12}$/u.test(revision)) throw new ApiError(400,'invalid_revision','Choose a saved revision.');
        const row = revision === null ? await db.prepare(latest).bind(owner,feature).first()
          : await db.prepare('SELECT revision,saved_at,payload FROM inta_save_versions WHERE owner_id=? AND feature=? AND revision=?').bind(owner,feature,Number(revision)).first();
        if (revision !== null && !row) throw new ApiError(404,'not_found','Version unavailable.');
        return json({owner,schema:1,revision:row?.revision||0,savedAt:row?.saved_at||null,value:row ? JSON.parse(row.payload) : null});
      }
      if (request.method !== 'PUT') return json({error:{code:'method_not_allowed'}},405,{Allow:'GET, PUT'});
      requireMutationProtection(request);
      const body = await readJsonBody(request,1024*1024);
      const operation = request.headers.get('idempotency-key')||'';
      if (body?.owner !== owner) throw new ApiError(409,'owner_changed','The active account changed. Reopen My space.');
      if (body.schema !== 1 || !Number.isSafeInteger(body.base) || body.base < 0 || !UUID_PATTERN.test(operation) ||
          !(body.value === null || (typeof body.value==='object' && !Array.isArray(body.value)))) throw new ApiError(422,'invalid_save','Invalid save format.');
      const payload = JSON.stringify(body.value);
      const result = await db.batch([
        db.prepare('INSERT INTO inta_save_versions (owner_id,feature,revision,operation,saved_at,payload) SELECT ?,?,?,?,?,? WHERE (SELECT COALESCE(MAX(revision),0) FROM inta_save_versions WHERE owner_id=? AND feature=?)=? AND (SELECT COUNT(*) FROM inta_save_versions WHERE owner_id=? AND saved_at>?)<60 ON CONFLICT DO NOTHING')
          .bind(owner,feature,body.base+1,operation,new Date().toISOString(),payload,owner,feature,body.base,owner,new Date(Date.now()-60000).toISOString()),
        db.prepare('SELECT revision,payload,saved_at FROM inta_save_versions WHERE owner_id=? AND feature=? AND operation=?').bind(owner,feature,operation),
        db.prepare('SELECT MAX(revision) AS head FROM inta_save_versions WHERE owner_id=? AND feature=?').bind(owner,feature)
      ]);
      const record=result[1].results[0];
      if (!record && (result[2].results[0].head||0)===body.base) throw new ApiError(429,'save_limit','Please retry in one minute.');
      if (!record || record.revision!==body.base+1 || record.payload!==payload) throw new ApiError(409,'save_conflict','Review the latest version. Both originals are preserved.');
      return json({schema:1,revision:record.revision,savedAt:record.saved_at},result[0].meta.changes ? 201 : 200);
    }
    if (url.pathname === '/api/profile') {
      if (!['GET', 'POST'].includes(request.method)) return json({error:{code:'method_not_allowed',message:'Use GET or POST.'}},405,{'Allow':'GET, POST'});
      const identity=requireIdentity(user), database=requireDatabase(env);
      if(request.method==='GET'){
        const row=await database.prepare('SELECT created_at FROM inta_customer_profiles WHERE owner_id = ?').bind(identity.id).first();
        return json({ready:Boolean(row)});
      }
      requireMutationProtection(request);
      const input=await readJsonBody(request);
      if(!input||Object.keys(input).length)throw new ApiError(400,'invalid_profile','No profile details are needed.');
      const result=await database.prepare('INSERT INTO inta_customer_profiles (owner_id, created_at) VALUES (?, ?) ON CONFLICT(owner_id) DO NOTHING').bind(identity.id,new Date().toISOString()).run();
      if(![0,1].includes(result?.meta?.changes))throw new ApiError(503,'profile_unavailable','Profile setup could not be confirmed.');
      const created=result.meta.changes===1;
      if(created)await recordActivity(database,'account');
      return json({ready:true,created},created?201:200);
    }
    if (url.pathname === '/api/requests') {
      if (!['GET', 'POST'].includes(request.method)) return json({error: {code: 'method_not_allowed', message: 'Use GET or POST.'}}, 405, {'Allow': 'GET, POST'});
      const identity = requireIdentity(user);
      if (request.method === 'GET') return await listRequests(env, identity);
      requireMutationProtection(request);
      return await createRequest(request, env, identity);
    }
    const item = /^\/api\/requests\/([^/]+)$/u.exec(url.pathname);
    if (item) {
      if (request.method !== 'DELETE') return json({error: {code: 'method_not_allowed', message: 'Use DELETE.'}}, 405, {'Allow': 'DELETE'});
      const identity = requireIdentity(user);
      requireMutationProtection(request);
      return await deleteRequest(request, env, identity, item[1]);
    }
    if (url.pathname === '/api/config' || url.pathname === '/api/session') return json({error: {code: 'method_not_allowed', message: 'Use GET.'}}, 405, {'Allow': 'GET'});
    return json({error: {code: 'not_found', message: 'This API route does not exist.'}}, 404);
  } catch (error) {
    if (error instanceof ApiError) return json({error: {code: error.code, message: error.message, ...(error.fields ? {fields: error.fields} : {})}}, error.status, error.status === 429 ? {'Retry-After': '60'} : {});
    // Database or platform details may contain personal data. Do not expose or
    // log arbitrary exception text, SQL bindings, request bodies or headers.
    return json({error: {code: 'service_unavailable', message: 'Your request could not be completed. Keep your form and try again, or call or email INTA.'}}, 503);
  }
}
