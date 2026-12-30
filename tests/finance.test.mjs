import test from 'node:test';import assert from 'node:assert/strict';import {initialState,month,calculate,minor,distribute,undoAllocation,savingsTotal,moneyIn,budgetFor,setCategoryPlans,closeCategoryBudget} from '../finance.js';
const fixture=()=>initialState('2026-12-25');
test('буфер не задваивается, перемещение не меняет факт',()=>{let s=fixture(),m=month(s,'2026-12-25');s.buffer.amount=1000000;m.balances.black=1500000;assert.equal(calculate(s,'2026-12-25').fact,1500000);m.balances.black=500000;s.buffer.separate=true;assert.equal(calculate(s,'2026-12-25').fact,1500000)});
test('подтверждение дохода управляет ожидаемым балансом, а не фактом',()=>{let s=fixture(),m=month(s,'2026-12-25');m.income.push({id:'1',date:'2026-12-01',source:'Я',tag:'Работа',amount:100000,received:false});const before=calculate(s,'2026-12-25');m.income[0].received=true;const after=calculate(s,'2026-12-25');assert.equal(before.fact,after.fact);assert.equal(after.expected-before.expected,100000);assert.equal(after.planned,before.planned)});
test('разнести минус и отменить; двойное применение недопустимо',()=>{let s=fixture(),m=month(s,'2026-12-25');m.income.push({amount:800000,received:true});m.balances.black=735000;assert.equal(calculate(s,'2026-12-25').difference,-65000);assert.equal(distribute(s,[{categoryId:'food',amount:40000},{categoryId:'u6',amount:25000}],-65000,'2026-12-25'),0);assert.throws(()=>distribute(s,[{categoryId:'food',amount:65000}],-65000,'2026-12-25'));assert.equal(undoAllocation(s,'2026-12-25'),true);assert.equal(calculate(s,'2026-12-25').difference,-65000)});
test('новый месяц не стирает старый; шаблоны переносятся с нуля',()=>{let s=fixture(),m=month(s,'2026-12-25');m.balances.black=10000;m.income.push({id:'a',date:'2026-12-31',amount:15000,recurring:true,received:true});m.cats[1].spent=500;s.buffer.amount=100;s.savings.push({id:'a',currency:'USD',entries:[]});let f=month(s,'2027-02-01');assert.equal(f.income[0].date,'2027-02-28');assert.equal(f.income[0].received,false);assert.equal(f.balances.black,0);assert.equal(f.cats[1].spent,0);assert.equal(m.cats[1].spent,500);assert.equal(s.savings.length,1)});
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
 x.spent=2600;x.details=[{id:'d',amount:1500}];x.budget=5000;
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
 assert.equal(jan.cats.find(c=>c.id===x.id).expenseMode,'detailed');assert.equal(jan.cats.find(c=>c.id===x.id).spent,0);
 removeCategoryFolder(jan,0,'Пустая');assert.ok(categoryFolders(m,0).includes('Пустая'));
});
