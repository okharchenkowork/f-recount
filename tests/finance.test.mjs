import test from 'node:test';import assert from 'node:assert/strict';import {initialState,month,calculate,minor,distribute,undoAllocation,savingsTotal,moneyIn,budgetFor,setCategoryPlans,closeCategoryBudget} from '../finance.js';
const fixture=()=>initialState('2026-12-25');
test('буфер не задваивается, перемещение не меняет факт',()=>{let s=fixture(),m=month(s,'2026-12-25');s.buffer.amount=1000000;m.balances.black=1500000;assert.equal(calculate(s,'2026-12-25').fact,1500000);m.balances.black=500000;s.buffer.separate=true;assert.equal(calculate(s,'2026-12-25').fact,1500000)});
test('подтверждение дохода управляет ожидаемым балансом, а не фактом',()=>{let s=fixture(),m=month(s,'2026-12-25');m.income.push({id:'1',date:'2026-12-01',source:'Я',tag:'Работа',amount:100000,received:false});const before=calculate(s,'2026-12-25');m.income[0].received=true;const after=calculate(s,'2026-12-25');assert.equal(before.fact,after.fact);assert.equal(after.expected-before.expected,100000);assert.equal(after.planned,before.planned)});
test('разнести минус и отменить; двойное применение недопустимо',()=>{let s=fixture(),m=month(s,'2026-12-25');m.income.push({amount:800000,received:true});m.balances.black=735000;assert.equal(calculate(s,'2026-12-25').difference,-65000);assert.equal(distribute(s,[{categoryId:'food',amount:40000},{categoryId:'u4',amount:25000}],-65000,'2026-12-25'),0);assert.throws(()=>distribute(s,[{categoryId:'food',amount:65000}],-65000,'2026-12-25'));assert.equal(undoAllocation(s,'2026-12-25'),true);assert.equal(calculate(s,'2026-12-25').difference,-65000)});
test('новый месяц сохраняет историю; расходы и получение переносятся до ручного сброса',()=>{let s=fixture(),m=month(s,'2026-12-25');m.balances.black=10000;m.income.push({id:'a',date:'2026-12-31',amount:15000,recurring:true,received:true});m.cats[1].spent=500;s.buffer.amount=100;s.savings.push({id:'a',currency:'USD',entries:[]});let f=month(s,'2027-02-01');assert.equal(f.income[0].date,'2027-02-28');assert.equal(f.income[0].received,true);assert.equal(f.balances.black,0);assert.equal(f.cats[1].spent,500);assert.equal(m.cats[1].spent,500);assert.equal(s.savings.length,1)});
test('остаток КІН и прогноз; округление',()=>{let s=fixture(),m=month(s,'2026-12-25');m.income.push({amount:3000000,received:true});m.cats[0].food={daily:10000,people:1,extra:10000};m.cats[1].budget=20000;m.cats.find(x=>x.group===1).budget=40000;let c=calculate(s,'2026-12-25');assert.equal(c.groups[0].total,340000);assert.equal(c.groups[2].total,2620000);assert.equal(minor('135,79'),13579)});
test('нет курса — нет ложного нуля',()=>{let s=fixture();s.savings=[{currency:'USD',entries:[{amount:10000}]}];assert.equal(savingsTotal(s,'UAH'),null);s.rates.values.USD=40;assert.equal(savingsTotal(s,'UAH'),4000);assert.equal(moneyIn(400000,'UAH','USD',s.rates),100)});

test('editable category plans leave expenses, ledger history and food formula intact',()=>{
 const s=fixture(),m=month(s,'2026-12-25'),x=m.cats[1],food=m.cats[0];
 x.spent=12345;x.details=[{amount:345}];
 const spent=calculate(s,'2026-12-25').expenses;
 setCategoryPlans(x,120001,150002,'2026-12');
 assert.equal(x.budget,120001);assert.equal(x.target,150002);
 assert.equal(calculate(s,'2026-12-25').expenses,spent);
 food.food={daily:10000,people:2,extra:5000,period:3};
 const original=structuredClone(food.food);
 setCategoryPlans(food,budgetFor(food,'2026-12'),300000,'2026-12');
 assert.deepEqual(food.food,original);
 setCategoryPlans(food,500003,600001,'2026-12');
 assert.equal(budgetFor(food,'2026-12'),500003);
 assert.equal(food.target,600001);assert.equal(food.food.people,2);assert.equal(food.food.period,3);
 setCategoryPlans(food,1,5,'2026-12');assert.equal(budgetFor(food,'2026-12'),1);
 assert.throws(()=>setCategoryPlans(x,-1,10,'2026-12'));
 const prior=structuredClone(m),jan=month(s,'2027-01-01');
 setCategoryPlans(jan.cats[0],120000,200000,'2027-01');
 assert.deepEqual(m,prior);
});

test('closing a category records only remaining expenses and is idempotent',()=>{
 const s=fixture(),m=month(s,'2026-12-25'),x=m.cats[1];
 x.budget=100000;x.target=120000;x.spent=25000;x.details=[{amount:15000,note:'detail'}];
 assert.equal(closeCategoryBudget(x,'2026-12'),60000);
 assert.equal(x.spent,85000);assert.equal(x.details[0].amount,15000);
 assert.equal(x.target,120000);assert.equal(calculate(s,'2026-12-25').expenses,100000);
 assert.equal(closeCategoryBudget(x,'2026-12'),0);
 x.spent=100000;assert.equal(closeCategoryBudget(x,'2026-12'),0);assert.equal(x.spent,100000);
 const food=m.cats[0];food.food={daily:10,people:2,extra:5,period:3};
 assert.equal(closeCategoryBudget(food,'2026-12'),625);assert.equal(food.spent,625);
});

test('independent group catalogue and category sorting preserve amounts and carry forward',async()=>{
 const {categoryFolders,updateCategoryFolder,assignCategoryFolder,reorderCategoryItems,removeCategoryFolder,setCategoryKind}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-25'),x=m.cats[1];
 x.spent=2600;x.details=[{id:'d',amount:1500}];x.budget=5000;x.target=5000;
 const initial=calculate(s,'2026-12-25').expenses;
 const legacy=categoryFolders(m,0);assert.equal(legacy.length,3);
 assert.equal(m.categoryFolders,undefined);
 updateCategoryFolder(m,0,'','Тест');assert.equal(categoryFolders(m,0).at(-1),'Тест');
 assignCategoryFolder(m,x,'Тест');assert.equal(x.section,'Тест');
 updateCategoryFolder(m,0,'Тест','Новая');assert.equal(x.section,'Новая');
 assert.throws(()=>updateCategoryFolder(m,0,'Новая',legacy[0]));
 const order=categoryFolders(m,0).reverse();reorderCategoryItems(m,0,'folders',order);assert.deepEqual(categoryFolders(m,0),order);
 const ids=m.cats.filter(c=>c.group===0).map(c=>c.id).reverse();reorderCategoryItems(m,0,'categories',ids);assert.deepEqual(m.cats.filter(c=>c.group===0).map(c=>c.id),ids);
 assert.throws(()=>reorderCategoryItems(m,0,'categories',[ids[0]]));
 removeCategoryFolder(m,0,'Новая');assert.equal(x.section,'');
 setCategoryKind(x,'ordinary','detailed','2026-12');assert.equal(x.expenseMode,'detailed');
 assert.equal(calculate(s,'2026-12-25').expenses,initial);
 setCategoryKind(x,'dynamic','general','2026-12');assert.equal(budgetFor(x,'2026-12'),5000);
 setCategoryKind(x,'ordinary','detailed','2026-12');assert.equal(x.budget,5000);assert.equal(x.expenseMode,'detailed');
 assert.equal(calculate(s,'2026-12-25').expenses,initial);
 updateCategoryFolder(m,0,'','Пустая');const jan=month(s,'2027-01-02');assert.ok(categoryFolders(jan,0).includes('Пустая'));
 assert.equal(jan.cats.find(c=>c.id===x.id).expenseMode,'detailed');assert.equal(jan.cats.find(c=>c.id===x.id).spent,2600);assert.deepEqual(jan.cats.find(c=>c.id===x.id).details,x.details);
 removeCategoryFolder(jan,0,'Пустая');assert.ok(categoryFolders(m,0).includes('Пустая'));
});

test('mixed root and nested ordering are independent and survive edits and rollover',async()=>{
 const {categoryRootItems,reorderCategoryLevel,categoryFolders,updateCategoryFolder,removeCategoryFolder,assignCategoryFolder}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-25');
 const food=m.cats.find(x=>x.id==='food'),x=m.cats.find(x=>x.id==='u0');
 x.spent=200;x.budget=500;x.details=[{id:'x',amount:10}];
 const accounting=calculate(s,'2026-12-25').expenses,prior=structuredClone(x);
 const initial=categoryRootItems(m,0),folder=categoryFolders(m,0)[0];
 assert.equal(initial[0],'c:food');assert.equal(m.categoryRootOrder,undefined);
 const root=[...initial.slice(1),initial[0]];reorderCategoryLevel(m,0,null,root);
 const children=m.cats.filter(c=>c.section===folder&&c.group===0).map(c=>c.id).reverse();
 reorderCategoryLevel(m,0,folder,children);
 assert.deepEqual(categoryRootItems(m,0),root);
 assert.deepEqual(m.cats.filter(c=>c.section===folder&&c.group===0).map(c=>c.id),children);
 assert.deepEqual(x,prior);assert.equal(calculate(s,'2026-12-25').expenses,accounting);
 assert.throws(()=>reorderCategoryLevel(m,0,null,['c:food']));
 assert.throws(()=>reorderCategoryLevel(m,0,folder,[food.id]));
 updateCategoryFolder(m,0,folder,'Переименована');
 assert.deepEqual(categoryRootItems(m,0),root.map(id=>id==='f:'+folder?'f:Переименована':id));
 updateCategoryFolder(m,0,'','Пустая');
 assert.equal(categoryRootItems(m,0).at(-1),'f:Пустая');
 assignCategoryFolder(m,food,'Пустая');
 assert.ok(!categoryRootItems(m,0).includes('c:food'));
 removeCategoryFolder(m,0,'Пустая');
 assert.equal(categoryRootItems(m,0).at(-1),'c:food');
 const jan=month(s,'2027-01-02');
 assert.deepEqual(categoryRootItems(jan,0),categoryRootItems(m,0));
 assert.equal(jan.cats.find(c=>c.id===x.id).spent,200);
 const oldRoot=categoryRootItems(m,0);
 reorderCategoryLevel(jan,0,null,[...oldRoot].reverse());
 assert.deepEqual(categoryRootItems(m,0),oldRoot);
});

test('dynamic forecast end follows working date and calendar boundaries without altering full month budget',async()=>{
 const {categoryForecastDate}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-25'),x=m.cats[0];
 x.food={daily:100,people:2,extra:300,period:3};
 const before=structuredClone(x);
 assert.equal(categoryForecastDate(x,'2026-12-25'),'2026-12-28');
 assert.equal(categoryForecastDate(x,'2026-12-30'),'2027-01-02');
 assert.equal(categoryForecastDate(x,'2028-02-27'),'2028-03-01');
 assert.equal(categoryForecastDate(x,'2026-03-28'),'2026-03-31');
 assert.equal(categoryForecastDate(m.cats[1],'2026-12-25'),null);
 assert.deepEqual(x,before);assert.equal(budgetFor(x,'2026-12'),6500);
 x.food.period=7;assert.equal(categoryForecastDate(x,'2026-12-25'),'2027-01-01');
 assert.equal(budgetFor(x,'2026-12'),6500);
});

test('dynamic base is the automatic overall plan and extra belongs to monthly plan; aggregate edits preserve legacy history',async()=>{
 const {dynamicBase,targetFor,setDynamicSpent,spentFor}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-25'),x=m.cats[0];
 x.food={daily:10000,people:2,extra:50000,period:3};x.target=123;
 x.spent=10000;x.details=[{id:'legacy',amount:20000},{id:'allocation',amount:5000,allocationId:'alloc'}];
 const before=structuredClone(x.details);
 assert.equal(dynamicBase(x,'2026-12'),620000);assert.equal(targetFor(x,'2026-12'),620000);
 assert.equal(budgetFor(x,'2026-12'),670000);
 assert.equal(calculate(s,'2026-12-25').groups[0].planDifference,-50000);
 setDynamicSpent(x,45000);assert.equal(spentFor(x),45000);assert.equal(x.spent,20000);
 assert.deepEqual(x.details,before);assert.throws(()=>setDynamicSpent(x,24999));
 assert.equal(spentFor(x),45000);
 const ordinary=m.cats[1];ordinary.target=75100;assert.equal(targetFor(ordinary,'2026-12'),75100);
});

test('numeric keypad addition is exact and does not accept decimal separator keys',async()=>{
 const {keypadNext,keypadTotal}=await import('../finance.js');
 const type=(v,keys)=>[...keys].reduce(keypadNext,v);
 assert.equal(type('100','+50'),'100+50');
 assert.equal(keypadTotal(type('100','+50')),15000);
 assert.equal(type('2000','+100+50'),'2000+100+50');
 assert.equal(keypadTotal('2000+100+50'),215000);
 assert.equal(type('100.25','+50'),'100.25+50');
 assert.equal(keypadTotal('100.25+50'),15025);
 assert.equal(type('100','.,'),'100');
 assert.equal(type('100','++005'),'100+5');
 assert.equal(type('100+50','⌫⌫⌫'),'100');
 assert.equal(keypadTotal('100+'),10000);
 assert.equal(keypadTotal('-100.25+50'),-5025);
 assert.equal(keypadTotal('2+1')/100,3);
 assert.throws(()=>keypadTotal('100+foo'));
 assert.throws(()=>keypadTotal('100000000000+1'));
 assert.equal(type('100000000000','+1'),'100000000000+');
});

test('new profiles have only the neutral, empty starter template',async()=>{
 const {incomeRecipients,categoryFolders,categoryRootItems}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-25');
 assert.deepEqual(incomeRecipients(s),['Я','Получатель 2','Получатель 3']);
 assert.deepEqual(m.income,[]);
 assert.deepEqual(m.cats.filter(x=>x.group===0).map(x=>x.name),['Продукты','Квартира','Телефоны','iCloud','Spotify','Интернет','Стрижка','Другое','Одежда','Здоровье','Мелкие расходы']);
 assert.deepEqual(categoryFolders(m,0),['Коммуналка и подписки','Уход и гигиена','Другое необходимое']);
 assert.deepEqual(categoryRootItems(m,0),['c:food','f:Коммуналка и подписки','f:Уход и гигиена','f:Другое необходимое']);
 assert.deepEqual(m.cats[0].food,{daily:0,people:0,extra:0,period:0});
 assert.deepEqual(m.cats.filter(x=>x.expenseMode==='detailed').map(x=>x.name),['Другое','Мелкие расходы']);
 assert.ok(m.cats.every(x=>x.spent===0&&x.budget===0&&(x.food?x.target===0:x.target===null)&&x.details.length===0));
 const c=calculate(s,'2026-12-25');assert.equal(c.planned,0);assert.equal(c.expected,0);assert.equal(c.difference,0);
 s.settings.incomeRecipients[1]='Семья';m.cats[1].name='Аренда';
 const jan=month(s,'2027-01-01');assert.equal(jan.cats[1].name,'Аренда');assert.equal(incomeRecipients(s)[1],'Семья');
 const fresh=fixture();assert.equal(incomeRecipients(fresh)[1],'Получатель 2');
});
test('existing ledger is not rewritten by template initialization or month rollover',async()=>{
 const {incomeRecipients,validate}=await import('../finance.js');
 const legacy=initialState('2026-12-25',true),m=month(legacy,'2026-12-25');
 m.cats[1].name='Existing category';m.cats[1].spent=12345;m.income.push({id:'existing',source:'Катя',amount:10000,date:'2026-12-25',recurring:true,received:true});
 const before=structuredClone(legacy);
 validate(legacy);calculate(legacy,'2026-12-25');incomeRecipients(legacy);
 assert.deepEqual(legacy,before);
 assert.deepEqual(incomeRecipients(legacy),['Я','Катя','Прочее']);
 const next=month(legacy,'2027-01-01');
 assert.equal(next.cats[1].name,'Existing category');assert.equal(next.cats[1].spent,12345);assert.equal(next.income[0].source,'Катя');
 assert.deepEqual(legacy.months['2026-12'],before.months['2026-12']);
 assert.equal(legacy.settings.incomeRecipients,undefined);
});

test('deleting one ordinary detail preserves manual spending and other expenses',async()=>{
 const {removeCategoryDetail,spentFor}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-25'),x=m.cats[1];
 x.spent=4000;x.budget=10000;x.details=[{id:'a',amount:1000},{id:'b',amount:2000}];
 const before=calculate(s,'2026-12-25').expenses;
 assert.equal(removeCategoryDetail(m,x.id,'a'),1000);
 assert.deepEqual(x.details,[{id:'b',amount:2000}]);assert.equal(x.spent,4000);
 assert.equal(spentFor(x),6000);assert.equal(calculate(s,'2026-12-25').expenses,before-1000);
 assert.throws(()=>removeCategoryDetail(m,x.id,'a'));
});
test('deleting an allocated detail preserves remaining allocation and later undo',async()=>{
 const {removeCategoryDetail}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-25');m.income.push({amount:200000,received:true});m.balances.black=150000;
 const rows=[{categoryId:'u0',amount:10000},{categoryId:'u0',amount:10000},{categoryId:'u1',amount:30000}];
 assert.equal(distribute(s,rows,-50000,'2026-12-25'),0);
 const x=m.cats.find(c=>c.id==='u0'),id=x.details[0].id;
 removeCategoryDetail(m,x.id,id);
 assert.equal(x.details.length,1);assert.deepEqual(m.allocations[0].entries,rows.slice(1));
 assert.equal(calculate(s,'2026-12-25').difference,-10000);
 undoAllocation(s,'2026-12-25');assert.equal(calculate(s,'2026-12-25').difference,-50000);
 assert.equal(x.details.length,0);assert.equal(m.allocations.length,0);
 distribute(s,[{categoryId:'u0',amount:50000}],-50000,'2026-12-25');
 removeCategoryDetail(m,x.id,x.details[0].id);assert.equal(m.allocations.length,0);
 assert.equal(calculate(s,'2026-12-25').difference,-50000);
});

test('explicit reset clears financial history and bindings without replacing presentation choices or mutating the old ledger',async()=>{
 const {resetFinancialData,incomeRecipients,categoryFolders,validate}=await import('../finance.js');
 const s=initialState('2026-12-25',true),m=month(s,'2026-12-25');
 s.settings.primary='EUR';s.settings.secondary='USD';s.settings.showCents=true;s.settings.workingDate='2026-12-25';
 s.storages[0].bankId='old-card';s.storages[1].bankIds=['card','jar'];s.storages[2].name='Кошелёк';
 m.balances.black=90000;m.income.push({id:'i',amount:50000,date:'2026-12-25',received:true,recurring:true});
 m.cats[0].spent=1000;m.cats[0].details=[{id:'d',amount:100}];m.categoryFolders=[{group:0,name:'Test'}];m.categoryRootOrder={0:['c:food']};m.allocations=[{id:'a',entries:[]}];
 s.buffer={amount:10000,separate:true};s.savings=[{currency:'USD',entries:[{amount:2000}]}];
 s.rates={date:'2026-12-25',values:{UAH:1,USD:40,EUR:42}};s.lastRefresh='2026-12-25T12:00:00Z';
 month(s,'2027-01-01');const old=structuredClone(s);
 const next=resetFinancialData(s);
 assert.deepEqual(s,old);assert.equal(validate(next),next);
 assert.deepEqual(Object.keys(next.months),['2026-12']);
 assert.deepEqual(next.storages.map(x=>x.name),['Место 1','Место 2','Место 3']);
 assert.ok(next.storages.every(x=>x.bankId===null&&!x.bankIds));
 assert.deepEqual(incomeRecipients(next),['Получатель 1']);
 assert.deepEqual(next.buffer,{amount:0,separate:false});assert.deepEqual(next.savings,[]);
 assert.equal(next.lastRefresh,null);assert.deepEqual(next.rates,s.rates);
 assert.equal(next.settings.primary,'EUR');assert.equal(next.settings.showCents,true);
 for(const date of ['2026-12-25','2027-01-01','2026-11-01']){
  const c=calculate(next,date);assert.equal(c.fact,0);assert.equal(c.expected,0);assert.equal(c.difference,0);
  assert.deepEqual(c.m.income,[]);assert.deepEqual(c.m.cats,[]);assert.deepEqual(c.m.allocations,[]);assert.deepEqual(categoryFolders(c.m,0),[]);
 }
 const fresh=initialState('2026-12-25');assert.equal(fresh.settings.emptyStarter,undefined);assert.ok(fresh.months['2026-12'].cats.length>0);
});

test('global recipients include legacy and recorded sources; rename keeps operations and exact totals',async()=>{
 const {recipientNames,updateIncomeRecipients,recipientInUse}=await import('../finance.js');
 const s=initialState('2026-12-25',true),dec=month(s,'2026-12-25');
 dec.income.push({id:'a',source:'Я',amount:12345,date:'2026-12-25',received:true,recurring:true,tag:'Work'},{id:'b',source:'Семья',amount:500,date:'2026-12-25',received:false});
 const jan=month(s,'2027-01-01'),before=structuredClone(s);
 assert.deepEqual(recipientNames(s),['Я','Катя','Прочее','Семья']);
 assert.deepEqual(s,before);assert.equal(recipientInUse(s,'Катя'),false);assert.equal(recipientInUse(s,'Я'),true);
 const rows=[{original:'Я',name:'Основной'},{original:'Семья',name:'Семья'},{original:null,name:'Получатель 3'}];
 updateIncomeRecipients(s,rows);
 assert.deepEqual(recipientNames(s),['Основной','Семья','Получатель 3']);
 assert.equal(dec.income[0].source,'Основной');assert.equal(jan.income[0].source,'Основной');
 assert.deepEqual({...dec.income[0],source:'Я'},before.months['2026-12'].income[0]);
 assert.deepEqual(dec.income[1],before.months['2026-12'].income[1]);
 assert.equal(calculate(s,'2026-12-25').planned,12845);
 const after=structuredClone(s);
 assert.throws(()=>updateIncomeRecipients(s,[{original:'Семья',name:'Семья'}]),/есть поступления/);
 assert.throws(()=>updateIncomeRecipients(s,[{original:'Основной',name:'Семья'},{original:'Семья',name:'Семья'}]),/повторяться/);
 assert.deepEqual(s,after);
});
test('name swaps are simultaneous and resetting still starts with one editable recipient',async()=>{
 const {recipientNames,updateIncomeRecipients,resetFinancialData}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-25');
 m.income.push({id:'a',source:'Я',amount:100},{id:'b',source:'Получатель 2',amount:200});
 updateIncomeRecipients(s,[{original:'Я',name:'Получатель 2'},{original:'Получатель 2',name:'Я'}]);
 assert.deepEqual(m.income.map(x=>[x.id,x.source,x.amount]),[['a','Получатель 2',100],['b','Я',200]]);
 const reset=resetFinancialData(s);assert.deepEqual(recipientNames(reset),['Получатель 1']);
 updateIncomeRecipients(reset,[{original:'Получатель 1',name:'Я'},{original:null,name:'Семья'}]);
 assert.deepEqual(recipientNames(reset),['Я','Семья']);
 assert.throws(()=>updateIncomeRecipients(reset,[]));
});

test('dynamic period accrues the daily norm through today and preserves signed carry',async()=>{
 const {dynamicPeriod}=await import('../finance.js');
 const s=fixture(),m=month(s,'2026-12-01'),x=m.cats[0];
 x.food={daily:20000,people:2,extra:50000,period:3};x.spent=30000;x.details=[];
 const before=structuredClone(x);
 assert.deepEqual(dynamicPeriod(x,'2026-12-01'),{end:'2026-12-04',norm:120000,carry:10000,remaining:130000});
 assert.deepEqual(x,before);assert.equal(budgetFor(x,'2026-12'),1290000);
 x.spent=50000;assert.equal(dynamicPeriod(x,'2026-12-01').remaining,110000);
 x.spent=170000;assert.equal(dynamicPeriod(x,'2026-12-01').remaining,-10000);
 x.spent=30000;assert.equal(dynamicPeriod(x,'2026-12-02').remaining,170000);
 x.spent=1190000;x.details=[{amount:40000}];
 assert.deepEqual(dynamicPeriod(x,'2026-12-31'),{end:'2027-01-03',norm:120000,carry:10000,remaining:130000});
 x.spent=1150000;x.details=[];
 assert.deepEqual(dynamicPeriod(x,'2028-02-29'),{end:'2028-03-03',norm:120000,carry:10000,remaining:130000});
 x.food.period=0;assert.equal(dynamicPeriod(x,'2026-12-01'),null);
 assert.equal(dynamicPeriod({spent:0,details:[]},'2026-12-01'),null);
});

test('manual month accounting reset empties actuals and detail records only; other months and planned data stay intact',async()=>{
 const {resetMonthAccounting,updateCategoryFolder,assignCategoryFolder}=await import('../finance.js');
 const s=fixture(),dec=month(s,'2026-12-25');
 s.settings.workingDate='2027-01-01';s.storages[0].bankIds=['test-card'];s.storages[2].name='Кошелёк';
 s.buffer={amount:500,separate:true};s.savings=[{currency:'USD',entries:[{id:'s',amount:1000}]}];
 dec.income.push({id:'r',date:'2026-12-31',amount:15000,source:'Я',tag:'Recurring',recurring:true,received:true},
 {id:'n',date:'2026-12-10',amount:3000,source:'Я',tag:'One-time',recurring:false,received:true});
 const ordinary=dec.cats.find(x=>x.id==='h1'),dynamic=dec.cats.find(x=>x.id==='food');
 Object.assign(ordinary,{budget:6000,target:8000,spent:400,details:[{id:'d1',date:'2026-12-30',amount:500},{id:'d2',date:'2026-12-31',amount:300,allocationId:'a'}]});
 Object.assign(dynamic,{food:{daily:100,people:2,extra:300,period:3},spent:1000});
 dec.allocations=[{id:'a',date:'2026-12-31',base:-300,entries:[{categoryId:ordinary.id,amount:300}]}];
 updateCategoryFolder(dec,0,'','Test');assignCategoryFolder(dec,ordinary,'Test');
 const decBefore=structuredClone(dec);
 const jan=month(s,'2027-01-01');
 assert.equal(jan.income.length,1);assert.equal(jan.income[0].received,true);
 assert.equal(jan.income[0].date,'2027-01-31');assert.notEqual(jan.income[0].id,'r');
 assert.deepEqual(jan.cats,dec.cats);assert.deepEqual(jan.allocations,dec.allocations);
 assert.notEqual(jan.cats,dec.cats);assert.notEqual(jan.allocations,dec.allocations);
 jan.balances.black=77777;jan.balances.cash=123;
 jan.income.push({id:'new',date:'2027-01-01',amount:4000,source:'Я',tag:'New',recurring:false,received:true});
 const feb=month(s,'2027-02-01'),febBefore=structuredClone(feb),before=structuredClone(s),summary=calculate(s,'2027-01-01');
 const next=resetMonthAccounting(s);
 assert.deepEqual(s,before);assert.deepEqual(next.months['2026-12'],decBefore);assert.deepEqual(next.months['2027-02'],febBefore);
 const m=next.months['2027-01'];assert.deepEqual(m.income,jan.income.map(x=>({...x,received:false})));
 assert.deepEqual(m.cats,jan.cats.map(x=>({...x,spent:0,details:[]})));assert.deepEqual(m.allocations,[]);
 assert.deepEqual(m.categoryFolders,jan.categoryFolders);assert.deepEqual(m.categoryRootOrder,jan.categoryRootOrder);
 assert.deepEqual(m.balances,jan.balances);
 for(const k of ['storages','buffer','savings','settings','rates','lastRefresh'])assert.deepEqual(next[k],s[k]);
 const after=calculate(next,'2027-01-01');
 assert.equal(after.received,0);assert.equal(after.expenses,0);assert.equal(after.planned,summary.planned);assert.equal(after.fact,summary.fact);
 assert.deepEqual(after.groups.map(g=>[g.total,g.target]),summary.groups.map(g=>[g.total,g.target]));
 assert.deepEqual(resetMonthAccounting(next),next);
});

test('new months carry forward manual and detailed spending until explicit reset, then inherit cleared actuals',async()=>{
 const {resetMonthAccounting}=await import('../finance.js');
 const s=fixture(),dec=month(s,'2026-12-25'),x=dec.cats.find(c=>c.id==='h1');
 x.spent=200;x.details=[{id:'d',amount:500,date:'2026-12-25'}];x.budget=1200;
 dec.income.push({id:'r',date:'2026-12-31',amount:1000,recurring:true,received:true});
 const jan=month(s,'2027-01-01'),feb=month(s,'2027-02-01');
 assert.equal(calculate(s,'2027-02-01').expenses,700);assert.equal(feb.income[0].received,true);
 const cleared=resetMonthAccounting(s,'2027-02-01');
 assert.equal(calculate(cleared,'2027-01-01').expenses,700);
 const mar=month(cleared,'2027-03-01');
 assert.equal(calculate(cleared,'2027-03-01').expenses,0);assert.equal(mar.income[0].received,false);
 assert.equal(mar.cats.find(c=>c.id===x.id).budget,1200);assert.equal(jan.income[0].received,true);
});

test('opening an already-created month preserves its own edits, including previously cleared actuals',()=>{
 const s=fixture(),dec=month(s,'2026-12-25'),x=dec.cats[1];
 x.spent=300;x.details=[{id:'old',amount:100}];dec.income.push({id:'r',date:'2026-12-25',amount:10000,recurring:true,received:true});
 const jan=month(s,'2027-01-01');jan.cats[1].spent=0;jan.cats[1].details=[];jan.cats[1].budget=500;jan.income[0].received=false;
 const saved=structuredClone(jan);
 dec.cats[1].spent=999;assert.equal(month(s,'2027-01-31'),jan);assert.deepEqual(jan,saved);
 assert.equal(calculate(s,'2027-01-31').expenses,0);assert.equal(calculate(s,'2027-01-31').received,0);
});
