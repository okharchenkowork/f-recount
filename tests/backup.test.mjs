import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../finance.js';
import {GoogleDrive,makeSnapshot,snapshotHeads} from '../drive.js';
import {kyivBackupWindow,runDailyBackup,seal} from '../worker.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const SNAP='F.Recount.snapshot.json',DAILY='F.Recount.daily-backup.json',BANK='F.Recount.monobank.json';
const checksum='b'.repeat(32);
function fixture(){
 const state=initialState('2026-12-30');state.months['2026-12'].balances.black=123456;
 const snap=makeSnapshot(state,[],'revision-1');
 const files=new Map([['source',{id:'source',name:SNAP,modifiedTime:'2026-12-30T00:00:00Z',spaces:['appDataFolder'],md5Checksum:checksum,appProperties:{v:'1',rev:snap.revision},doc:snap}],
  ['bank',{id:'bank',name:BANK,spaces:['appDataFolder'],doc:{token:'fake-bank'}}]]);
 for(let i=24;i<=28;i++)files.set('old-'+i,{id:'old-'+i,name:DAILY,spaces:['appDataFolder'],createdTime:`2026-12-${i}T01:00:00Z`,md5Checksum:checksum,appProperties:{v:'1',kind:'daily',checksum,backupDate:`2026-12-${i}`,rev:snap.revision},doc:snap});
 files.set('unmarked',{id:'unmarked',name:DAILY,spaces:['appDataFolder'],createdTime:'2026-12-01T01:00:00Z',md5Checksum:checksum,appProperties:{v:'1',rev:snap.revision},doc:snap});
 let copyFail=false,wrongChecksum=false,copyCount=0;
 const calls=[];
 const fetcher=async(url,opts={})=>{
  const u=new URL(url),parts=u.pathname.split('/'),id=decodeURIComponent(parts[4]||'');
  const method=opts.method||'GET';calls.push({url,method,id});
  assert.ok(u.host==='www.googleapis.com');
  if(u.pathname.endsWith('/copy')){
   assert.equal(method,'POST');assert.equal(id,'source');
   if(copyFail)return new Response(null,{status:503});
   const metadata=JSON.parse(opts.body);assert.deepEqual(metadata.parents,['appDataFolder']);assert.equal(metadata.name,DAILY);
   const f={...metadata,id:'copy-'+(++copyCount),spaces:['appDataFolder'],createdTime:'2026-12-30T01:00:00Z',md5Checksum:wrongChecksum?'c'.repeat(32):checksum,doc:files.get(id).doc};
   files.set(f.id,f);return Response.json(f);
  }
  if(method==='DELETE'){assert.ok(files.get(id)?.name===DAILY&&files.get(id)?.appProperties?.kind==='daily');files.delete(id);return new Response(null,{status:204})}
  if(u.searchParams.get('alt')==='media')return Response.json(files.get(id)?.doc);
  const query=u.searchParams.get('q')||'',name=query.match(/name = '([^']+)'/)?.[1],cutoff=query.match(/modifiedTime <= '([^']+)'/)?.[1];assert.equal(u.searchParams.get('spaces'),'appDataFolder');
  return Response.json({files:[...files.values()].filter(f=>f.name===name&&(!cutoff||f.modifiedTime<=cutoff)).map(({doc,...f})=>f)});
 };
 return {files,calls,fetcher,fail:()=>copyFail=true,badChecksum:()=>wrongChecksum=true,copyCount:()=>copyCount,snap};
}
test('nightly copies are private server-side copies; only marked daily files are rotated',async()=>{
 const f=fixture(),d=new GoogleDrive('fake',f.fetcher);
 assert.deepEqual(await d.createDailyBackup('2026-12-30'),'done');
 const copies=await d.listDailyBackups();assert.deepEqual(copies.map(x=>x.date),['2026-12-30','2026-12-28','2026-12-27','2026-12-26','2026-12-25']);
 assert.equal(f.files.has('old-24'),false);
 assert.ok(f.files.has('source')&&f.files.has('bank')&&f.files.has('unmarked'));
 assert.ok(f.calls.every(x=>!x.url.includes('alt=media')),'worker never downloads ledger');
 assert.equal(f.copyCount(),1);
 await d.createDailyBackup('2026-12-30');assert.equal(f.copyCount(),1);
 const backup=await d.read(copies[0]);assert.equal(backup.state.months['2026-12'].balances.black,123456);
 const restored=makeSnapshot(backup.state,['revision-2'],'revision-3');
 assert.deepEqual(restored.parents,['revision-2']);assert.notEqual(restored.revision,backup.revision);
 assert.equal(restored.state.token,undefined);
 assert.equal((await d.list()).heads[0].revision,'revision-1');
});
test('failed or unconfirmed copy never removes old copies',async()=>{
 for(const mode of ['fail','badChecksum']){
  const f=fixture(),d=new GoogleDrive('fake',f.fetcher);f[mode]();
  await assert.rejects(d.createDailyBackup('2026-12-30'));
  assert.ok(f.files.has('old-24'));assert.ok(f.calls.every(x=>x.method!=='DELETE'));
 }
});
test('no ledger, unresolved sync conflict or revoked authorization never prunes',async()=>{
 for(const mode of ['empty','conflict','revoked']){
  const f=fixture(),d=new GoogleDrive('fake',f.fetcher);
  if(mode==='empty')f.files.delete('source');
  if(mode==='conflict')f.files.set('conflict',{...f.files.get('source'),id:'conflict',appProperties:{v:'1',rev:'revision-2'}});
  if(mode==='empty')assert.equal(await d.createDailyBackup('2026-12-30'),'empty');
  else await assert.rejects(d.createDailyBackup('2026-12-30',async()=>mode!=='revoked'));
  assert.ok(f.files.has('old-24'));assert.ok(f.calls.every(x=>x.method==='GET'));
 }
});
test('3 AM Kyiv handles winter, summer and midnight boundaries',()=>{
 assert.equal(kyivBackupWindow(Date.parse('2026-12-30T01:00:00Z')),'2026-12-30');
 assert.equal(kyivBackupWindow(Date.parse('2026-07-10T00:00:00Z')),'2026-07-10');
 assert.equal(kyivBackupWindow(Date.parse('2026-12-30T00:59:59Z')),null);
 assert.equal(kyivBackupWindow(Date.parse('2026-07-10T01:00:00Z')),null);
});
test('cron deduplicates Google accounts, skips disconnected/expired web grants, retries failure',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../0001_auth.sql',import.meta.url),'utf8'));
 const env={DB:{prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}};}},TOKEN_ENCRYPTION_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')};
 const expires=Math.floor(Date.now()/1000)+3600;
 async function grant(owner,account){const sealed=await seal(env,owner,account,{access:account,refresh:'fake',expires});db.prepare('INSERT INTO grants VALUES (?,?,?,?,?)').run(owner,account,'test',sealed,1)}
 await grant('tg:1','a');await grant('web:duplicate','a');await grant('tg:2','b');await grant('web:expired','c');db.prepare('INSERT INTO sessions VALUES (?,?,?)').run('duplicate','web:duplicate',expires);
 const a=fixture(),b=fixture();a.files.set('after-cutoff',{...a.files.get('source'),id:'after-cutoff',modifiedTime:'2026-12-30T01:01:00Z',appProperties:{v:'1',rev:'revision-2',p0:'revision-1'}});let failB=true;const old=globalThis.fetch;
 globalThis.fetch=async(url,opts)=>{const tok=opts.headers.Authorization;assert.ok(['Bearer a','Bearer b'].includes(tok));if(tok==='Bearer b'&&failB){failB=false;return new Response(null,{status:503})}return (tok==='Bearer a'?a:b).fetcher(url,opts)};
 try{
  const t=Date.parse('2026-12-30T01:00:00Z');
  assert.equal(await runDailyBackup(env,t),'done');
  assert.equal(await runDailyBackup(env,t+60000),'retry');
  assert.equal(await runDailyBackup(env,t+120000),'done');
  assert.equal(await runDailyBackup(env,t+180000),'idle');
  assert.equal(a.copyCount(),1);assert.equal(b.copyCount(),1);assert.ok(a.calls.some(c=>decodeURIComponent(c.url).includes('2026-12-30T01:00:00.000Z')));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM daily_backup_jobs').get().n,2);
 }finally{globalThis.fetch=old;db.close()}
});
