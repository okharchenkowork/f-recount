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
 return rows;
}
export function monoMenuMode(googleReady,connected,showMapping){
 return !googleReady?'google':!connected?'connect':showMapping?'mapping':'connected';
}
export function validateCardMapping(ids,accounts){
 const selected=ids.filter(Boolean);
 const types=selected.map(id=>accounts.find(a=>a.id===id)?.type);
 if(types.some(t=>!['white','black'].includes(t)))throw Error('Выберите гривневую белую или чёрную карту');
 if(new Set(selected).size!==selected.length||new Set(types).size!==types.length)throw Error('Можно привязать не более одной карты каждого типа');
 return true;
}
// Current bank balances must never be written into a historical or planning date.
export function bankRefreshAllowed(workingDay,today,startedDay){return workingDay===today&&today===startedDay;}
export function applyBankBalances(storages,balances,accounts){
 let changed=false;const errors=[];
 for(const s of storages){
  if(!s.bankId)continue;
  const a=accounts.find(a=>a.id===s.bankId&&a.currencyCode===980);
  if(!a){errors.push('Monobank: не найден '+s.name);continue}
  if(a.creditLimit>0&&!s.bankCreditConfirmed){errors.push('Monobank: сверка кредитного лимита для '+s.name);continue}
  if(balances[s.id]!==a.balance){balances[s.id]=a.balance;changed=true}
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
