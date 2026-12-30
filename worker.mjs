import {GoogleDrive} from './drive.js';
// F.Recount authorization service. No ledger content or bank credentials are stored here.
// GOOGLE_CLIENT_SECRET and TOKEN_ENCRYPTION_KEY are Cloudflare secrets, never source.
const SCOPE='https://www.googleapis.com/auth/drive.appdata';
const SCOPES=new Set([SCOPE,'https://www.googleapis.com/auth/drive.appfolder']);
// Public Ed25519 verification key published by Telegram in https://core.telegram.org/bots/webapps#validating-data-for-third-party-use ; not a bot token or private key.
const TELEGRAM_PUBLIC_VERIFY_KEY='e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d';
const AUTH_URL='https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL='https://oauth2.googleapis.com/token';
const ABOUT_URL='https://www.googleapis.com/drive/v3/about?fields=user(permissionId,displayName,emailAddress)';
const encoder=new TextEncoder(),decoder=new TextDecoder();
const now=()=>Math.floor(Date.now()/1000),sessionTtl=180*86400,flowTtl=600;
const hex=a=>Uint8Array.from(a.match(/../g)||[],x=>parseInt(x,16));
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),x=>x.charCodeAt(0));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const sha=async s=>b64(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
const scopeOk=s=>{const scopes=String(s||'').split(/\s+/).filter(Boolean);return scopes.length>0&&scopes.every(x=>SCOPES.has(x))};
const safeId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
class HttpError extends Error{constructor(status,code){super(code);this.status=status;this.code=code}}
const check=(ok,status,code)=>{if(!ok)throw new HttpError(status,code)};
const opts={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const json=(obj,status=200,headers={})=>new Response(JSON.stringify(obj),{status,headers:{...opts,'Content-Type':'application/json;charset=utf-8',...headers}});
const redirect=(url,headers={})=>new Response(null,{status:303,headers:{...opts,Location:url,...headers}});
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cookie=(name,value,age)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const readCookie=(r,name)=>{let result='';for(const part of (r.headers.get('Cookie')||'').split(';')){const p=part.trim();if(p.startsWith(name+'=')){if(result)return '';result=p.slice(name.length+1)}}return result};
async function dbFirst(env,sql,...bind){return env.DB.prepare(sql).bind(...bind).first()}
async function dbRun(env,sql,...bind){return env.DB.prepare(sql).bind(...bind).run()}
function html(title,body,headers={}){return new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><body><h1>'+escape(title)+'</h1>'+body+'</body></html>',{headers:{...opts,'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'none'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'",...headers}})}
export async function verifyTelegram(raw,botId,keyHex=TELEGRAM_PUBLIC_VERIFY_KEY,time=now()){
 if(typeof raw!=='string'||raw.length>12000||!/^\d+$/.test(String(botId)))throw new HttpError(401,'telegram_auth');
 const p=new URLSearchParams(raw),entries=[...p];check(entries.length===new Set(entries.map(x=>x[0])).size,401,'telegram_auth');
 const sig=p.get('signature'),date=Number(p.get('auth_date'));
 check(sig&&/^[a-zA-Z0-9_-]{86}={0,2}$/.test(sig)&&Number.isSafeInteger(date)&&date<=time+60&&time-date<=86400,401,'telegram_auth');
 const msg=String(botId)+':WebAppData\n'+entries.filter(([k])=>k!=='hash'&&k!=='signature').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 try{const key=await crypto.subtle.importKey('raw',hex(keyHex),'Ed25519',false,['verify']);check(await crypto.subtle.verify('Ed25519',key,unb64(sig.replace(/=+$/,'')),encoder.encode(msg)),401,'telegram_auth');const u=JSON.parse(p.get('user'));check(Number.isSafeInteger(u?.id)&&u.id>0&&!u.is_bot,401,'telegram_auth');return {owner:'tg:'+u.id,label:u.username?'@'+String(u.username).slice(0,64):String(u.first_name||'Telegram').slice(0,64)}}catch{throw new HttpError(401,'telegram_auth')}
}
async function encryptionKey(env){check(safeId(env.TOKEN_ENCRYPTION_KEY),503,'server_not_configured');return crypto.subtle.importKey('raw',unb64(env.TOKEN_ENCRYPTION_KEY),'AES-GCM',false,['encrypt','decrypt']);}
export async function seal(env,owner,account,obj){const iv=crypto.getRandomValues(new Uint8Array(12)),key=await encryptionKey(env);return 'v1.'+b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(owner+'\n'+account)},key,encoder.encode(JSON.stringify(obj))))}
export async function unseal(env,owner,account,value){try{const [v,iv,cipher]=value.split('.');if(v!=='v1')throw Error();const key=await encryptionKey(env);return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:encoder.encode(owner+'\n'+account)},key,unb64(cipher))))}catch{throw new HttpError(503,'secure_storage_error')}}
async function browserIdentity(req,env){const sid=readCookie(req,'__Host-frsession');if(!safeId(sid))return null;const row=await dbFirst(env,'SELECT owner FROM sessions WHERE sid_hash=? AND expires>?',await sha(sid),now());return row?{owner:row.owner,session:sid}:null}
async function identity(req,env,input){if(input.initData)return {...await verifyTelegram(input.initData,env.TELEGRAM_BOT_ID),mode:'tg'};const found=await browserIdentity(req,env);return found?{...found,mode:'web'}:null}
async function parse(req,origin){check(req.method==='POST',405,'method');check(req.headers.get('Origin')===origin,403,'origin');check(req.headers.get('Content-Type')?.split(';')[0]==='application/json',415,'content_type');const raw=await req.text();check(raw.length<=18000,413,'too_large');try{const o=JSON.parse(raw);check(o&&typeof o==='object'&&!Array.isArray(o),400,'invalid_request');return o}catch{throw new HttpError(400,'invalid_request')}}
async function tokenRequest(env,params){check(env.GOOGLE_CLIENT_SECRET,503,'server_not_configured');const body=new URLSearchParams({...params,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET});const r=await fetch(TOKEN_URL,{method:'POST',body,headers:{'Content-Type':'application/x-www-form-urlencoded'},redirect:'error'});const data=await r.json();if(!r.ok){if(data.error==='invalid_grant')throw new HttpError(401,'google_reconnect');throw new HttpError(502,'google_unavailable')}check(data.access_token&&Number(data.expires_in)>0,502,'google_unavailable');return data}
async function accountFor(token){const response=await fetch(ABOUT_URL,{headers:{Authorization:'Bearer '+token},redirect:'error'});check(response.ok,502,'google_account_error');const a=(await response.json()).user;check(a?.permissionId,502,'google_account_error');return {id:String(a.permissionId),label:String(a.emailAddress||a.displayName||'Google').slice(0,250)}}
async function storeGrant(env,x){return dbRun(env,'INSERT INTO grants(owner,account_id,label,sealed,updated) VALUES(?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET account_id=excluded.account_id,label=excluded.label,sealed=excluded.sealed,updated=excluded.updated',x.owner,x.account_id,x.account_label,x.sealed,now())}
async function grantToken(env,owner,expected){const row=await dbFirst(env,'SELECT * FROM grants WHERE owner=?',owner);if(!row)return {connected:false};if(expected&&row.account_id!==expected)return {connected:false,mismatch:true,account:{id:row.account_id,label:row.label}};
 let v=await unseal(env,owner,row.account_id,row.sealed);
 if(!v.access||v.expires<=now()+90){const t=await tokenRequest(env,{grant_type:'refresh_token',refresh_token:v.refresh});check(!t.scope||scopeOk(t.scope),403,'scope_error');v={refresh:t.refresh_token||v.refresh,access:t.access_token,expires:now()+Number(t.expires_in)};const sealed=await seal(env,owner,row.account_id,v);const changed=await dbRun(env,'UPDATE grants SET sealed=?,updated=? WHERE owner=? AND sealed=?',sealed,now(),owner,row.sealed);if(changed.meta?.changes===0)throw new HttpError(409,'session_changed')}
 return {connected:true,token:v.access,expiresAt:(v.expires-30)*1000,account:{id:row.account_id,label:row.label}}
}
async function start(req,env,input,auth){const mode=input.initData?'tg':'web';check(mode!=='tg'||auth?.mode==='tg',401,'telegram_auth');check(!auth||auth.mode===mode,403,'wrong_mode');check(env.GOOGLE_CLIENT_SECRET&&safeId(env.TOKEN_ENCRYPTION_KEY),503,'server_not_configured');
 const owner=mode==='tg'?auth.owner:'web:'+random(),state=random(),verifier=random(),hashed=await sha(state);
 // Store one pairing per Telegram user, and clean only expired temporary authorization requests.
 await dbRun(env,'DELETE FROM flows WHERE expires<?',now());
 await dbRun(env,"DELETE FROM grants WHERE owner LIKE 'web:%' AND NOT EXISTS (SELECT 1 FROM sessions WHERE sessions.owner=grants.owner AND expires>?)",now());
 await dbRun(env,'DELETE FROM sessions WHERE expires<?',now());
 if(mode==='tg'){await dbRun(env,'DELETE FROM flows WHERE owner=?',owner)}
 await dbRun(env,'INSERT INTO flows(state_hash,owner,mode,label,verifier,status,expires) VALUES(?,?,?,?,?,?,?)',hashed,owner,mode,auth?.label||'Браузер',verifier,'new',now()+flowTtl);
 return {url:env.APP_ORIGIN+'/oauth/start?state='+state}
}
async function authorizePage(req,env,url){
 const state=url.searchParams.get('state');check(safeId(state),400,'flow_expired');const h=await sha(state);
 const row=await dbFirst(env,"SELECT * FROM flows WHERE state_hash=? AND status IN ('new','opened') AND expires>?",h,now());check(row,400,'flow_expired');
 // Bind the flow to this browser before the consent form. In a privacy-focused
 // browser Origin can be null on a form navigation; the cookie and state still bind it.
 const nonce=random();
 const result=await dbRun(env,"UPDATE flows SET cookie_hash=?,status='opened' WHERE state_hash=? AND status IN ('new','opened') AND expires>?",await sha(nonce),h,now());
 check(result.meta?.changes===1,409,'flow_expired');
 return html('Подключение Google к F.Recount','<p>Подключение к '+(row.mode==='tg'?'Telegram '+escape(row.label):'этому браузеру')+'. Продолжите только если это ваш аккаунт.</p><form method="POST" action="/oauth/continue"><input type="hidden" name="state" value="'+escape(state)+'"><button>Войти через Google</button></form>',{'Set-Cookie':cookie('__Host-frflow',nonce,flowTtl),'Referrer-Policy':'same-origin'});
}
async function continueFlow(req,env){
 const origin=req.headers.get('Origin'),site=req.headers.get('Sec-Fetch-Site');
 check(origin===env.APP_ORIGIN||((origin===null||origin==='null')&&site==='same-origin'),403,'origin');
 const form=await req.formData();const state=form.get('state'),nonce=readCookie(req,'__Host-frflow');check(safeId(state)&&safeId(nonce),400,'flow_expired');const h=await sha(state);
 const row=await dbFirst(env,'SELECT * FROM flows WHERE state_hash=? AND status=? AND expires>?',h,'opened',now());check(row&&row.cookie_hash===await sha(nonce),400,'flow_expired');
 const updated=await dbRun(env,'UPDATE flows SET status=? WHERE state_hash=? AND status=? AND cookie_hash=?','started',h,'opened',row.cookie_hash);check(updated.meta?.changes===1,409,'flow_expired');
 const params=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:env.APP_ORIGIN+'/oauth/callback',response_type:'code',scope:SCOPE,access_type:'offline',prompt:'consent select_account',include_granted_scopes:'false',state,code_challenge:await sha(row.verifier),code_challenge_method:'S256'});
 return redirect(AUTH_URL+'?'+params,{'Set-Cookie':cookie('__Host-frflow',nonce,flowTtl)});
}
async function callback(req,env,url){const state=url.searchParams.get('state'),nonce=readCookie(req,'__Host-frflow');check(safeId(state)&&safeId(nonce),400,'flow_expired');
 const h=await sha(state),row=await dbFirst(env,'SELECT * FROM flows WHERE state_hash=? AND status=? AND expires>?',h,'started',now());check(row&&row.cookie_hash===await sha(nonce),400,'flow_expired');
 const claimed=await dbRun(env,'UPDATE flows SET status=? WHERE state_hash=? AND status=?','exchanging',h,'started');check(claimed.meta?.changes===1,409,'flow_expired');
 if(url.searchParams.has('error')){await dbRun(env,'DELETE FROM flows WHERE state_hash=?',h);return redirect('/oauth/result?status=cancelled',{'Set-Cookie':cookie('__Host-frflow','',0)})}
 const code=url.searchParams.get('code');check(code&&code.length<4096,400,'flow_expired');const t=await tokenRequest(env,{grant_type:'authorization_code',code,code_verifier:row.verifier,redirect_uri:env.APP_ORIGIN+'/oauth/callback'});
 check(t.refresh_token&&scopeOk(t.scope),403,'scope_error');const account=await accountFor(t.access_token);const sealed=await seal(env,row.owner,account.id,{refresh:t.refresh_token,access:t.access_token,expires:now()+Number(t.expires_in)});
 if(row.mode==='tg'){const ready=await dbRun(env,'UPDATE flows SET account_id=?,account_label=?,sealed=?,status=?,expires=? WHERE state_hash=? AND status=?',account.id,account.label,sealed,'ready',now()+flowTtl,h,'exchanging');check(ready.meta?.changes===1,409,'flow_expired');return redirect('/oauth/result?status=telegram',{'Set-Cookie':cookie('__Host-frflow','',0)})}
 // Browser session is opaque and HttpOnly. No token or Google account details in redirect URLs.
 const sid=random();await env.DB.batch([
 env.DB.prepare('INSERT INTO grants(owner,account_id,label,sealed,updated) VALUES(?,?,?,?,?)').bind(row.owner,account.id,account.label,sealed,now()),
 env.DB.prepare('INSERT INTO sessions(sid_hash,owner,expires) VALUES(?,?,?)').bind(await sha(sid),row.owner,now()+sessionTtl),
 env.DB.prepare('DELETE FROM flows WHERE state_hash=?').bind(h)
 ]);
 const result=redirect('/oauth/result?status=web');result.headers.append('Set-Cookie',cookie('__Host-frsession',sid,sessionTtl));result.headers.append('Set-Cookie',cookie('__Host-frflow','',0));return result;
}
async function api(req,env,url){const input=await parse(req,env.APP_ORIGIN),auth=await identity(req,env,input);
 if(url.pathname==='/api/connect')return json(await start(req,env,input,auth));
 if(!auth)return json({connected:false});
 if(url.pathname==='/api/session'){let pending=null;if(auth.mode==='tg'){pending=await dbFirst(env,'SELECT account_id,account_label FROM flows WHERE owner=? AND status=? AND expires>? ORDER BY expires DESC LIMIT 1',auth.owner,'ready',now())}
  if(pending)return json({connected:false,pending:{id:pending.account_id,label:pending.account_label}});
  return json(await grantToken(env,auth.owner,input.expectedAccount))
 }
 if(url.pathname==='/api/confirm'&&auth.mode==='tg'){
  const row=await dbFirst(env,'SELECT * FROM flows WHERE owner=? AND status=? AND expires>? ORDER BY expires DESC LIMIT 1',auth.owner,'ready',now());
  check(row&&row.account_id===input.accountId&&(!input.expectedAccount||row.account_id===input.expectedAccount),409,'account_mismatch');
  // Atomic conditional insertion removes stale or replayed confirmation requests.
  const statements=[
  env.DB.prepare('INSERT INTO grants(owner,account_id,label,sealed,updated) SELECT owner,account_id,account_label,sealed,? FROM flows WHERE state_hash=? AND status=? AND expires>? ON CONFLICT(owner) DO UPDATE SET account_id=excluded.account_id,label=excluded.label,sealed=excluded.sealed,updated=excluded.updated').bind(now(),row.state_hash,'ready',now()),
  env.DB.prepare('DELETE FROM flows WHERE state_hash=?').bind(row.state_hash)];
  const result=await env.DB.batch(statements);check(result[0].meta?.changes===1,409,'flow_expired');return json(await grantToken(env,auth.owner,input.expectedAccount))
 }
 if(url.pathname==='/api/disconnect'){
  await env.DB.batch([env.DB.prepare('DELETE FROM grants WHERE owner=?').bind(auth.owner),env.DB.prepare('DELETE FROM flows WHERE owner=?').bind(auth.owner),env.DB.prepare('DELETE FROM sessions WHERE owner=?').bind(auth.owner)]);
  return json({connected:false},200,auth.mode==='web'?{'Set-Cookie':cookie('__Host-frsession','',0)}:{})
 }
 if(url.pathname==='/api/cancel'&&auth.mode==='tg'){await dbRun(env,'DELETE FROM flows WHERE owner=?',auth.owner);return json({ok:true})}
 throw new HttpError(404,'not_found')
}
// A lightweight, one-account-per-minute queue keeps the cron within the free Worker limits.
const dailyJobSchema="CREATE TABLE IF NOT EXISTS daily_backup_jobs(account_id TEXT PRIMARY KEY, day TEXT NOT NULL, attempts INTEGER NOT NULL, status TEXT NOT NULL, claimed INTEGER NOT NULL, owner TEXT NOT NULL)";
export function kyivBackupWindow(ms){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
 return parts.hour==='03'?parts.year+'-'+parts.month+'-'+parts.day:null;
}
export async function runDailyBackup(env,scheduledTime=Date.now()){
 const day=kyivBackupWindow(scheduledTime);
 if(!day)return 'outside_window';
 await dbRun(env,dailyJobSchema);
 const time=now();
 const row=await dbFirst(env,`SELECT g.owner,g.account_id FROM grants g LEFT JOIN daily_backup_jobs b ON b.account_id=g.account_id
  WHERE (g.owner LIKE 'tg:%' OR EXISTS (SELECT 1 FROM sessions s WHERE s.owner=g.owner AND s.expires>?))
  AND (b.day IS NULL OR b.day<? OR (b.day=? AND b.attempts<3 AND (b.status='retry' OR (b.status='running' AND b.claimed<?))))
  ORDER BY CASE WHEN b.day=? THEN b.attempts ELSE 0 END, g.account_id, CASE WHEN b.owner=g.owner THEN 1 ELSE 0 END, g.updated DESC LIMIT 1`,time,day,day,time-900,day);
 if(!row){await dbRun(env,"DELETE FROM daily_backup_jobs WHERE NOT EXISTS (SELECT 1 FROM grants g WHERE g.account_id=daily_backup_jobs.account_id AND (g.owner LIKE 'tg:%' OR EXISTS (SELECT 1 FROM sessions s WHERE s.owner=g.owner AND s.expires>?)))",time);return 'idle'}
 const claim=await dbRun(env,`INSERT INTO daily_backup_jobs(account_id,day,attempts,status,claimed,owner) VALUES(?,?,1,'running',?,?)
  ON CONFLICT(account_id) DO UPDATE SET day=excluded.day,attempts=CASE WHEN daily_backup_jobs.day=excluded.day THEN daily_backup_jobs.attempts+1 ELSE 1 END,status='running',claimed=excluded.claimed,owner=excluded.owner
  WHERE daily_backup_jobs.day<excluded.day OR (daily_backup_jobs.day=excluded.day AND daily_backup_jobs.attempts<3 AND (daily_backup_jobs.status='retry' OR (daily_backup_jobs.status='running' AND daily_backup_jobs.claimed<?)))`,row.account_id,day,time,row.owner,time-900);
 if(!claim.meta?.changes)return 'busy';
 const mark=status=>dbRun(env,'UPDATE daily_backup_jobs SET status=? WHERE account_id=? AND day=? AND claimed=? AND owner=?',status,row.account_id,day,time,row.owner);
 const authorized=async()=>!!await dbFirst(env,"SELECT 1 FROM grants g WHERE g.owner=? AND g.account_id=? AND (g.owner LIKE 'tg:%' OR EXISTS (SELECT 1 FROM sessions s WHERE s.owner=g.owner AND s.expires>?))",row.owner,row.account_id,now());
 let client;
 try{
  const grant=await grantToken(env,row.owner,row.account_id);
  if(!grant.connected||grant.account.id!==row.account_id||!await authorized())throw Error('Disconnected');
  client=new GoogleDrive(grant.token);
  const cutoff=new Date(Math.floor(scheduledTime/3600000)*3600000).toISOString();
  const result=await client.createDailyBackup(day,authorized,cutoff);
  await mark('done');return result;
 }catch{await mark('retry');return 'retry'}finally{client?.close()}
}
export default {async scheduled(controller,env,ctx){ctx.waitUntil(runDailyBackup(env,controller.scheduledTime))},async fetch(req,env){
 const url=new URL(req.url);
 if(url.origin!==env.APP_ORIGIN)return json({error:'wrong_origin'},403);
 try{
  if(url.pathname.startsWith('/api/'))return await api(req,env,url);
  if(url.pathname==='/oauth/start'&&req.method==='GET')return await authorizePage(req,env,url);
  if(url.pathname==='/oauth/continue'&&req.method==='POST')return await continueFlow(req,env);
  if(url.pathname==='/oauth/callback'&&req.method==='GET')return await callback(req,env,url);
  if(url.pathname==='/oauth/result'&&req.method==='GET'){
   const s=url.searchParams.get('status');
   return html(s==='cancelled'?'Вход отменён':'Google подключён',s==='telegram'?'<p>Вернитесь в Telegram и подтвердите выбранный аккаунт.</p><a href="'+escape(env.TELEGRAM_APP_LINK)+'">Открыть F.Recount в Telegram</a>':s==='web'?'<p>Вернитесь в приложение для синхронизации.</p><a href="/">Открыть F.Recount</a>':'<p>Локальные данные сохранены.</p><a href="/">Открыть F.Recount</a>');
  }
  if(url.pathname.startsWith('/oauth/'))return json({error:'not_found'},404);
  return env.ASSETS.fetch(req);
 }catch(e){
  const status=e instanceof HttpError?e.status:503,code=e instanceof HttpError?e.code:'service_unavailable';
  // Do not log request bodies, OAuth codes, state, credentials or stack errors.
  if(url.pathname.startsWith('/oauth/'))return html('Не удалось завершить вход','<p>Вернитесь в F.Recount и попробуйте снова. Код ошибки: '+escape(code)+'</p><a href="/">Вернуться</a>');
  return json({error:code},status);
 }
}};
