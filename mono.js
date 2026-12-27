// Only the documented personal client-info endpoint. No payments or statements.
export const MONO_URL='https://api.monobank.ua/personal/client-info';
const WAIT_MS=60000;
const allowedTypes={black:'Чёрная',white:'Белая',platinum:'Platinum',iron:'Iron',fop:'ФОП',yellow:'Жёлтая',eAid:'єПідтримка'};
export function normalizeAccounts(raw){
 if(!Array.isArray(raw?.accounts)||!Array.isArray(raw?.jars))throw Error('Monobank вернул неожиданный формат');
 const rows=[],ids=new Set();
 for(const [list,jar] of [[raw.accounts,false],[raw.jars,true]]){
  for(const a of list){
   if(typeof a?.id!=='string'||!a.id||ids.has(a.id)||!Number.isSafeInteger(a.balance)||!Number.isSafeInteger(a.currencyCode))continue;
   const credit=jar?0:a.creditLimit;
   if(!Number.isSafeInteger(credit)||credit<0||!Number.isSafeInteger(a.balance-credit))continue;
   ids.add(a.id);
   const end=String(a.maskedPan?.[0]||'').replace(/\D/g,'').slice(-4);
   const name=jar?String(a.title||'Банка').slice(0,100):(allowedTypes[a.type]||'Счёт')+(end?' • '+end:'');
   rows.push({id:a.id,name,currencyCode:a.currencyCode,balance:a.balance-credit,creditLimit:credit});
  }
 }
 return rows;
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
