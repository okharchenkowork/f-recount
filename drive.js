import {uid,validate,initialState,normalizeTemporaryCategory} from './finance.js';

// Public OAuth Client ID only. Never place a client secret or access token here.
export const GOOGLE_CLIENT_ID = '271882402980-ed3949bj1kg8pn625a879slb595fqd4h.apps.googleusercontent.com';
export const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME='F.Recount.snapshot.json';
const BANK_FILE='F.Recount.monobank.json';
const DAILY_FILE='F.Recount.daily-backup.json';
const backupDayOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const checksumOk=c=>typeof c==='string'&&/^[0-9a-f]{32}$/i.test(c);
const API='https://www.googleapis.com/drive/v3';
const UPLOAD='https://www.googleapis.com/upload/drive/v3/files';
const hasDriveScope=scope=>String(scope||'').split(/\s+/).some(x=>x===DRIVE_SCOPE||x==='https://www.googleapis.com/auth/drive.appfolder');
const MAX_BYTES=4_000_000;
const revPattern=/^[a-zA-Z0-9_-]{8,80}$/;
const revisionOk=r=>typeof r==='string'&&revPattern.test(r);

// A fresh browser should pull an existing cloud copy; a legacy local ledger
// must never be silently replaced simply because its old sync flag is clean.
export function hasLocalEdits(state){
 const defaults=initialState(state.created||Object.keys(state.months).sort()[0]+'-01',!Array.isArray(state.settings.incomeRecipients));
 const keys=['settings','storages','buffer','savings'];
 if(keys.some(k=>JSON.stringify(state[k])!==JSON.stringify(defaults[k])))return true;
 const empty=Object.values(defaults.months)[0];
 // Earlier versions represented unconfigured starter plans as numeric zero.
 // Recognize those exact pristine snapshots too, including the derived flags.
 const old=structuredClone(empty);
 for(const c of old.cats)if(c.target===null)c.target=0;
 const normalized=structuredClone(old);normalized.cats.forEach(normalizeTemporaryCategory);
 const pristine=[empty,old,normalized].map(m=>JSON.stringify(m));
 return Object.values(state.months).some(m=>!pristine.includes(JSON.stringify(m)));
}

export function isSameAccount(expected,actual){return !expected||expected===actual;}

export function authorizeGoogle(clientId=GOOGLE_CLIENT_ID, google=globalThis.google){
 if(!clientId) return Promise.reject(new Error('Вход Google пока не настроен разработчиком.'));
 if(!google?.accounts?.oauth2) return Promise.reject(new Error('Google ещё загружается. Попробуйте снова.'));
 return new Promise((resolve,reject)=>{
  let settled=false;
  const done=(v,err=false)=>{if(settled)return;settled=true;err?reject(v):resolve(v)};
  try{
   const client=google.accounts.oauth2.initTokenClient({
    client_id:clientId,scope:DRIVE_SCOPE,include_granted_scopes:false,
    callback:r=>{if(r.error||!r.access_token||!hasDriveScope(r.scope))return done(new Error('Разрешение Google Drive не получено'+(r.error&&/^[a-z_]+$/.test(r.error)?': '+r.error:!r.access_token?' (нет ответа сессии)':' (не возвращено разрешение appdata)')+'.'),true);
     done({token:r.access_token,expiresAt:Date.now()+Number(r.expires_in||3600)*1000-30000})},
    error_callback:r=>done(new Error('Вход Google не завершён'+(r?.type&&/^[a-z_]+$/.test(r.type)?': '+r.type:'')+'. Данные остались на устройстве.'),true)
   });
   client.requestAccessToken({prompt:'select_account'});
  }catch{done(new Error('Не удалось открыть авторизацию Google.'),true)}
 });
}

export function makeSnapshot(state,parents=[],revision=uid(),created=new Date().toISOString()){
 if(!revisionOk(revision)||!Array.isArray(parents)||parents.some(p=>!revisionOk(p)||p===revision)||new Set(parents).size!==parents.length||parents.length>20)throw Error('Некорректная версия базы');
 // Explicit top-level schema; account access credentials are never stored in a snapshot.
 const valid=validate(state);const data=structuredClone(Object.fromEntries(['schema','settings','storages','buffer','savings','months','rates','lastRefresh','created'].filter(k=>k in valid).map(k=>[k,valid[k]])));
 const snapshot={format:1,revision,parents:[...parents],created,state:data};
 if(new TextEncoder().encode(JSON.stringify(snapshot)).length>MAX_BYTES)throw Error('База слишком велика для этой тестовой версии.');
 return snapshot;
}
export function parseSnapshot(raw,expected) {
 if(!raw||raw.format!==1||!revisionOk(raw.revision)||raw.revision!==expected||!Array.isArray(raw.parents)||raw.parents.some(x=>!revisionOk(x))||raw.parents.includes(raw.revision))throw Error('Неподдерживаемая или повреждённая облачная копия.');
 return {...raw,state:validate(raw.state)};
}
export function snapshotHeads(files) {
 const byRev=new Map();
 for(const f of files){
  const p=f.appProperties||{};
  if(!revisionOk(p.rev)||p.v!=='1')throw Error('Неизвестная версия файла в Google Drive. Запись остановлена.');
  const parents=Object.keys(p).filter(k=>/^p\d+$/.test(k)).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1))).map(k=>p[k]);
  if(parents.some(x=>!revisionOk(x)||x===p.rev))throw Error('Повреждена история Google Drive.');
  const r={id:f.id,revision:p.rev,parents,created:f.modifiedTime||'',checksum:f.md5Checksum||null};
  const old=byRev.get(r.revision);
  if(old&&JSON.stringify(old.parents)!==JSON.stringify(r.parents))throw Error('Конфликт идентификаторов Google Drive.');
  if(!old)byRev.set(r.revision,r);
 }
 const previous=new Set([...byRev.values()].flatMap(r=>r.parents));
 const heads=[...byRev.values()].filter(r=>!previous.has(r.revision)).sort((a,b)=>b.created.localeCompare(a.created)||a.revision.localeCompare(b.revision));
 if(byRev.size&&!heads.length)throw Error('Повреждена история Google Drive.');
 return {heads,byRev};
}
export function decideSync({heads,byRev},base,dirty,pending=null){
 if(pending&&byRev.has(pending.revision))return 'recover';
 if(heads.length>1)return 'conflict';
 if(!heads.length)return base?'missing':'push';
 const head=heads[0];
 if(head.revision===base)return dirty?'push':'same';
 if(base&& !byRev.has(base))return 'conflict';
 return dirty?'conflict':'pull';
}

export class GoogleDrive {
 constructor(token,fetcher=globalThis.fetch.bind(globalThis)){this.token=token;this.fetcher=fetcher;}
 close(){this.token=''}
 async request(url,opts={}){
  if(!this.token)throw Error('Подключите Google заново.');
  const res=await this.fetcher(url,{...opts,headers:{Authorization:'Bearer '+this.token,...opts.headers},cache:'no-store',credentials:'omit'});
  if(!res.ok){
   if(res.status===401){this.close();const e=new Error('Сессия Google истекла. Подключитесь снова.');e.code='GOOGLE_EXPIRED';throw e}
   throw Error('Google Drive: HTTP '+res.status+'. Данные на устройстве сохранены.');
  }
  return res.status===204?null:res.json();
 }
 // The bank credential is a separate, non-shareable appData file, never part of ledger snapshots or exports.
 async bankFiles(){
  let pageToken='',files=[];
  do{
   const p=new URLSearchParams({spaces:'appDataFolder',q:"name = '"+BANK_FILE+"' and trashed = false",fields:'nextPageToken,files(id)',pageSize:'1000'});
   if(pageToken)p.set('pageToken',pageToken);
   const r=await this.request(API+'/files?'+p);files.push(...(r.files||[]));pageToken=r.nextPageToken||'';
  }while(pageToken);
  return files;
 }
 async readBankToken(){
  const files=await this.bankFiles();
  if(!files.length)return null;
  if(files.length!==1)throw Error('Найдено несколько файлов Monobank. Отключите и подключите токен заново.');
  const doc=await this.request(API+'/files/'+encodeURIComponent(files[0].id)+'?alt=media');
  if(doc?.format!==1||typeof doc.token!=='string'||!doc.token||doc.token.length>512)throw Error('Файл Monobank повреждён.');
  return doc.token;
 }
 async writeBankToken(token){
  if(typeof token!=='string'||!token||token.length>512)throw Error('Некорректный токен Monobank');
  const files=await this.bankFiles();
  if(files.length>1)throw Error('Найдено несколько файлов Monobank. Отключите и подключите токен заново.');
  const doc=JSON.stringify({format:1,token});
  if(files.length===1){
   await this.request(UPLOAD+'/'+encodeURIComponent(files[0].id)+'?uploadType=media&fields=id',{method:'PATCH',headers:{'Content-Type':'application/json'},body:doc});
  }else{
   const boundary='frecount_bank_'+uid().replace(/[^a-zA-Z0-9]/g,'');
   const metadata={name:BANK_FILE,parents:['appDataFolder'],mimeType:'application/json'};
   const body=['--'+boundary,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(metadata),'--'+boundary,'Content-Type: application/json; charset=UTF-8','',doc,'--'+boundary+'--',''].join('\r\n');
   await this.request(UPLOAD+'?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
  }
  if(await this.readBankToken()!==token)throw Error('Google Drive не подтвердил сохранение токена.');
 }
 async deleteBankToken(){
  for(const f of await this.bankFiles())await this.request(API+'/files/'+encodeURIComponent(f.id),{method:'DELETE'});
  if((await this.bankFiles()).length)throw Error('Google Drive не подтвердил удаление токена.');
 }
 async account(){
  const a=await this.request(API+'/about?fields=user(permissionId,displayName,emailAddress)');
  if(!a.user?.permissionId)throw Error('Не удалось определить аккаунт Google.');
  return {id:a.user.permissionId,label:a.user.emailAddress||a.user.displayName||'Google'};
 }
 async list(cutoff=null){
  if(cutoff!==null&&(!Number.isFinite(Date.parse(cutoff))||new Date(cutoff).toISOString()!==cutoff))throw Error('Invalid snapshot cutoff');
  let pageToken='',files=[];
  do{
   const p=new URLSearchParams({spaces:'appDataFolder',q:"name = '"+FILE_NAME+"'"+(cutoff?" and modifiedTime <= '"+cutoff+"'":""),fields:'nextPageToken,files(id,modifiedTime,md5Checksum,appProperties)',pageSize:'1000'});
   if(pageToken)p.set('pageToken',pageToken);
   const r=await this.request(API+'/files?'+p);files.push(...(r.files||[]));pageToken=r.nextPageToken||'';
  }while(pageToken);
  return snapshotHeads(files);
 }
 // Daily files are separate from the immutable sync graph and the bank token.
 async dailyBackupFiles(){
  let pageToken='',files=[];
  do{
   const p=new URLSearchParams({spaces:'appDataFolder',q:"name = '"+DAILY_FILE+"'",fields:'nextPageToken,files(id,name,createdTime,md5Checksum,appProperties,spaces)',pageSize:'1000'});
   if(pageToken)p.set('pageToken',pageToken);
   const r=await this.request(API+'/files?'+p);
   for(const f of r.files||[]){
    const ref=this.dailyBackupRef(f);if(ref)files.push(ref);
   }
   pageToken=r.nextPageToken||'';
  }while(pageToken);
  return files.sort((a,b)=>b.date.localeCompare(a.date)||a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
 }
 dailyBackupRef(f){
  const p=f?.appProperties||{};
  if(f?.name!==DAILY_FILE||!f.spaces?.includes('appDataFolder')||typeof f.id!=='string'||p.kind!=='daily'||p.v!=='1'||!backupDayOk(p.backupDate)||!revisionOk(p.rev)||!checksumOk(f.md5Checksum)||p.checksum!==f.md5Checksum||!Number.isFinite(Date.parse(f.createdTime)))return null;
  const parents=Object.keys(p).filter(k=>/^p\d+$/.test(k)).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1))).map(k=>p[k]);
  if(parents.length>20||new Set(parents).size!==parents.length||parents.some(x=>!revisionOk(x)||x===p.rev))return null;
  return {id:f.id,date:p.backupDate,revision:p.rev,parents,created:f.createdTime,checksum:f.md5Checksum};
 }
 async listDailyBackups(){
  const files=await this.dailyBackupFiles();
  return [...new Map(files.slice().reverse().map(f=>[f.date,f])).values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
 }
 async createDailyBackup(day,stillAuthorized=async()=>true,cutoff=null){
  if(!backupDayOk(day))throw Error('Invalid backup date');
  let files=await this.dailyBackupFiles();
  if(new Set(files.filter(f=>f.date>day).map(f=>f.date)).size>=5)return 'done';
  let current=files.find(f=>f.date===day);
  if(!current){
   const graph=await this.list(cutoff);
   // No data yet; never prune existing backups. Do not silently pick a conflicted head.
   if(!graph.heads.length)return 'empty';
   if(graph.heads.length!==1)throw Error('Unresolved sync conflict');
   const head=graph.heads[0];
   if(!checksumOk(head.checksum))throw Error('Source checksum unavailable');
   if(!await stillAuthorized())throw Error('Google disconnected');
   const appProperties={v:'1',kind:'daily',backupDate:day,checksum:head.checksum,rev:head.revision,...Object.fromEntries(head.parents.map((p,i)=>['p'+i,p]))};
   // Google copies the bytes internally. The Worker never downloads the ledger.
   const copied=await this.request(API+'/files/'+encodeURIComponent(head.id)+'/copy?fields=id,name,createdTime,md5Checksum,spaces,appProperties&ignoreDefaultVisibility=true',
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:DAILY_FILE,parents:['appDataFolder'],appProperties})});
   current=this.dailyBackupRef(copied);
   if(!current||current.date!==day||current.revision!==head.revision||current.checksum!==head.checksum||JSON.stringify(current.parents)!==JSON.stringify(head.parents))throw Error('Google did not confirm backup');
   files=await this.dailyBackupFiles();
   if(!files.some(f=>f.id===current.id&&f.checksum===current.checksum))throw Error('Backup not yet visible');
  }
  // Keep the five most recent successful dates. Delete only positively identified daily files,
  // never a sync revision, bank credential, or any other Drive file.
  const keep=new Set(),dates=new Set();
  for(const f of files){if(!dates.has(f.date)&&dates.size<5){dates.add(f.date);keep.add(f.id)}}
  for(const f of files){if(!keep.has(f.id)){if(!await stillAuthorized())throw Error('Google disconnected');await this.request(API+'/files/'+encodeURIComponent(f.id),{method:'DELETE'})}}
  return 'done';
 }
 async read(ref){
  const raw=await this.request(API+'/files/'+encodeURIComponent(ref.id)+'?alt=media');
  const doc=parseSnapshot(raw,ref.revision);
  if(JSON.stringify(doc.parents)!==JSON.stringify(ref.parents))throw Error('Несогласованная история облачной базы.');
  return doc;
 }
 async write(snapshot){
  parseSnapshot(snapshot,snapshot.revision);
  const appProperties={v:'1',rev:snapshot.revision,...Object.fromEntries(snapshot.parents.map((p,i)=>['p'+i,p]))};
  const metadata={name:FILE_NAME,parents:['appDataFolder'],mimeType:'application/json',appProperties};
  const boundary='frecount_'+uid().replace(/[^a-zA-Z0-9]/g,'');
  const body=['--'+boundary,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(metadata),'--'+boundary,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(snapshot),'--'+boundary+'--',''].join('\r\n');
  return this.request(UPLOAD+'?uploadType=multipart&fields=id,appProperties',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
 }
}
