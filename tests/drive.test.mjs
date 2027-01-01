import test from 'node:test';import assert from 'node:assert/strict';
import {initialState} from '../finance.js';
import {GoogleDrive,makeSnapshot,snapshotHeads,decideSync,parseSnapshot,authorizeGoogle,DRIVE_SCOPE,hasLocalEdits,isSameAccount} from '../drive.js';
const state=()=>initialState('2026-12-25');
const ref=(rev,parents=[],time='2026-12-25T18:00:00Z')=>({id:'file-'+rev,modifiedTime:time,appProperties:{v:'1',rev,...Object.fromEntries(parents.map((r,i)=>['p'+i,r]))}});
test('private snapshot preserves user categories, does not include connection secrets',()=>{
 const s=state();s.months['2026-12'].cats[0].name='Моя категория';s.token='not for cloud';
 const d=makeSnapshot(s,[],'revision-1');assert.equal(d.state.months['2026-12'].cats[0].name,'Моя категория');assert.equal(d.state.token,undefined);assert.throws(()=>parseSnapshot(d,'revision-2'));
});
test('first device uploads, second clean device restores, dirty device conflicts',()=>{
 const empty=snapshotHeads([]);assert.equal(decideSync(empty,null,false),'push');
 const g=snapshotHeads([ref('revision-1')]);assert.equal(decideSync(g,null,false),'pull');assert.equal(decideSync(g,null,true),'conflict');
 assert.equal(decideSync(g,'revision-1',true),'push');assert.equal(decideSync(g,'revision-1',false),'same');assert.equal(decideSync(empty,'revision-1',false),'missing');
});
test('two simultaneous changes stay as separate immutable heads until explicit resolution',()=>{
 const a=ref('revision-1'),b=ref('revision-2',['revision-1']),c=ref('revision-3',['revision-1']);
 const graph=snapshotHeads([a,b,c]);assert.deepEqual(new Set(graph.heads.map(x=>x.revision)),new Set(['revision-2','revision-3']));
 assert.equal(decideSync(graph,'revision-2',false),'conflict');
 const resolved=snapshotHeads([a,b,c,ref('revision-4',['revision-2','revision-3'])]);assert.equal(resolved.heads[0].revision,'revision-4');assert.equal(decideSync(resolved,'revision-2',false),'pull');
});
test('same upload ID is recovered without duplicating logical revisions',()=>{
 const a=ref('revision-1'),duplicate={...a,id:'duplicate'};const graph=snapshotHeads([a,duplicate]);
 assert.equal(graph.heads.length,1);assert.equal(decideSync(graph,null,true,{revision:'revision-1'}),'recover');
});
test('Drive client writes only private appDataFolder via Google, with in-memory bearer',async()=>{
 const calls=[];const fetcher=async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>url.includes('/about')?{user:{permissionId:'owner-1',displayName:'Test'}}:url.includes('uploadType')?{id:'created'}:{files:[ref('revision-1')]}}};
 const d=new GoogleDrive('test-access',fetcher);assert.equal((await d.account()).id,'owner-1');assert.equal((await d.list()).heads[0].revision,'revision-1');
 await d.write(makeSnapshot(state(),[],'revision-1'));
 assert.ok(calls.every(c=>c.url.startsWith('https://www.googleapis.com/')&&c.opts.headers.Authorization==='Bearer test-access'));
 assert.ok(calls[1].url.includes('spaces=appDataFolder'));assert.ok(calls[2].opts.body.includes('"parents":["appDataFolder"]'));assert.ok(!calls[2].opts.body.includes('test-access'));
 d.close();await assert.rejects(d.list(),/Подключите/);
});
test('Google OAuth requests only appdata, token delivered in memory',async()=>{
 let config,requested;const fake={accounts:{oauth2:{initTokenClient(c){config=c;return {requestAccessToken(r){requested=r;c.callback({access_token:'test',scope:DRIVE_SCOPE,expires_in:3600})}}}}}};
 const result=await authorizeGoogle('demo.apps.googleusercontent.com',fake);assert.equal(result.token,'test');assert.equal(config.scope,DRIVE_SCOPE);assert.equal(config.include_granted_scopes,false);assert.equal(requested.prompt,'select_account');
});

test('fresh installation is clean, old custom ledger is not',()=>{
 const s=state();assert.equal(hasLocalEdits(s),false);s.rates.date='2026-12-25';assert.equal(hasLocalEdits(s),false);
 s.months['2026-12'].cats[0].name='Local unsynced';assert.equal(hasLocalEdits(s),true);
});
test('wrong Google account is refused before copying local data',()=>{
 assert.equal(isSameAccount('account-a','account-b'),false);assert.equal(isSameAccount('account-a','account-a'),true);assert.equal(isSameAccount(null,'account-a'),true);
});
test('expired Google session preserves data and does not write',async()=>{
 const local=state();local.months['2026-12'].cats[0].spent=12300;
 const backup=JSON.stringify(local);const calls=[];
 const d=new GoogleDrive('expired',async(url,opt)=>{calls.push({url,opt});return {ok:false,status:401}});
 await assert.rejects(d.list(),e=>e.code==='GOOGLE_EXPIRED');assert.equal(d.token,'');assert.equal(JSON.stringify(local),backup);assert.equal(calls.length,1);
 await assert.rejects(d.write(makeSnapshot(local,[],'revision-test')),/Подключите/);assert.equal(calls.length,1);
});

test('default browser fetch is bound to Window rather than the GoogleDrive instance',async()=>{
 const original=globalThis.fetch;
 try{globalThis.fetch=function(url,opts){assert.equal(this,globalThis);return Promise.resolve({ok:true,json:async()=>({user:{permissionId:'test-owner'}})})};
 const d=new GoogleDrive('dummy-token');assert.equal((await d.account()).id,'test-owner');
 }finally{globalThis.fetch=original}
});

test('OAuth accepts Google appfolder as documented alternate appdata scope',async()=>{
 const google={accounts:{oauth2:{initTokenClient(c){return{requestAccessToken(){c.callback({access_token:'dummy',scope:'https://www.googleapis.com/auth/drive.appfolder',expires_in:3600})}}}}}};
 assert.equal((await authorizeGoogle('dummy-client',google)).token,'dummy');
});

test('fractional display is opt-in and survives snapshots without changing minor units',()=>{
 const s=state();assert.equal(s.settings.showCents,undefined);assert.equal(hasLocalEdits(s),false);
 s.settings.showCents=true;assert.equal(hasLocalEdits(s),true);
 s.months['2026-12'].balances.black=123456;
 const snapshot=makeSnapshot(s);const restored=parseSnapshot(snapshot,snapshot.revision).state;
 assert.equal(restored.settings.showCents,true);assert.equal(restored.months['2026-12'].balances.black,123456);
 delete restored.settings.showCents;
 const hidden=makeSnapshot(restored);assert.equal(hidden.state.settings.showCents,undefined);
 assert.equal(hidden.state.months['2026-12'].balances.black,123456);
});

test('new recipient labels sync; untouched older templates remain clean and custom ledgers stay protected',()=>{
 const legacy=initialState('2026-12-25',true);
 assert.equal(hasLocalEdits(legacy),false);
 legacy.months['2026-12'].cats[0].food.daily=100;
 assert.equal(hasLocalEdits(legacy),true);
 const s=state();s.settings.incomeRecipients[1]='Семья';
 assert.equal(hasLocalEdits(s),true);
 assert.deepEqual(makeSnapshot(s,[],'recipient-test').state.settings.incomeRecipients,['Я','Семья','Получатель 3']);
});

test('reset is an intentional ledger revision and round-trips as an empty template',async()=>{
 const {resetFinancialData,month,incomeRecipients}=await import('../finance.js');
 const s=state(),reset=resetFinancialData(s);
 assert.equal(hasLocalEdits(reset),true);
 const snapshot=makeSnapshot(reset,['previous-revision'],'reset-revision');
 const restored=parseSnapshot(JSON.parse(JSON.stringify(snapshot)),'reset-revision').state;
 assert.deepEqual(incomeRecipients(restored),['Получатель 1']);
 assert.deepEqual(month(restored,'2026-11-01').cats,[]);
 assert.deepEqual(snapshot.parents,['previous-revision']);
});

test('old pristine starter ledger stays clean until actual user changes',()=>{
 const s=state();for(const c of s.months['2026-12'].cats)if(c.target===null)c.target=0;
 assert.equal(hasLocalEdits(s),false);s.months['2026-12'].cats[1].budget=10;assert.equal(hasLocalEdits(s),true);
});
