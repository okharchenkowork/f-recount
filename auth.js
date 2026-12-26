// Only a short-lived Google access token is returned to the browser (memory).
// The refresh token and the Google OAuth client secret stay on the Worker.
export class ServerAuth {
 constructor(tg,fetcher=globalThis.fetch.bind(globalThis)){this.tg=tg;this.fetcher=fetcher}
 async request(path,data={}){
  let r;
  try{r=await this.fetcher('/api/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,...(this.tg?.initData?{initData:this.tg.initData}:{})})})}
  catch{throw Error('Нет связи с сервером авторизации. Данные сохранены на устройстве.')}
  let j;try{j=await r.json()}catch{throw Error('Сервер авторизации пока недоступен.')}
  if(!r.ok){const map={google_reconnect:'Разрешение Google истекло или отозвано. Подключите Google снова.',telegram_auth:'Откройте приложение заново из Telegram.',server_not_configured:'Сервер авторизации ещё не настроен.',account_mismatch:'Выбран другой Google-аккаунт.',flow_expired:'Время входа истекло. Начните подключение заново.',scope_error:'Google не предоставил требуемый доступ к файлам приложения.'};const e=new Error(map[j.error]||'Авторизация временно недоступна. Код: '+String(j.error||r.status));e.code=j.error;throw e}
  return j;
 }
 session(expectedAccount){return this.request('session',{expectedAccount})}
 connect(){return this.request('connect')}
 confirm(accountId,expectedAccount){return this.request('confirm',{accountId,expectedAccount})}
 disconnect(){return this.request('disconnect')}
 cancel(){return this.request('cancel')}
}
