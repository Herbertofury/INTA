import * as oauth from './oauth4webapi.mjs';

const providers = {google:'Google', facebook:'Facebook', x:'X', discord:'Discord', microsoft:'Microsoft', apple:'Apple', github:'GitHub', email:'Email'};
const flowCookie = '__Host-inta-login';
const sessionCookie = '__Host-inta-session';
const callbackPath = '/api/auth/callback';
const cookie = (name, value, seconds) => name+'='+value+'; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age='+seconds;

function readCookie(request, name) {
  const matches = (request.headers.get('cookie') || '').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));
  return matches.length === 1 ? matches[0].slice(name.length+1) : '';
}
function readConfig(env, url) {
  if (!env.DB || env.INTA_ACCOUNT_ORIGIN !== url.origin || url.protocol !== 'https:' ||
      !env.INTA_OIDC_CLIENT_ID || !env.INTA_OIDC_CLIENT_SECRET || !env.INTA_OIDC_ISSUER) return null;
  const issuer = new URL(env.INTA_OIDC_ISSUER);
  if (issuer.protocol !== 'https:' || issuer.username || issuer.password || issuer.search || issuer.hash) return null;
  return {issuer, client:{client_id:env.INTA_OIDC_CLIENT_ID,id_token_signed_response_alg:'RS256'}, connections:JSON.parse(env.INTA_OIDC_CONNECTIONS || '{}')};
}
function config(env,url) {
  try {return readConfig(env,url);} catch {return null;}
}
export function providerRegistry(env,url) {
  const settings = config(env,url);
  return Object.entries(providers).map(([id,label])=>({id,label,available:Boolean(settings && connection(settings,id)),startUrl:'/api/auth/start/'+id}));
}
function connection(settings,id) {
  const value=settings.connections?.[id];
  return Object.hasOwn(providers,id) && typeof value==='string' && /^[\w-]{1,100}$/u.test(value) ? value : null;
}
async function flowSignature(secret, serialized) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode('inta-oidc-flow:'+serialized)));
  return Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
}
async function keyHash(token) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function brokerIdentity(request,env) {
  const token=readCookie(request,sessionCookie);
  if (!/^[\w-]{43}$/u.test(token) || !config(env,new URL(request.url))) return null;
  const row=await env.DB.prepare('SELECT owner_id FROM inta_login_sessions WHERE token_hash=? AND expires_at>?').bind(await keyHash(token),Date.now()).first();
  return row ? {id:row.owner_id,name:'INTA visitor',email:'',broker:true} : null;
}
function redirect(path, cookies=[]) {
  const headers=new Headers({Location:path,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
  for (const value of cookies) headers.append('Set-Cookie',value);
  return new Response(null,{status:303,headers});
}
function failed() {
  return redirect('/?accountLogin=retry#account',[cookie(flowCookie,'',0)]);
}
export async function brokerRoute(request,env,identity,protect) {
  const url=new URL(request.url);
  const settings=config(env,url);
  if (!settings) return failed();
  if (url.pathname==='/api/auth/logout' && request.method==='POST') {
    protect(request);
    const token=readCookie(request,sessionCookie);
    await env.DB.prepare('DELETE FROM inta_login_sessions WHERE token_hash=?').bind(await keyHash(token)).run();
    return new Response(null,{status:204,headers:{'Set-Cookie':cookie(sessionCookie,'',0),'Cache-Control':'no-store'}});
  }
  const callback=url.origin+callbackPath;
  const start=/^\/api\/auth\/(start|link)\/([a-z]+)$/u.exec(url.pathname);
  let flow;
  try {
    if (start) {
      const link=start[1]==='link', selected=connection(settings,start[2]);
      if (!selected || (link ? request.method!=='POST'||!identity : request.method!=='GET'||identity)) return failed();
      if (link) protect(request);
      flow={state:oauth.generateRandomState(),verifier:oauth.generateRandomCodeVerifier(),nonce:oauth.generateRandomNonce(),link:identity?.id||null,expires:Date.now()+600000};
    } else {
      if (request.method!=='GET'||url.pathname!==callbackPath) return failed();
      const signed=readCookie(request,flowCookie);
      const serialized=signed.slice(65);
      if (signed[64]!=='.' || signed.slice(0,64)!==await flowSignature(env.INTA_OIDC_CLIENT_SECRET,serialized)) return failed();
      flow=JSON.parse(decodeURIComponent(serialized));
      if (!(flow.expires>Date.now()) || flow.link!==(identity?.id||null) || typeof flow.state!=='string' || url.searchParams.get('state')!==flow.state) return failed();
    }
    const metadata=await oauth.processDiscoveryResponse(settings.issuer,await oauth.discoveryRequest(settings.issuer));
    if (start) {
      const destination=new URL(metadata.authorization_endpoint);
      if (destination.protocol!=='https:') return failed();
      const params={client_id:settings.client.client_id,redirect_uri:callback,response_type:'code',scope:'openid',state:flow.state,nonce:flow.nonce,
        connection:connection(settings,start[2]),code_challenge_method:'S256',code_challenge:await oauth.calculatePKCECodeChallenge(flow.verifier)};
      if (flow.link) params.prompt='login';
      for (const [k,v] of Object.entries(params)) destination.searchParams.set(k,v);
      const serialized=encodeURIComponent(JSON.stringify(flow));
      const stateCookie=cookie(flowCookie,await flowSignature(env.INTA_OIDC_CLIENT_SECRET,serialized)+'.'+serialized,600);
      if (!flow.link) return redirect(destination.href,[stateCookie]);
      return Response.json({url:destination.href},{headers:{'Set-Cookie':stateCookie,'Cache-Control':'no-store'}});
    }
    const params=oauth.validateAuthResponse(metadata,settings.client,url.searchParams,flow.state);
    const response=await oauth.authorizationCodeGrantRequest(metadata,settings.client,oauth.ClientSecretPost(env.INTA_OIDC_CLIENT_SECRET),params,callback,flow.verifier);
    const tokens=await oauth.processAuthorizationCodeResponse(metadata,settings.client,response,{expectedNonce:flow.nonce,requireIdToken:true});
    await oauth.validateApplicationLevelSignature(metadata,response);
    const {iss,sub}=oauth.getValidatedIdTokenClaims(tokens);
    const candidate=flow.link || 'inta:'+crypto.randomUUID();
    const db=env.DB;
    const [,found]=await db.batch([
      db.prepare('INSERT INTO inta_provider_subjects (issuer,subject,owner_id) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(iss,sub,candidate),
      db.prepare('SELECT owner_id FROM inta_provider_subjects WHERE issuer=? AND subject=?').bind(iss,sub)
    ]);
    const owner=found.results[0].owner_id;
    if (flow.link && owner!==flow.link) return failed();
    const cookies=[cookie(flowCookie,'',0)];
    if (!flow.link) {
      const token=oauth.generateRandomState(), seconds=86400;
      await db.batch([db.prepare('DELETE FROM inta_login_sessions WHERE expires_at<=?').bind(Date.now()),
        db.prepare('INSERT INTO inta_login_sessions VALUES (?,?,?)').bind(await keyHash(token),owner,Date.now()+seconds*1000)]);
      cookies.push(cookie(sessionCookie,token,seconds));
    }
    return redirect('/#account',cookies);
  } catch { return failed(); }
}
