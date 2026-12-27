import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MonoClient,normalizeAccounts,applyBankBalances,bankRefreshAllowed,validateCardMapping,monoMenuMode,MONO_URL} from '../mono.js';
import {GoogleDrive,makeSnapshot} from '../drive.js';
import {initialState,calculate} from '../finance.js';
const fake='fixture-not-a-real-bank-token';
const clientInfo={name:'not retained',accounts:[{id:'debit',type:'white',currencyCode:980,balance:13500,creditLimit:0,maskedPan:['1234****5678'],iban:'not retained'},{id:'credit',type:'black',currencyCode:980,balance:1234567,creditLimit:1000000},{id:'usd',type:'white',currencyCode:840,balance:5000,creditLimit:0},{id:'negative',type:'black',currencyCode:980,balance:500,creditLimit:1000}],jars:[{id:'jar',currencyCode:980,balance:700,title:'Savings'}]};
test('normalize minor units, exclude credit limit, retain only needed fields',()=>{
 const a=normalizeAccounts(clientInfo);
 assert.equal(a[0].balance,13500);assert.equal(a[1].balance,234567);assert.equal(a[2].balance,-500);assert.equal(a.length,3);assert.ok(a.every(x=>x.currencyCode===980&&['white','black'].includes(x.type)));assert.equal(a[0].name,'Белая карта • 5678');assert.deepEqual(Object.keys(a[0]).sort(),['balance','creditLimit','currencyCode','id','name','type'].sort());
});
test('manual cash untouched, unconfirmed credit account blocked, confirmed imported',()=>{
 const s=initialState('2026-12-27');s.storages[0].bankId='credit';s.storages[1].bankId='debit';const m=calculate(s).m;m.balances.cash=500;
 const a=normalizeAccounts(clientInfo);let r=applyBankBalances(s.storages,m.balances,a);assert.equal(r.errors.length,1);assert.equal(m.balances.black,0);assert.equal(m.balances.white,13500);assert.equal(m.balances.cash,500);
 s.storages[0].bankCreditConfirmed=true;r=applyBankBalances(s.storages,m.balances,a);assert.equal(r.errors.length,0);assert.equal(m.balances.black,234567);assert.equal(calculate(s).fact,248567);
});
test('direct API URL only; rate limited cached result is flagged',async()=>{
 let now=0,count=0;const client=new MonoClient(async(url,opts)=>{count++;assert.equal(url,MONO_URL);assert.equal(opts.headers['X-Token'],fake);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');return {ok:true,json:async()=>clientInfo}},()=>now);
 assert.equal((await client.balance(fake)).cached,false);assert.equal((await client.balance(fake)).cached,true);assert.equal(count,1);now=60000;assert.equal((await client.balance(fake)).cached,false);assert.equal(count,2);
});
test('invalid token does not expose token in error; 429 is not fresh',async()=>{
 let now=0;const bad=new MonoClient(async()=>({ok:false,status:403}),()=>now);
 await assert.rejects(bad.balance(fake),/недействителен/);await assert.rejects(bad.balance(fake),/минуту/);
 const limited=new MonoClient(async()=>({ok:false,status:429}),()=>now);await assert.rejects(limited.balance(fake),/минуту/);
});
test('credential isolated in private Drive file, round trip to second client, delete',async()=>{
 const records=new Map();let serial=0;
 const fetcher=async(url,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer fixture-google');
  const p=new URL(url),m=opts.method||'GET',path=p.pathname;
  assert.equal(p.hostname,'www.googleapis.com');
  if(m==='GET'&&path.endsWith('/files')){assert.equal(p.searchParams.get('spaces'),'appDataFolder');assert.match(p.searchParams.get('q'),/F\.Recount\.monobank\.json/);return {ok:true,json:async()=>({files:[...records.keys()].map(id=>({id}))})}}
  if(m==='POST'){assert.match(opts.body,/"parents":\["appDataFolder"\]/);const doc=opts.body.split('\r\n').map(x=>{try{return JSON.parse(x)}catch{return null}}).find(x=>x?.format===1);const id=String(++serial);records.set(id,doc);return {ok:true,json:async()=>({id})}}
  const id=path.split('/').at(-1);if(m==='PATCH'){records.set(id,JSON.parse(opts.body));return {ok:true,json:async()=>({id})}}
  if(m==='DELETE'){records.delete(id);return {ok:true,status:204}}
  return {ok:true,json:async()=>records.get(id)};
 };
 const first=new GoogleDrive('fixture-google',fetcher),second=new GoogleDrive('fixture-google',fetcher);
 assert.equal(await first.readBankToken(),null);await first.writeBankToken(fake);assert.equal(await second.readBankToken(),fake);
 await second.writeBankToken('replacement-fixture');assert.equal(records.size,1);assert.equal(await first.readBankToken(),'replacement-fixture');
 const snapshot=makeSnapshot(initialState('2026-12-27'),[],'fixture-rev1');assert.ok(!JSON.stringify(snapshot).includes(fake));assert.ok(!JSON.stringify(snapshot).includes('monobank'));
 await second.deleteBankToken();assert.equal(await first.readBankToken(),null);
});

test('live bank balance is only applied to Today, not past or planning month',()=>{
 const today='2026-12-31',s=initialState(today);s.storages[0].bankId='debit';const current=calculate(s,today).m;current.balances.black=900;current.balances.cash=500;
 const accounts=normalizeAccounts(clientInfo);
 for(const date of ['2027-01-01','2026-11-01']){
  s.settings.workingDate=date;const other=calculate(s,date).m;
  if(bankRefreshAllowed(date,today,today))applyBankBalances(s.storages,other.balances,accounts);
  assert.equal(other.balances.black,0);assert.equal(current.balances.black,900);assert.equal(current.balances.cash,500);
 }
 assert.equal(bankRefreshAllowed('2027-01-01','2027-01-01',today),false);
 s.settings.workingDate=null;
 assert.equal(bankRefreshAllowed(today,today,today),true);
 applyBankBalances(s.storages,current.balances,accounts);
 assert.equal(current.balances.black,13500);assert.equal(current.balances.cash,500);
});

test('token connection and card mapping are separate stages',()=>{
 assert.equal(monoMenuMode(false,false,false),'google');assert.equal(monoMenuMode(true,false,true),'connect');
 assert.equal(monoMenuMode(true,true,false),'connected');assert.equal(monoMenuMode(true,true,true),'mapping');
});
test('only one UAH white and one UAH black card can be mapped, other places manual',()=>{
 const accounts=normalizeAccounts(clientInfo);
 assert.ok(validateCardMapping(['debit','credit',''],accounts));assert.ok(validateCardMapping(['','','debit'],accounts));
 assert.throws(()=>validateCardMapping(['debit','debit',''],accounts));assert.throws(()=>validateCardMapping(['credit','negative',''],accounts));
 assert.throws(()=>validateCardMapping(['usd','',''],accounts));assert.throws(()=>validateCardMapping(['jar','',''],accounts));
});
