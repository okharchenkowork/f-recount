import {uid,validate} from './finance.js';
const allowed=/^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/;
export function checkEndpoint(url){const v=String(url).trim();if(!allowed.test(v))throw Error('Нужен адрес развёрнутого Google Apps Script, оканчивающийся на /exec');return v}
const errors={UNAUTHORIZED:'Неверный ключ доступа к Google',CONFLICT:'Изменения на другом устройстве',SERVER_ERROR:'Ошибка личного скрипта',SETUP_REQUIRED:'Сначала запустите setupFinance в редакторе',MONO_NOT_CONNECTED:'Подключите Monobank',MONO_RATE_LIMIT:'Monobank: повторите через минуту',MONO_TOKEN_INVALID:'Токен Monobank недействителен',MONO_UNAVAILABLE:'Monobank не отвечает',BUSY:'Скрипт занят, повторите позже',DATABASE_TOO_LARGE:'Лимит размера базы'};
export async function callBridge(config,action,fields={}){
 const url=checkEndpoint(config.url);if(!config.key||config.key.length<32)throw Error('Введите ключ доступа к личному скрипту');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const response=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({key:config.key,action,...fields}),redirect:'follow',credentials:'omit',cache:'no-store',signal:controller.signal});if(!response.ok)throw Error(`Google: HTTP ${response.status}`);let data;try{data=await response.json()}catch{throw Error('Скрипт не вернул JSON. Проверьте разрешения и URL /exec.')}if(!data.ok){if(data.error==='CONFLICT')return data;throw Error(errors[data.error]||'Ошибка скрипта')}return data}finally{clearTimeout(timer)}
}
// Persist an in-flight request before transmitting; retry one id, and CAS protects independent edits.
export function makeRequest(state,baseRevision,id=uid()){return {requestId:id,baseRevision,state:structuredClone(validate(state))}}
export function syncDecision(local,remote,dirty,revision){if(remote.revision===revision)return dirty?'push':'same';if(dirty)return 'conflict';return 'pull'}
