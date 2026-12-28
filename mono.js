// Only the documented personal client-info endpoint. No payments or statements.
export const MONO_URL='https://api.monobank.ua/personal/client-info';
const WAIT_MS=60000;
const allowedTypes={black:'Чёрная карта',white:'Белая карта'};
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
 // Keep low/empty UAH jars internally so existing bindings still refresh.
 for(const j of Array.isArray(raw.jars)?raw.jars:[]){
  if(j?.currencyCode!==980||typeof j.id!=='string'||!j.id||ids.has(j.id)||!Number.isSafeInteger(j.balance)||j.balance<0)continue;
  ids.add(j.id);
  const title=typeof j.title==='string'?j.title.trim():'';
  rows.push({id:j.id,name:'Банка'+(title?' · '+title:''),type:'jar',currencyCode:980,balance:j.balance,creditLimit:0});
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
