// Only the documented personal client-info endpoint. No payments or statements.
export const MONO_URL='https://api.monobank.ua/personal/client-info';
const WAIT_MS=60000;
const allowedTypes={black:'Чёрная карта',white:'Белая карта'};
// ISO 4217 numeric codes; Monobank returns numeric, the ledger uses alpha-3.
const ISO_CODES=Object.freeze({AED:784,AFN:971,ALL:8,AMD:51,ANG:532,AOA:973,ARS:32,AUD:36,AWG:533,AZN:944,BAM:977,BBD:52,BDT:50,BGN:975,BHD:48,BIF:108,BMD:60,BND:96,BOB:68,BOV:984,BRL:986,BSD:44,BTN:64,BWP:72,BYN:933,BZD:84,CAD:124,CDF:976,CHE:947,CHF:756,CHW:948,CLF:990,CLP:152,CNY:156,COP:170,COU:970,CRC:188,CUC:931,CUP:192,CVE:132,CZK:203,DJF:262,DKK:208,DOP:214,DZD:12,EGP:818,ERN:232,ETB:230,EUR:978,FJD:242,FKP:238,GBP:826,GEL:981,GHS:936,GIP:292,GMD:270,GNF:324,GTQ:320,GYD:328,HKD:344,HNL:340,HRK:191,HTG:332,HUF:348,IDR:360,ILS:376,INR:356,IQD:368,IRR:364,ISK:352,JMD:388,JOD:400,JPY:392,KES:404,KGS:417,KHR:116,KMF:174,KPW:408,KRW:410,KWD:414,KYD:136,KZT:398,LAK:418,LBP:422,LKR:144,LRD:430,LSL:426,LYD:434,MAD:504,MDL:498,MGA:969,MKD:807,MMK:104,MNT:496,MOP:446,MRU:929,MUR:480,MVR:462,MWK:454,MXN:484,MXV:979,MYR:458,MZN:943,NAD:516,NGN:566,NIO:558,NOK:578,NPR:524,NZD:554,OMR:512,PAB:590,PEN:604,PGK:598,PHP:608,PKR:586,PLN:985,PYG:600,QAR:634,RON:946,RSD:941,RUB:643,RWF:646,SAR:682,SBD:90,SCR:690,SDG:938,SEK:752,SGD:702,SHP:654,SLE:925,SLL:694,SOS:706,SRD:968,SSP:728,STN:930,SVC:222,SYP:760,SZL:748,THB:764,TJS:972,TMT:934,TND:788,TOP:776,TRY:949,TTD:780,TWD:901,TZS:834,UAH:980,UGX:800,USD:840,USN:997,UYI:940,UYU:858,UYW:927,UZS:860,VED:926,VES:928,VND:704,VUV:548,WST:882,XAF:950,XAG:961,XAU:959,XBA:955,XBB:956,XBC:957,XBD:958,XCD:951,XDR:960,XOF:952,XPD:964,XPF:953,XPT:962,XSU:994,XTS:963,XUA:965,XXX:999,YER:886,ZAR:710,ZMW:967,ZWL:932});
export function normalizeAccounts(raw){
 if(!Array.isArray(raw?.accounts))throw Error('Monobank вернул неожиданный формат');
 const rows=[],ids=new Set();
 for(const a of raw.accounts){
  if(a?.currencyCode!==980||!['black','white'].includes(a.type)||typeof a.id!=='string'||!a.id||ids.has(a.id)||!Number.isSafeInteger(a.balance))continue;
  const credit=a.creditLimit;
  if(!Number.isSafeInteger(credit)||credit<0||!Number.isSafeInteger(a.balance-credit))continue;
  ids.add(a.id);
  const end=String(a.maskedPan?.[0]||'').replace(/\D/g,'').slice(-4);
  const name=allowedTypes[a.type]+(end?' • '+end:'');
  rows.push({id:a.id,name,type:a.type,currencyCode:980,balance:a.balance-credit,creditLimit:credit});
 }
 // Keep all valid jars (including zero and foreign currencies). The existing
 // storage selector remains UAH-only; savings select only the exact currency.
 for(const j of Array.isArray(raw.jars)?raw.jars:[]){
  if(!Number.isInteger(j?.currencyCode)||j.currencyCode<=0||j.currencyCode>999||typeof j.id!=='string'||!j.id||ids.has(j.id)||!Number.isSafeInteger(j.balance)||j.balance<0)continue;
  ids.add(j.id);
  const title=typeof j.title==='string'?j.title.trim():'';
  rows.push({id:j.id,name:'Банка'+(title?' · '+title:''),type:'jar',currencyCode:j.currencyCode,balance:j.balance,creditLimit:0});
 }
 return rows;
}
export function monoMenuMode(googleReady,connected,showMapping){
 return !googleReady?'google':!connected?'connect':showMapping?'mapping':'connected';
}
export const MAX_BANK_SOURCES=5;
// Old single-card selections remain readable, including credit-limit confirmation.
export function storageBankIds(s){
 return Array.isArray(s.bankIds)?s.bankIds:(s.bankId?[s.bankId]:[]);
}
export function storageCreditIds(s){
 return Array.isArray(s.bankCreditIds)?s.bankCreditIds:(s.bankCreditConfirmed&&s.bankId?[s.bankId]:[]);
}
export function selectableBankSources(accounts,existingIds=[]){
 const existing=new Set(existingIds);
 return accounts.filter(a=>a.currencyCode===980&&(['black','white'].includes(a.type)||a.type==='jar'&&(a.balance>100||existing.has(a.id))));
}
export function validateBankMapping(groups,accounts,storages=[]){
 if(!Array.isArray(groups)||groups.length!==3)throw Error('Выберите три хранилища');
 const allowed=new Set(selectableBankSources(accounts).map(a=>a.id));
 for(let i=0;i<groups.length;i++){
  const ids=groups[i];
  if(!Array.isArray(ids)||ids.length>MAX_BANK_SOURCES||new Set(ids).size!==ids.length)throw Error('До пяти разных источников на хранилище');
  const previous=new Set(storageBankIds(storages[i]||{}));
  if(ids.some(id=>typeof id!=='string'||!id||(!allowed.has(id)&&!previous.has(id))))throw Error('Выберите доступные гривневые карты или банки');
 }
 return true;
}
export function duplicateBankSources(groups){
 const counts=new Map();
 for(const ids of groups)for(const id of ids)counts.set(id,(counts.get(id)||0)+1);
 return [...counts].filter(([,n])=>n>1).map(([id])=>id);
}
export function setBankMapping(storage,ids,accounts){
 const priorCredit=new Set(storageCreditIds(storage));
 storage.bankIds=[...ids];
 storage.bankCreditIds=ids.filter(id=>accounts.some(a=>a.id===id&&a.creditLimit>0)||(!accounts.some(a=>a.id===id)&&priorCredit.has(id)));
 delete storage.bankId;delete storage.bankCreditConfirmed;
}
// Current bank balances must never be written into a historical or planning date.
export function bankRefreshAllowed(workingDay,today,startedDay){return workingDay===today&&today===startedDay;}
export function applyBankBalances(storages,balances,accounts){
 let changed=false;const errors=[];
 for(const s of storages){
  const ids=storageBankIds(s);if(!ids.length)continue;
  const chosen=ids.map(id=>accounts.find(a=>a.id===id&&a.currencyCode===980));
  // Never overwrite a complete total with a partial sum if any source is missing.
  if(ids.length>MAX_BANK_SOURCES||new Set(ids).size!==ids.length||chosen.some(a=>!a)){errors.push('Monobank: не найдены все источники для '+s.name);continue}
  const confirmed=new Set(storageCreditIds(s));
  if(chosen.some(a=>a.creditLimit>0&&!confirmed.has(a.id))){errors.push('Monobank: сверка кредитного лимита для '+s.name);continue}
  const total=chosen.reduce((sum,a)=>sum+a.balance,0);
  if(!Number.isSafeInteger(total)){errors.push('Monobank: некорректная сумма для '+s.name);continue}
  if(balances[s.id]!==total){balances[s.id]=total;changed=true}
 }
 return {changed,errors};
}
// The ledger uses hundredths for all currencies. Map actual bank minor
// units exactly, never round unsupported fractional amounts or cross currencies.
function jarLedgerAmount(j,currency){
 if(!Object.hasOwn(ISO_CODES,currency)||j?.type!=='jar'||j.currencyCode!==ISO_CODES[currency]||!Number.isSafeInteger(j.balance)||j.balance<0)return null;
 const places=new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits;
 const amount=j.balance*10**(2-places);
 return Number.isSafeInteger(amount)?amount:null;
}
export function selectableSavingJars(accounts,currency){
 return accounts.flatMap(j=>{const amount=jarLedgerAmount(j,currency);return amount===null?[]:[{...j,amount}]});
}
export function savingJarId(entry){
 return typeof entry?.bankJarId==='string'&&entry.bankJarId?entry.bankJarId:'';
}
export function hasSavingJarLinks(savings){
 return savings.some(b=>b.entries.some(e=>savingJarId(e)));
}
export function savingJarUses(state,jarId,blockId='',entryId=''){
 if(!jarId)return [];
 const storages=state.storages.filter(s=>storageBankIds(s).includes(jarId)).map(s=>({type:'storage',name:s.name}));
 const savings=state.savings.flatMap(b=>b.entries.filter(e=>savingJarId(e)===jarId&&!(b.id===blockId&&e.id===entryId)).map(e=>({type:'saving',name:e.name})));
 return [...storages,...savings];
}
function savingJarTarget(s,blockId,entryId){
 const block=s.savings.find(b=>b.id===blockId),entry=block?.entries.find(e=>e.id===entryId);
 if(!entry)throw Error('Накопление не найдено. Откройте список заново.');
 return {block,entry};
}
// Explicit confirmation covers the exact amounts shown to the user and any
// duplicate link. No bank writes are involved in this operation.
export function setSavingJarLink(s,blockId,entryId,jarId,accounts,{expectedAmount,expectedBankAmount,confirmed=false,duplicateConfirmed=false}={}){
 const {block,entry}=savingJarTarget(s,blockId,entryId),jar=selectableSavingJars(accounts,block.currency).find(a=>a.id===jarId);
 if(!jar)throw Error('Выберите доступную банку в валюте накопления');
 if(entry.amount!==expectedAmount||jar.amount!==expectedBankAmount)throw Error('Суммы изменились. Подтвердите привязку заново.');
 if(entry.amount!==jar.amount&&!confirmed)throw Error('Подтвердите замену суммы накопления');
 if(savingJarUses(s,jarId,blockId,entryId).length&&!duplicateConfirmed)throw Error('Подтвердите повторную привязку');
 entry.bankJarId=jarId;entry.amount=jar.amount;
}
export function unlinkSavingJar(s,blockId,entryId){
 const {entry}=savingJarTarget(s,blockId,entryId);delete entry.bankJarId;
}
export function clearSavingJarLinks(savings){
 for(const b of savings)for(const e of b.entries)delete e.bankJarId;
}
export function applySavingJarBalances(savings,accounts){
 let changed=false;const errors=[];
 for(const block of savings)for(const entry of block.entries){
  const id=savingJarId(entry);if(!id)continue;
  const jar=accounts.find(a=>a.id===id),amount=jarLedgerAmount(jar,block.currency);
  if(amount===null){errors.push('Monobank: банка недоступна для «'+entry.name+'»');continue}
  if(entry.amount!==amount){entry.amount=amount;changed=true}
 }
 return {changed,errors};
}
export class MonoClient{
 constructor(fetcher=globalThis.fetch.bind(globalThis),now=Date.now){this.fetcher=fetcher;this.now=now;this.clear()}
 clear(){this.token=null;this.at=null;this.accounts=null;this.inFlight=null;this.generation=(this.generation||0)+1}
 async balance(token){
  if(typeof token!=='string'||!token||token.length>512||/\s/.test(token))throw Error('Некорректный токен Monobank');
  if(token!==this.token){this.clear();this.token=token}
  if(this.inFlight)return this.inFlight.then(r=>({...r,cached:true}));
  if(this.at!==null&&this.now()-this.at<WAIT_MS){
   if(this.accounts)return {accounts:this.accounts,cached:true};
   throw Error('Monobank: повторите через минуту');
  }
  const generation=this.generation;this.at=this.now();this.accounts=null;
  this.inFlight=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
   try{
    const r=await this.fetcher(MONO_URL,{method:'GET',headers:{'X-Token':token},redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});
    if(r.status===401||r.status===403)throw Error('Monobank: токен недействителен');
    if(r.status===429)throw Error('Monobank: повторите через минуту');
    if(!r.ok)throw Error('Monobank: HTTP '+r.status);
    const accounts=normalizeAccounts(await r.json());
    if(this.generation!==generation)throw Error('Подключение Monobank изменилось');
    this.accounts=accounts;return {accounts,cached:false};
   }catch(e){if(e instanceof TypeError||e.name==='AbortError')throw Error('Monobank: нет связи');throw e}
   finally{clearTimeout(timer);if(this.generation===generation)this.inFlight=null}
  })();
  return this.inFlight;
 }
}
