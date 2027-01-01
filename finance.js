// All persisted accounting amounts use integer minor units (UAH kopiykas).
export const SCHEMA=1;
// Presentation preference only. Preserve older snapshots: true meant all
// currencies; missing/false meant none. Currency roles follow settings.
export const CENTS_MODES=Object.freeze(['none','all','primary','secondary']);
export function centsMode(settings){
 const value=settings.showCents;
 return value===true?'all':value==='primary'||value==='secondary'||value==='all'?value:'none';
}
export function showCurrencyCents(settings,code){
 const mode=centsMode(settings);
 return mode==='all'||(mode==='primary'||mode==='secondary')&&settings[mode]===code;
}
export function setCentsMode(settings,mode){
 if(!CENTS_MODES.includes(mode))throw Error('Выберите режим отображения копеек');
 if(mode==='none')delete settings.showCents;
 else settings.showCents=mode==='all'?true:mode;
}

export const GROUPS=['Необходимое','Желания','Накопления'];
export const uid=()=>globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const minor=v=>{const n=Number(String(v).replace(/\s/g,'').replace(',','.'));if(!Number.isFinite(n)||Math.abs(n)>1e11)throw Error('Некорректная сумма');return Math.round(n*100)};
// Custom number pad accepts addition, not decimal separator entry. A saved
// amount can already contain cents; never round or discard these when adding.
export function keypadTotal(value){
 const v=String(value).trim();
 if(!/^-?\d+(?:[.,]\d{0,2})?(?:\+\d+)*\+?$/.test(v))throw Error('Некорректная сумма');
 let sum=0;
 for(const part of v.replace(/\+$/,'').split('+')){
  sum+=minor(part);
  if(!Number.isSafeInteger(sum)||Math.abs(sum)>1e13)throw Error('Некорректная сумма');
 }
 return sum;
}
export function keypadNext(value,digit){
 const v=String(value);
 if(digit==='⌫'){const next=v.slice(0,-1);return next&&next!=='-'?next:'0'}
 if(digit==='+'){
  if(v.endsWith('+')||v.length>=39)return v;
  try{keypadTotal(v);return v+'+'}catch{return v}
 }
 if(!/^\d$/.test(digit)||v.length>=40)return v;
 const next=v==='0'?digit:v.endsWith('+0')?v.slice(0,-1)+digit:v+digit;
 try{keypadTotal(next);return next}catch{return v}
}
export const localDay=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const monthOf=date=>date.slice(0,7);
export const daysInMonth=month=>{const [y,m]=month.split('-').map(Number);return new Date(y,m,0).getDate()};
export const DEFAULT_INCOME_RECIPIENTS=['Я','Получатель 2','Получатель 3'];
export function incomeRecipients(s){
 return Array.isArray(s.settings.incomeRecipients)?s.settings.incomeRecipients:['Я','Катя','Прочее'];
}
// Keep every recorded source available to old and new profiles. Editing this
// global catalogue never deletes a financial operation.
const incomeSource=x=>x.source||'Прочее';
export function recipientNames(s){
 const names=[...new Set([...incomeRecipients(s),...Object.values(s.months).flatMap(m=>m.income.map(incomeSource))])];
 return names.length?names:['Получатель 1'];
}
export function recipientInUse(s,name){
 return Object.values(s.months).some(m=>m.income.some(x=>incomeSource(x)===name));
}
export function updateIncomeRecipients(s,rows){
 const existing=recipientNames(s),names=rows.map(r=>String(r.name??'').trim());
 if(!names.length||names.some(n=>!n))throw Error('Укажите хотя бы одного получателя и заполните названия');
 if(new Set(names).size!==names.length)throw Error('Названия получателей не должны повторяться');
 const originals=rows.filter(r=>r.original!=null).map(r=>r.original);
 if(new Set(originals).size!==originals.length||originals.some(n=>!existing.includes(n)))throw Error('Список получателей изменился. Откройте настройки заново');
 for(const n of existing)if(!originals.includes(n)&&recipientInUse(s,n))throw Error('У получателя «'+n+'» есть поступления. Сначала измените получателя в этих операциях');
 const renames=new Map(rows.flatMap((r,i)=>r.original!=null&&r.original!==names[i]?[[r.original,names[i]]]:[]));
 // One pass on original source names also supports swapping two names without
 // merging their operations or changing any amount/date/received flag.
 for(const m of Object.values(s.months))for(const x of m.income){
  const replacement=renames.get(incomeSource(x));if(replacement!==undefined)x.source=replacement;
 }
 s.settings.incomeRecipients=names;return names;
}
// The legacy seed is used only for compatibility with pre-existing profiles
// and the pristine-local-database check. New profiles always use the neutral seed.
export function initialState(date=localDay(),legacy=false) {
 const cat=(id,name,group,section='',extra={})=>({id,name,group,section,spent:0,budget:0,target:extra.food?0:null,details:[],...extra});
 const cats=legacy
  ? [cat('food','Продукты',0,'',{food:{daily:0,people:2,extra:0,period:3}}),...['Жильё','Телефоны','iCloud','Duolingo','Spotify','Интернет','Проезд'].map((n,i)=>cat('u'+i,n,0,'Коммунальные / подписки')),...['Мелкие расходы','Я','Катя'].map((n,i)=>cat('h'+i,n,0,'Уход / гигиена')),...['Мелкие расходы','Ребёнок','Одежда','Здоровье','Подарки'].map((n,i)=>cat('n'+i,n,0,'Другое необходимое')),cat('w0','Без категории',1),cat('s0','Без категории',2)]
  : [cat('food','Продукты',0,'',{food:{daily:0,people:0,extra:0,period:0}}),
     ...['Квартира','Телефоны','iCloud','Spotify','Интернет'].map((n,i)=>cat('u'+i,n,0,'Коммуналка и подписки')),
     cat('h0','Стрижка',0,'Уход и гигиена'),cat('h1','Другое',0,'Уход и гигиена',{expenseMode:'detailed'}),
     cat('n0','Одежда',0,'Другое необходимое'),cat('n1','Здоровье',0,'Другое необходимое'),cat('n2','Мелкие расходы',0,'Другое необходимое',{expenseMode:'detailed'}),
     cat('w0','Без категории',1),cat('s0','Без категории',2)];
 // New profiles start with editable names but no financial data or operations.
 const state={schema:SCHEMA,settings:{primary:'UAH',secondary:'USD',workingDate:null,...(legacy?{}:{incomeRecipients:[...DEFAULT_INCOME_RECIPIENTS]})},storages:[{id:'black',name:'Чёрная',bankId:null},{id:'white',name:'Белая',bankId:null},{id:'cash',name:'Наличные',bankId:null}],buffer:{amount:0,separate:false},savings:[],months:{},rates:{date:null,values:{UAH:1}},lastRefresh:null,created:date};
 state.months[monthOf(date)]={balances:{black:0,white:0,cash:0},income:[],cats,allocations:[]};return state;
}
export const dayOf=s=>s.settings.workingDate||localDay();
// Explicit reset is a new ledger revision, not a new account. Keep display
// preferences and rates, and never copy the example categories back in.
const emptyMonth=storages=>({balances:Object.fromEntries(storages.map(x=>[x.id,0])),income:[],cats:[],allocations:[]});
export function resetFinancialData(s,date=dayOf(s)){
 validate(s);
 const storages=s.storages.map((x,i)=>({id:x.id,name:'Место '+(i+1),bankId:null}));
 return {schema:SCHEMA,settings:{...structuredClone(s.settings),incomeRecipients:['Получатель 1'],emptyStarter:true},
  storages,buffer:{amount:0,separate:false},savings:[],months:{[monthOf(date)]:emptyMonth(storages)},
  rates:structuredClone(s.rates),lastRefresh:null,created:date};
}

// A zero *entered* overall plan makes an ordinary category temporary.
// Unconfigured starter/new categories have null, not an entered zero; dynamic
// categories calculate their own overall plan and retain their daily settings.
// Never discard existing detail records or allocations during conversion.
export function normalizeTemporaryCategory(c){
 if(c.food){delete c.temporary;return c}
 if(c.target===0||c.temporary===true&&c.target==null){
  c.target=0;c.temporary=true;c.expenseMode='general';
 }else if(c.temporary===true)delete c.temporary;
 return c;
}
function normalizeTemporaryMonth(m){for(const c of m.cats)normalizeTemporaryCategory(c);return m}
export function month(s,date=dayOf(s)){
 const key=monthOf(date);if(s.months[key])return normalizeTemporaryMonth(s.months[key]);
 const previous=Object.keys(s.months).sort().filter(k=>k<key).at(-1);const source=previous?s.months[previous]:s.settings.emptyStarter===true?emptyMonth(s.storages):initialState(date,!Array.isArray(s.settings.incomeRecipients)).months[key];
 // Recurring income and category accounting carry forward independently.
 // Actual expenses and receipt flags remain until the user explicitly resets
 // the open month. Preserve existing recurrence and balance rules.
 s.months[key]={balances:Object.fromEntries(s.storages.map(x=>[x.id,0])),income:source.income.filter(x=>x.recurring).map(x=>({...structuredClone(x),id:uid(),date:`${key}-${String(Math.min(Number(x.date.slice(-2)),daysInMonth(key))).padStart(2,'0')}`})),cats:structuredClone(source.cats),...(Array.isArray(source.categoryFolders)?{categoryFolders:structuredClone(source.categoryFolders)}:{}),...(source.categoryRootOrder?{categoryRootOrder:structuredClone(source.categoryRootOrder)}:{}),allocations:structuredClone(source.allocations||[])};
 const next=normalizeTemporaryMonth(s.months[key]),temporaryIds=new Set(next.cats.filter(c=>c.temporary===true).map(c=>c.id));
 if(temporaryIds.size){ensureFolderCatalogue(next);next.cats=next.cats.filter(c=>!temporaryIds.has(c.id));next.allocations=next.allocations.map(a=>({...a,entries:a.entries.filter(e=>!temporaryIds.has(e.categoryId))})).filter(a=>a.entries.length);pruneCategoryOrder(next,temporaryIds)}
 for(const c of next.cats)delete c.swipeClose;
 return next;
}
// Reset only the selected month, never any earlier or later ledger. Keep
// planned income, budgets, dynamic settings, balances and account bindings.
export function resetMonthAccounting(s,date=dayOf(s)){
 validate(s);
 const next=structuredClone(s),m=month(next,date);
 for(const entry of m.income)entry.received=false;
 const temporaryIds=new Set(m.cats.filter(c=>c.temporary===true).map(c=>c.id));
 if(temporaryIds.size){ensureFolderCatalogue(m);m.cats=m.cats.filter(c=>!temporaryIds.has(c.id));pruneCategoryOrder(m,temporaryIds)}
 for(const category of m.cats){category.spent=0;category.details=[];delete category.swipeClose}
 m.allocations=[];
 return next;
}
// Legacy databases used section names directly. Keep them as stable membership
// references while adding an explicit, ordered catalogue (including empty groups).
export function categoryFolders(m,group){
 const names=(m.categoryFolders||[]).filter(x=>x.group===group).map(x=>x.name);
 return [...new Set([...names,...m.cats.filter(x=>x.group===group).map(x=>x.section).filter(Boolean)])]
}
// Root order interleaves standalone categories and folders. Keep legacy
// placement until a user explicitly edits it, including previously empty folders.
const categoryRootId=id=>'c:'+id,folderRootId=name=>'f:'+name;
export function categoryRootItems(m,group){
 const rows=m.cats.filter(x=>x.group===group),folders=categoryFolders(m,group);
 const present=folders.filter(name=>rows.some(x=>x.section===name)),seen=new Set(),fallback=[];
 let next=0;
 for(const x of rows){
  if(!x.section)fallback.push(categoryRootId(x.id));
  else if(!seen.has(x.section)){seen.add(x.section);fallback.push(folderRootId(present[next++]))}
 }
 for(const name of folders)if(!present.includes(name))fallback.push(folderRootId(name));
 const available=new Set(fallback),saved=m.categoryRootOrder?.[group];
 return [...new Set([...(Array.isArray(saved)?saved.filter(id=>available.has(id)):[]),...fallback])];
}
function saveCategoryRoot(m,group,order){
 m.categoryRootOrder={...(m.categoryRootOrder||{}),[group]:order};
}
export function reorderCategoryLevel(m,group,folder,order){
 const current=folder===null?categoryRootItems(m,group):m.cats.filter(x=>x.group===group&&x.section===folder).map(x=>x.id);
 if(folder!==null&&!categoryFolders(m,group).includes(folder))throw Error('Папка не найдена');
 if(order.length!==current.length||new Set(order).size!==current.length||order.some(id=>!current.includes(id)))throw Error('Список изменился. Откройте редактор снова.');
 if(folder===null){saveCategoryRoot(m,group,[...order]);return}
 const map=new Map(m.cats.filter(x=>x.group===group&&x.section===folder).map(x=>[x.id,x]));
 let i=0;m.cats=m.cats.map(x=>map.has(x.id)?map.get(order[i++]):x);
}
function ensureFolderCatalogue(m){
 m.categoryFolders=GROUPS.flatMap((_,group)=>categoryFolders(m,group).map(name=>({group,name})));
}
function pruneCategoryOrder(m,ids){
 if(m.categoryRootOrder)for(const group of Object.keys(m.categoryRootOrder))m.categoryRootOrder[group]=m.categoryRootOrder[group].filter(id=>!id.startsWith('c:')||!ids.has(id.slice(2)));
}
export function addTemporaryCategory(m,{group,folder,name,budget}){
 name=String(name??'').trim();
 if(!name)throw Error('Укажите название');
 if(!Number.isSafeInteger(budget)||budget<0)throw Error('Проверьте сумму плана');
 if(!folder||!categoryFolders(m,group).includes(folder))throw Error('Папка не найдена');
 ensureFolderCatalogue(m);
 const c={id:uid(),name,group,section:folder,spent:0,budget,target:0,details:[],expenseMode:'general',temporary:true};
 m.cats.push(c);return c;
}
export function updateCategoryFolder(m,group,oldName,newName){
 newName=newName.trim();
 if(!newName)throw Error('Укажите название группы');
 const names=categoryFolders(m,group);
 if(newName!==oldName&&names.includes(newName))throw Error('Такая группа уже существует');
 if(oldName&&!names.includes(oldName))throw Error('Группа не найдена');
 const root=categoryRootItems(m,group);
 ensureFolderCatalogue(m);
 if(oldName){m.categoryFolders.find(x=>x.group===group&&x.name===oldName).name=newName;for(const x of m.cats)if(x.group===group&&x.section===oldName)x.section=newName}
 else m.categoryFolders.push({group,name:newName});
 saveCategoryRoot(m,group,oldName?root.map(id=>id===folderRootId(oldName)?folderRootId(newName):id):[...root,folderRootId(newName)]);
}
export function removeCategoryFolder(m,group,name){
 const root=categoryRootItems(m,group),children=m.cats.filter(x=>x.group===group&&x.section===name).map(x=>categoryRootId(x.id));
 ensureFolderCatalogue(m);
 m.categoryFolders=m.categoryFolders.filter(x=>x.group!==group||x.name!==name);
 for(const x of m.cats)if(x.group===group&&x.section===name)x.section='';
 saveCategoryRoot(m,group,root.flatMap(id=>id===folderRootId(name)?children:[id]));
}
export function assignCategoryFolder(m,x,name){
 if(name&&!categoryFolders(m,x.group).includes(name))throw Error('Группа не найдена');
 const previous=x.section||'',root=categoryRootItems(m,x.group);
 ensureFolderCatalogue(m);
 x.section=name;
 if(previous!==name){
  saveCategoryRoot(m,x.group,name?root.filter(id=>id!==categoryRootId(x.id)):[...root.filter(id=>id!==categoryRootId(x.id)),categoryRootId(x.id)]);
  // A category assigned to a different folder becomes its last member.
  if(name){m.cats=m.cats.filter(c=>c!==x);m.cats.push(x)}
 }else saveCategoryRoot(m,x.group,root);
}
export function reorderCategoryItems(m,group,kind,order){
 if(kind==='folders')ensureFolderCatalogue(m);
 const list=kind==='folders'?m.categoryFolders:m.cats,field=kind==='folders'?'name':'id';
 const subset=list.filter(x=>x.group===group),map=new Map(subset.map(x=>[x[field],x]));
 if(order.length!==subset.length||new Set(order).size!==subset.length||order.some(id=>!map.has(id)))throw Error('Список изменился. Откройте редактор снова.');
 let i=0;const sorted=list.map(x=>x.group===group?map.get(order[i++]):x);
 if(kind==='folders')m.categoryFolders=sorted;else m.cats=sorted;
}
// Switching type preserves the current monthly amount and all expense records.
// The existing daily formula remains the dynamic implementation.
export function setCategoryKind(c,kind,mode,key){
 if(c.temporary===true){if(kind!=='ordinary'||mode!=='general')throw Error('Временная категория поддерживает только общий расход');return}
 if((!!c.food)!==(kind==='dynamic')||(!c.food&&c.expenseMode!==mode))delete c.swipeClose;
 if(kind==='dynamic'&&!c.food){
  const monthly=budgetFor(c,key);
  c.food=structuredClone(c.foodPreset||{daily:0,people:1,extra:0,period:3});
  if(budgetFor(c,key)!==monthly)setCategoryPlans(c,monthly,c.target??0,key);
 }else if(kind==='ordinary'&&c.food){
  c.budget=budgetFor(c,key);c.foodPreset=structuredClone(c.food);delete c.food;
 }
 if(!c.food)c.expenseMode=mode==='detailed'?'detailed':'general';else delete c.expenseMode;
 normalizeTemporaryCategory(c);
}
// The forecast horizon is a calendar date relative to the selected working day.
export function categoryForecastDate(c,date){
 const days=c.food?.period;
 if(!Number.isInteger(days)||days<1||days>31)return null;
 const end=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(end.getTime()))return null;
 end.setUTCDate(end.getUTCDate()+days);
 return end.toISOString().slice(0,10);
}
export function dynamicBase(c,key){return c.food.daily*c.food.people*daysInMonth(key)}
export function budgetFor(c,key){return c.food?dynamicBase(c,key)+c.food.extra:c.budget}
// Dynamic overall plan is the recurring daily norm, excluding the one-off extra.
export function targetFor(c,key){return c.food?dynamicBase(c,key):(c.temporary===true?0:(c.target??0))}
// A dynamic category has one visible spending total. Keep older detailed records
// and allocations intact while editing the aggregate.
export function setDynamicSpent(c,total){
 if(!c.food||!Number.isSafeInteger(total)||total<0)throw Error('Проверьте сумму расходов');
 const historical=c.details.reduce((a,x)=>a+x.amount,0);
 if(total<historical)throw Error('Сумма меньше ранее записанных расходов. Для их изменения временно выберите обычную категорию.');
 setCategorySpent(c,total-historical);
}

// Both plans are stored in minor units. Food keeps its existing daily formula.
export function setCategoryPlans(c,monthly,target,key){
 const keepUnset=target===null&&!c.food&&c.target==null&&c.temporary!==true;
 if(!Number.isSafeInteger(monthly)||monthly<0||(!keepUnset&&(!Number.isSafeInteger(target)||target<0)))throw Error('Проверьте суммы планов');
 if(c.swipeClose&&monthly!==budgetFor(c,key))delete c.swipeClose;
 if(c.food){
  if(monthly!==budgetFor(c,key)){
   const units=c.food.people*daysInMonth(key);
   if(!Number.isSafeInteger(units)||units<=0)throw Error('Проверьте количество человек');
   const extra=Math.max(0,Math.min(c.food.extra,monthly));
   const daily=Math.floor((monthly-extra)/units);
   c.food={...c.food,daily,extra:monthly-daily*units};
  }
 }else c.budget=monthly;
 c.target=target;
 normalizeTemporaryCategory(c);
}
export const spentFor=c=>c.spent+c.details.reduce((a,b)=>a+b.amount,0);
// Show the next N days' daily norm plus the current month's accrued daily
// allowance through the selected working day, less actual expenses. The
// horizon can cross a month boundary, but the ledger and monthly plans stay
// untouched. The one-off monthly extra is not part of the daily pace.
export function dynamicPeriod(c,date){
 const end=categoryForecastDate(c,date);
 if(!end)return null;
 const day=Number(date.slice(-2)),daily=c.food.daily*c.food.people;
 const norm=daily*c.food.period,accrued=daily*day,spent=spentFor(c);
 const carry=accrued-spent,remaining=norm+carry;
 if(!Number.isInteger(day)||day<1||day>daysInMonth(monthOf(date))||
    ![daily,norm,accrued,spent,carry,remaining].every(Number.isSafeInteger)||
    daily<0||spent<0)return null;
 return {end,norm,carry,remaining};
}

// Closing a budget records only the outstanding amount in manual expenses.
// It never overwrites detailed expenses or reduces already recorded spending.
export function setCategorySpent(c,value){
 if(!Number.isSafeInteger(value)||value<0)throw Error('Проверьте сумму расходов');
 if(c.spent!==value)delete c.swipeClose;
 c.spent=value;
}
export function canUndoCategoryClose(c,key){
 const u=c.swipeClose;
 return !!u&&[u.before,u.after,u.total,u.budget].every(Number.isSafeInteger)&&u.before>=0&&u.after>u.before&&c.spent===u.after&&spentFor(c)===u.total&&budgetFor(c,key)===u.budget;
}
export function undoCategoryClose(c,key){
 if(!canUndoCategoryClose(c,key))throw Error('Расход изменился. Отмена недоступна.');
 const amount=c.swipeClose.after-c.swipeClose.before;
 c.spent=c.swipeClose.before;delete c.swipeClose;return amount;
}
export function closeCategoryBudget(c,key){
 const remaining=budgetFor(c,key)-spentFor(c);
 if(!Number.isSafeInteger(remaining)||!Number.isSafeInteger(c.spent))throw Error('Проверьте суммы категории');
 if(remaining<=0)return 0;
 const before=c.spent;
 c.spent+=remaining;
 c.swipeClose={before,after:c.spent,total:spentFor(c),budget:budgetFor(c,key)};
 return remaining;
}

export function calculate(s,date=dayOf(s)){
 const key=monthOf(date),m=month(s,date),planned=m.income.reduce((a,x)=>a+x.amount,0),received=m.income.filter(x=>x.received).reduce((a,x)=>a+x.amount,0);
 const groups=GROUPS.map((name,id)=>{const list=m.cats.filter(x=>x.group===id);return {id,name,spent:list.reduce((a,x)=>a+spentFor(x),0),total:list.reduce((a,x)=>a+budgetFor(x,key),0),target:list.reduce((a,x)=>a+targetFor(x,key),0)}});
 // C15 in the sheet is residual plan, not a separately assigned target.
 groups[2].total=planned-groups[0].total-groups[1].total;
 for(const g of groups){g.left=g.total-g.spent;g.percent=planned?g.total/planned*100:null;g.planDifference=g.target-g.total}
 const expenses=groups.reduce((a,x)=>a+x.spent,0),fact=s.storages.reduce((a,x)=>a+(m.balances[x.id]||0),0)+(s.buffer.separate?s.buffer.amount:0),expected=received+s.buffer.amount-expenses;
 return {key,m,planned,received,remainingIncome:planned-received,expenses,fact,expected,difference:fact-expected,groups,monthEndWithBuffer:groups[2].left+s.buffer.amount,monthEndOutsideBuffer:groups[2].left};
}
export function incomeGroups(list,by='source') {const map=new Map();for(const x of list){const k=x[by]||'Прочее';const a=map.get(k)||{name:k,total:0,received:0,rows:[]};a.total+=x.amount;if(x.received)a.received+=x.amount;a.rows.push(x);map.set(k,a)}return [...map.values()].map(x=>({...x,left:x.total-x.received}));}
export function distribute(s,entries,expectedDifference,date=dayOf(s)) {
 const c=calculate(s,date);if(c.difference!==expectedDifference)throw Error('Разница изменилась. Проверьте распределение заново.');if(expectedDifference>=0)throw Error('Распределение применяется к неучтённому расходу.');
 const total=entries.reduce((a,x)=>a+x.amount,0);if(!Number.isSafeInteger(total)||total<=0||total>-expectedDifference)throw Error('Сумма распределения должна быть не больше расхода.');if(entries.some(e=>!Number.isSafeInteger(e.amount)||e.amount<=0||!c.m.cats.some(x=>x.id===e.categoryId)))throw Error('Проверьте суммы и категории.');
 const id=uid();for(const x of entries){const item=c.m.cats.find(y=>y.id===x.categoryId);delete item.swipeClose;item.details.push({id:uid(),date,amount:x.amount,note:'Сверка баланса',allocationId:id});}c.m.allocations.push({id,date,base:expectedDifference,entries:structuredClone(entries)});return calculate(s,date).difference;
}
// Delete one detailed expense and, if it participates in a balance allocation,
 // keep the remaining allocation entries consistent with the ledger.
export function removeCategoryDetail(m,categoryId,entryId){
 const c=m.cats.find(x=>x.id===categoryId),index=c?.details.findIndex(d=>d.id===entryId)??-1;
 if(index<0)throw Error('Расход не найден');
 const d=c.details[index];
 if(d.allocationId){
  const allocation=m.allocations.find(a=>a.id===d.allocationId);
  if(allocation){
   const i=allocation.entries.findIndex(e=>e.categoryId===categoryId&&e.amount===d.amount);
   if(i<0)throw Error('Не удалось сопоставить расход с распределением разницы');
   allocation.entries.splice(i,1);
   if(!allocation.entries.length)m.allocations=m.allocations.filter(a=>a!==allocation);
  }
 }
 delete c.swipeClose;c.details.splice(index,1);
 return d.amount;
}
export function undoAllocation(s,date=dayOf(s)){const m=month(s,date),a=m.allocations.pop();if(!a)return false;for(const c of m.cats){if(c.details.some(x=>x.allocationId===a.id))delete c.swipeClose;c.details=c.details.filter(x=>x.allocationId!==a.id)}return true}
export function moneyIn(value,from,to,rates){if(from===to)return value/100;const a=rates.values[from],b=rates.values[to];return a>0&&b>0?value/100*a/b:null;}
// Savings entries retain their original block and entry identities. Grouping is
// a presentation only, including legacy currencies and duplicate blocks.
export function savingsCurrencies(s){
 return [...new Set([s.settings.primary,s.settings.secondary].filter(c=>typeof c==='string'&&/^[A-Z]{3}$/.test(c)))];
}
export function savingsGroups(s,{name='',currency='',order='added'}={}){
 const groups=new Map();
 for(const block of s.savings){
  if(!block.entries.length)continue;
  const group=groups.get(block.currency)||{currency:block.currency,total:0,entries:[]};
  for(const entry of block.entries){group.total+=entry.amount;group.entries.push({blockId:block.id,entry})}
  groups.set(block.currency,group);
 }
 const codes=[...new Set([...savingsCurrencies(s),...groups.keys()])];
 return codes.filter(code=>groups.has(code)&&(!currency||code===currency)).map(code=>{
  const group=groups.get(code);
  const entries=group.entries.filter(({entry})=>!name||entry.name===name);
  if(order==='name'||order==='name-desc')entries.sort((a,b)=>(order==='name-desc'?-1:1)*String(a.entry.name).localeCompare(String(b.entry.name),'ru'));
  return {...group,entries};
 }).filter(g=>g.entries.length);
}
function savingTarget(s,blockId,entryId){
 const block=s.savings.find(b=>b.id===blockId),entry=block?.entries.find(e=>e.id===entryId);
 if(!block||!entry)throw Error('Накопление не найдено. Откройте список заново.');
 return {block,entry};
}
export function saveSavingEntry(s,{blockId='',entryId='',name,currency,amount}){
 name=String(name??'').trim();
 if(!name)throw Error('Укажите название');
 if(!Number.isSafeInteger(amount)||amount<0||amount>1e13)throw Error('Некорректная сумма');
 const existing=entryId?savingTarget(s,blockId,entryId):null;
 if(existing?.entry.bankJarId&&(existing.block.currency!==currency||existing.entry.amount!==amount))throw Error('Сумма и валюта связаны с Monobank. Сначала отвяжите банку.');
 if(!savingsCurrencies(s).includes(currency)&&!(existing&&currency===existing.block.currency))throw Error('Выберите основную или дополнительную валюту');
 // Keep the original block when the currency is unchanged. Moving preserves
 // the entry ID and any extra metadata; no amount is silently converted.
 const same=!!existing&&existing.block.currency===currency;
 let destination=same?existing.block:s.savings.find(b=>b.currency===currency);
 if(!destination)destination={id:uid(),currency,entries:[]};
 const value=existing?.entry||{id:uid()};
 if(existing&&!same&&destination.entries.some(e=>e.id===value.id))throw Error('Запись с таким идентификатором уже существует в выбранной валюте');
 if(!s.savings.includes(destination))s.savings.push(destination);
 if(existing&&!same)existing.block.entries.splice(existing.block.entries.indexOf(value),1);
 Object.assign(value,{name,amount});
 if(!existing||!same)destination.entries.push(value);
 return {blockId:destination.id,entryId:value.id};
}
export function deleteSavingEntry(s,blockId,entryId){
 const {block,entry}=savingTarget(s,blockId,entryId);
 block.entries.splice(block.entries.indexOf(entry),1);
}
export function savingsTotal(s,code){let sum=0;for(const block of s.savings){const subtotal=block.entries.reduce((a,x)=>a+x.amount,0);if(subtotal===0)continue;const n=moneyIn(subtotal,block.currency,code,s.rates);if(n===null)return null;sum+=n}return sum;}
export function validate(s){if(!s||s.schema!==SCHEMA||!s.settings||!s.buffer||!Array.isArray(s.storages)||s.storages.length!==3||!s.months||!Array.isArray(s.savings)||!s.rates?.values)throw Error('Неподдерживаемый формат базы');if(!Object.keys(s.months).length)throw Error('Пустая база');return s}
