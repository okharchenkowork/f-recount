import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MonoClient,normalizeAccounts,applyBankBalances,bankRefreshAllowed,validateBankMapping,storageBankIds,selectableBankSources,duplicateBankSources,setBankMapping,monoMenuMode,MONO_URL,selectableSavingJars,setSavingJarLink,unlinkSavingJar,clearSavingJarLinks,applySavingJarBalances,hasSavingJarLinks,savingJarUses} from '../mono.js';
import {GoogleDrive,makeSnapshot} from '../drive.js';
import {initialState,calculate} from '../finance.js';
const fake='fixture-not-a-real-bank-token';
const clientInfo={name:'not retained',accounts:[{id:'debit',type:'white',currencyCode:980,balance:13500,creditLimit:0,maskedPan:['1234****5678'],iban:'not retained'},{id:'credit',type:'black',currencyCode:980,balance:1234567,creditLimit:1000000},{id:'usd',type:'white',currencyCode:840,balance:5000,creditLimit:0},{id:'negative',type:'black',currencyCode:980,balance:500,creditLimit:1000}],jars:[{id:'jar',currencyCode:980,balance:700,title:'Savings'},{id:'small',currencyCode:980,balance:100,title:'Small'},{id:'empty',currencyCode:980,balance:0,title:'Empty'},{id:'usd-jar',currencyCode:840,balance:9000,title:'USD'},{id:'jar2',currencyCode:980,balance:101,title:'Just over one'}]};
test('normalize minor units, exclude credit limit, retain only needed fields',()=>{
 const a=normalizeAccounts(clientInfo);
 assert.equal(a[0].balance,13500);assert.equal(a[1].balance,234567);assert.equal(a[2].balance,-500);assert.equal(a.length,8);assert.ok(a.every(x=>x.type==='jar'||x.currencyCode===980&&['white','black'].includes(x.type)));assert.equal(a.find(x=>x.id==='usd-jar').currencyCode,840);assert.equal(a[0].name,'Белая карта • 5678');assert.deepEqual(Object.keys(a[0]).sort(),['balance','creditLimit','currencyCode','id','name','type'].sort());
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
test('eligible jars are strictly over one UAH; previously bound empty jars remain available',()=>{
 const accounts=normalizeAccounts(clientInfo);
 assert.deepEqual(selectableBankSources(accounts).map(a=>a.id),['debit','credit','negative','jar','jar2']);
 assert.deepEqual(selectableBankSources(accounts,['small','empty']).map(a=>a.id),['debit','credit','negative','jar','small','empty','jar2']);
 assert.equal(accounts.find(a=>a.id==='jar').name,'Банка · Savings');
 assert.equal(accounts.find(a=>a.id==='jar').creditLimit,0);
});
test('up to five sources per storage and cross-storage duplicates allowed with warning',()=>{
 const accounts=normalizeAccounts(clientInfo);
 assert.ok(validateBankMapping([['debit','credit','jar'],[],[]],accounts));
 assert.ok(validateBankMapping([['debit','credit','negative','jar','jar2'],[],['jar']],accounts));
 assert.deepEqual(duplicateBankSources([['debit','jar'],['jar'],['debit']]),['debit','jar']);
 assert.throws(()=>validateBankMapping([['debit','debit'],[],[]],accounts));
 assert.throws(()=>validateBankMapping([['usd'],[],[]],accounts));
 assert.throws(()=>validateBankMapping([['small'],[],[]],accounts));
 assert.throws(()=>validateBankMapping([['usd-jar'],[],[]],accounts));
 const storages=[{bankIds:['small','empty']},{},{}];
 assert.ok(validateBankMapping([['small','empty'],[],[]],accounts,storages));
 assert.throws(()=>validateBankMapping([['small','empty'],['small'],[]],accounts,storages));
 const more=[...accounts,{id:'extra',type:'jar',currencyCode:980,balance:200,creditLimit:0}];
 assert.throws(()=>validateBankMapping([['debit','credit','negative','jar','jar2','extra'],[],[]],more));
});
test('one combined slot sums cards and jars, manual cash stays unchanged; duplicates intentionally double count',()=>{
 const accounts=normalizeAccounts(clientInfo),s=initialState('2026-12-27'),m=calculate(s).m;
 m.balances.cash=4400;
 setBankMapping(s.storages[0],['debit','credit','jar'],accounts);
 setBankMapping(s.storages[1],['jar'],accounts);
 assert.deepEqual(storageBankIds(s.storages[0]),['debit','credit','jar']);
 assert.deepEqual(s.storages[0].bankCreditIds,['credit']);
 assert.equal(applyBankBalances(s.storages,m.balances,accounts).errors.length,0);
 assert.equal(m.balances.black,248767);
 assert.equal(m.balances.white,700);
 assert.equal(m.balances.cash,4400);
 assert.equal(calculate(s).fact,253867);
 const drained=accounts.map(a=>a.id==='jar'?{...a,balance:0}:a);
 applyBankBalances(s.storages,m.balances,drained);
 assert.equal(m.balances.black,248067);assert.equal(m.balances.white,0);
});
test('missing or unconfirmed sources never overwrite a complete total with a partial sum',()=>{
 const accounts=normalizeAccounts(clientInfo),s=initialState('2026-12-27'),m=calculate(s).m;
 m.balances.black=111;
 s.storages[0].bankIds=['debit','credit','jar'];
 assert.equal(applyBankBalances(s.storages,m.balances,accounts).errors.length,1);
 assert.equal(m.balances.black,111);
 setBankMapping(s.storages[0],['debit','credit','jar'],accounts);
 assert.equal(applyBankBalances(s.storages,m.balances,accounts.filter(a=>a.id!=='jar')).errors.length,1);
 assert.equal(m.balances.black,111);
});
test('legacy mapping migrates on save and multi-source mapping survives private Drive snapshot',()=>{
 const s=initialState('2026-12-27'),a=normalizeAccounts(clientInfo);
 s.storages[0].bankId='credit';s.storages[0].bankCreditConfirmed=true;
 assert.deepEqual(storageBankIds(s.storages[0]),['credit']);
 setBankMapping(s.storages[0],['credit','jar'],a);
 const saved=JSON.parse(JSON.stringify(makeSnapshot(s,[],'fixture-grouped'))).state;
 assert.deepEqual(storageBankIds(saved.storages[0]),['credit','jar']);
 assert.deepEqual(saved.storages[0].bankCreditIds,['credit']);
 setBankMapping(saved.storages[0],[],[]);
 assert.deepEqual(storageBankIds(saved.storages[0]),[]);
 assert.deepEqual(saved.storages[0].bankCreditIds,[]);
});

test('savings jars are filtered by exact ISO currency including zero, never expose cards to savings',()=>{
 const a=normalizeAccounts(clientInfo);
 assert.deepEqual(selectableSavingJars(a,'UAH').map(x=>x.id),['jar','small','empty','jar2']);
 assert.deepEqual(selectableSavingJars(a,'USD').map(x=>x.id),['usd-jar']);
 assert.deepEqual(selectableSavingJars(a,'EUR'),[]);
 assert.equal(selectableSavingJars(a,'USD')[0].amount,9000);
 const yen=normalizeAccounts({accounts:[],jars:[{id:'yen',currencyCode:392,balance:12}]});
 assert.equal(selectableSavingJars(yen,'JPY')[0].amount,1200);
});
test('link requires approval of changed amounts and duplicates; rejected proposals do not mutate',()=>{
 const s=initialState('2027-01-01');s.savings=[{id:'u',currency:'USD',entries:[{id:'s',name:'USD saving',amount:0}]},{id:'h',currency:'UAH',entries:[{id:'s',name:'UAH saving',amount:123}]}];
 const a=normalizeAccounts(clientInfo),before=structuredClone(s);
 assert.throws(()=>setSavingJarLink(s,'u','s','jar',a,{expectedAmount:0,expectedBankAmount:700,confirmed:true}),/валюте/);
 assert.throws(()=>setSavingJarLink(s,'u','s','usd-jar',a,{expectedAmount:0,expectedBankAmount:9000}),/Подтвердите/);
 assert.throws(()=>setSavingJarLink(s,'u','s','usd-jar',a,{expectedAmount:0,expectedBankAmount:8000,confirmed:true}),/изменились/);
 assert.deepEqual(s,before);
 setSavingJarLink(s,'u','s','usd-jar',a,{expectedAmount:0,expectedBankAmount:9000,confirmed:true});
 setBankMapping(s.storages[0],['jar'],a);
 assert.equal(savingJarUses(s,'jar').length,1);
 assert.throws(()=>setSavingJarLink(s,'h','s','jar',a,{expectedAmount:123,expectedBankAmount:700,confirmed:true}),/повторную/);
 setSavingJarLink(s,'h','s','jar',a,{expectedAmount:123,expectedBankAmount:700,confirmed:true,duplicateConfirmed:true});
 assert.equal(s.savings[0].entries[0].amount,9000);assert.equal(s.savings[1].entries[0].amount,700);
 assert.equal(hasSavingJarLinks(s.savings),true);
 assert.equal(makeSnapshot(s,[],'fixture-jar-links').state.savings[0].entries[0].bankJarId,'usd-jar');
});
test('refresh updates each linked jar including zero; missing or changed currency preserves last balance, unlink retains value',()=>{
 const s=initialState('2027-01-01');s.savings=[{id:'u',currency:'USD',entries:[{id:'x',name:'USD',amount:9000,bankJarId:'usd-jar'},{id:'manual',name:'Manual',amount:100}]},{id:'h',currency:'UAH',entries:[{id:'y',name:'UAH',amount:700,bankJarId:'jar'}]}];
 const a=normalizeAccounts(clientInfo).map(x=>x.id==='usd-jar'?{...x,balance:0}:x.id==='jar'?{...x,currencyCode:840}:x);
 const result=applySavingJarBalances(s.savings,a);assert.equal(result.changed,true);assert.equal(result.errors.length,1);
 assert.equal(s.savings[0].entries[0].amount,0);assert.equal(s.savings[0].entries[1].amount,100);assert.equal(s.savings[1].entries[0].amount,700);
 unlinkSavingJar(s,'u','x');assert.equal(s.savings[0].entries[0].bankJarId,undefined);assert.equal(s.savings[0].entries[0].amount,0);
 clearSavingJarLinks(s.savings);assert.equal(hasSavingJarLinks(s.savings),false);assert.equal(s.savings[1].entries[0].amount,700);
});
