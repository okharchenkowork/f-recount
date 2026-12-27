import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker,{verifyTelegram,seal,unseal} from '../worker.mjs';
const origin='https://f-recount.test';
const enc=new TextEncoder();
const random=()=>Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
function setup(){
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../0001_auth.sql',import.meta.url),'utf8'));
 const d={prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})}}}},async batch(stmts){db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}};
 return{db,env:{DB:d,APP_ORIGIN:origin,GOOGLE_CLIENT_ID:'fixture-client',GOOGLE_CLIENT_SECRET:'fixture-secret',TELEGRAM_BOT_ID:'12345',TELEGRAM_APP_LINK:'https://t.me/example_bot?startapp',TOKEN_ENCRYPTION_KEY:random(),ASSETS:{fetch:async()=>new Response('asset')}}}
}
function post(path,data={},cookies='',org=origin){return new Request(origin+path,{method:'POST',headers:{Origin:org,'Content-Type':'application/json',Cookie:cookies},body:JSON.stringify(data)})}
function get(path,cookies=''){return new Request(origin+path,{headers:{Cookie:cookies}})}
function oneCookie(r,name){const h=r.headers.getSetCookie().find(x=>x.startsWith(name+'='));assert.ok(h);return h.split(';')[0]}
test('Telegram signature and timestamp verification detects alteration, wrong bot and replay',async()=>{
 const kp=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
 const pub=Buffer.from(await crypto.subtle.exportKey('raw',kp.publicKey)).toString('hex'),time=1798270000;
 const u=JSON.stringify({id:123,username:'test'}),msg='12345:WebAppData\nauth_date='+time+'\nuser='+u;
 const sig=Buffer.from(await crypto.subtle.sign('Ed25519',kp.privateKey,enc.encode(msg))).toString('base64url');
 const raw=new URLSearchParams({user:u,auth_date:String(time),hash:'ignored',signature:sig}).toString();
 assert.equal((await verifyTelegram(raw,'12345',pub,time)).owner,'tg:123');
 await assert.rejects(verifyTelegram(raw.replace('test','fake'),'12345',pub,time));
 await assert.rejects(verifyTelegram(raw,'12346',pub,time));
 await assert.rejects(verifyTelegram(raw,'12345',pub,time+86401));
 await assert.rejects(verifyTelegram(raw+'&user='+encodeURIComponent(u),'12345',pub,time));
});
test('encryption binds credentials to owner and Google account; tampering fails closed',async()=>{
 const {env}=setup(),v={refresh:'fictional-refresh',access:'fictional-access'};
 const a=await seal(env,'tg:1','google1',v),b=await seal(env,'tg:1','google1',v);
 assert.notEqual(a,b);assert.ok(!a.includes('fictional'));assert.deepEqual(await unseal(env,'tg:1','google1',a),v);
 await assert.rejects(unseal(env,'tg:2','google1',a));await assert.rejects(unseal(env,'tg:1','google2',a));await assert.rejects(unseal(env,'tg:1','google1',a.slice(0,-8)+'invalid1'));
});
test('browser OAuth round trip, refresh, incognito separation, cross-origin and disconnect',async()=>{
 const {db,env}=setup();let refreshes=0;const original=globalThis.fetch;
 globalThis.fetch=async(url,o)=>{
  if(String(url).includes('oauth2.googleapis.com/token')){
   const b=o.body;assert.equal(b.get('client_secret'),'fixture-secret');
   if(b.get('grant_type')==='authorization_code'){assert.ok(b.get('code_verifier'));return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',scope:'https://www.googleapis.com/auth/drive.appdata',expires_in:3600})}
   assert.equal(b.get('refresh_token'),'fixture-refresh');refreshes++;return Response.json({access_token:'fixture-renewed',expires_in:3600});
  }
  assert.ok(String(url).startsWith('https://www.googleapis.com/drive/v3/about'));return Response.json({user:{permissionId:'acct-1',emailAddress:'fixture@example.test'}});
 };
 try{
  const denied=await worker.fetch(post('/api/connect',{},'','https://other.test'),env);assert.equal(denied.status,403);
  const unauthed=await worker.fetch(post('/api/session',{initData:'user=fake'}),env);assert.equal(unauthed.status,401);
  const start=await (await worker.fetch(post('/api/connect'),env)).json();const u=new URL(start.url),state=u.searchParams.get('state');
  let r=await worker.fetch(get(u.pathname+u.search),env);assert.ok((await r.text()).includes('Войти через Google'));const browserFlow=oneCookie(r,'__Host-frflow');
  const foreign=await worker.fetch(new Request(origin+'/oauth/continue',{method:'POST',headers:{Origin:'https://other.test',Cookie:browserFlow,'Sec-Fetch-Site':'cross-site'},body:new URLSearchParams({state})}),env);assert.ok((await foreign.text()).includes('origin'));
  const unbound=await worker.fetch(new Request(origin+'/oauth/continue',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({state})}),env);assert.ok((await unbound.text()).includes('flow_expired'));
  r=await worker.fetch(new Request(origin+'/oauth/continue',{method:'POST',headers:{Origin:'null',Cookie:browserFlow,'Sec-Fetch-Site':'same-origin'},body:new URLSearchParams({state})}),env);assert.equal(r.status,303);
  const g=new URL(r.headers.get('Location'));assert.equal(g.origin,'https://accounts.google.com');assert.equal(g.searchParams.get('access_type'),'offline');assert.equal(g.searchParams.get('code_challenge_method'),'S256');assert.ok(!r.headers.get('Location').includes('fixture-secret'));
  const flow=oneCookie(r,'__Host-frflow');
  r=await worker.fetch(get('/oauth/callback?state='+state+'&code=fictional-code'),env);assert.ok((await r.text()).includes('Не удалось'));
  r=await worker.fetch(get('/oauth/callback?state='+state+'&code=fictional-code',flow),env);assert.equal(r.status,303);assert.ok(!r.headers.get('Location').includes('fictional-code'));
  const sid=oneCookie(r,'__Host-frsession');assert.match(r.headers.getSetCookie()[0],/HttpOnly/);
  const grant=db.prepare('SELECT * FROM grants').get();assert.ok(!grant.sealed.includes('fixture-refresh'));assert.equal(grant.account_id,'acct-1');
  const fresh=await (await worker.fetch(post('/api/session'),env)).json();assert.deepEqual(fresh,{connected:false});
  const authed=await (await worker.fetch(post('/api/session',{},sid),env)).json();assert.equal(authed.token,'fixture-access');assert.equal(authed.account.id,'acct-1');
  assert.equal((await (await worker.fetch(post('/api/session',{expectedAccount:'acct-2'},sid),env)).json()).mismatch,true);
  const v=await unseal(env,grant.owner,grant.account_id,grant.sealed);v.expires=1;db.prepare('UPDATE grants SET sealed=? WHERE owner=?').run(await seal(env,grant.owner,grant.account_id,v),grant.owner);
  const renewed=await (await worker.fetch(post('/api/session',{},sid),env)).json();assert.equal(renewed.token,'fixture-renewed');assert.equal(refreshes,1);
  const replay=await worker.fetch(get('/oauth/callback?state='+state+'&code=fictional-code',flow),env);assert.ok((await replay.text()).includes('Не удалось'));
  const disconnected=await worker.fetch(post('/api/disconnect',{},sid),env);assert.equal(disconnected.status,200);assert.equal(db.prepare('SELECT COUNT(*) AS c FROM grants').get().c,0);
  assert.deepEqual(await (await worker.fetch(post('/api/session',{},sid),env)).json(),{connected:false});
 }finally{globalThis.fetch=original}
});
