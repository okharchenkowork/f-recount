import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,month,calculate,categoryFolders,addTemporaryCategory,setCategoryKind,setCategoryPlans,resetMonthAccounting,closeCategoryBudget,canUndoCategoryClose,undoCategoryClose,setCategorySpent,updateCategoryFolder,assignCategoryFolder,targetFor,spentFor,distribute,undoAllocation} from '../finance.js';
const date='2027-01-01',key='2027-01',fixture=()=>initialState(date);
function temporary(s,budget=100000){const m=month(s,date);return addTemporaryCategory(m,{group:0,folder:categoryFolders(m,0)[0],name:'Разовая покупка',budget})}
test('temporary category has monthly plan, zero usual plan, cannot be detailed or dynamic',()=>{
 const s=fixture(),m=month(s,date),x=temporary(s);
 assert.equal(x.budget,100000);assert.equal(targetFor(x,key),0);assert.equal(x.expenseMode,'general');
 assert.throws(()=>setCategoryKind(x,'ordinary','detailed',key));assert.throws(()=>setCategoryKind(x,'dynamic','general',key));
 setCategorySpent(x,50000);assert.equal(calculate(s,date).expenses,50000);
 assert.equal(calculate(s,date).groups[0].total,100000);
 setCategoryPlans(x,200000,0,key);assert.equal(x.temporary,true);
 setCategoryPlans(x,200000,150000,key);assert.equal(x.temporary,undefined);assert.equal(x.target,150000);assert.equal(x.spent,50000);
 setCategoryKind(x,'ordinary','detailed',key);assert.equal(x.expenseMode,'detailed');
 assert.equal(month(s,'2027-02-01').cats.find(c=>c.id===x.id).target,150000);
});
test('temporary reset and rollover preserve other months, permanent categories, empty folders and allocations integrity',()=>{
 const s=fixture(),m=month(s,date);updateCategoryFolder(m,0,'','Разовое');
 const x=addTemporaryCategory(m,{group:0,folder:'Разовое',name:'Разовое',budget:100000});
 const mapped=m.cats.find(c=>c.id==='u0');mapped.budget=40000;m.income.push({id:'i',amount:10000,received:true,date,recurring:true});
 distribute(s,[{categoryId:x.id,amount:2000},{categoryId:mapped.id,amount:3000}],-10000,date);
 const before=structuredClone(m),next=month(s,'2027-02-01');
 assert.ok(!next.cats.some(c=>c.id===x.id));assert.ok(categoryFolders(next,0).includes('Разовое'));
 assert.deepEqual(next.allocations[0].entries,[{categoryId:mapped.id,amount:3000}]);assert.deepEqual(m,before);
 const reset=resetMonthAccounting(s,date);assert.ok(!reset.months[key].cats.some(c=>c.id===x.id));assert.ok(categoryFolders(reset.months[key],0).includes('Разовое'));assert.equal(reset.months[key].cats.find(c=>c.id==='u0').budget,40000);assert.deepEqual(reset.months[key].allocations,[]);assert.deepEqual(reset.months['2027-02'],next);assert.deepEqual(m,before);
});
test('swipe close and undo restore exact prior spend, survive reload, preserve individual detail records',()=>{
 const s=fixture(),x=temporary(s);setCategorySpent(x,50000);
 assert.equal(closeCategoryBudget(x,key),50000);assert.equal(spentFor(x),100000);assert.ok(canUndoCategoryClose(x,key));
 const restored=JSON.parse(JSON.stringify(x));assert.equal(undoCategoryClose(restored,key),50000);assert.equal(spentFor(restored),50000);assert.ok(!canUndoCategoryClose(restored,key));
 const ordinary=month(s,date).cats[1];ordinary.budget=100000;ordinary.spent=30000;ordinary.details=[{id:'item',amount:20000}];
 closeCategoryBudget(ordinary,key);assert.equal(spentFor(ordinary),100000);undoCategoryClose(ordinary,key);assert.equal(spentFor(ordinary),50000);assert.deepEqual(ordinary.details,[{id:'item',amount:20000}]);
});
test('editing actual spend or plans invalidates old undo; ordinary full spending does not create undo',()=>{
 const s=fixture(),x=temporary(s);setCategorySpent(x,100000);assert.equal(closeCategoryBudget(x,key),0);assert.ok(!canUndoCategoryClose(x,key));
 setCategorySpent(x,50000);closeCategoryBudget(x,key);setCategorySpent(x,90000);assert.ok(!canUndoCategoryClose(x,key));assert.throws(()=>undoCategoryClose(x,key));
 closeCategoryBudget(x,key);setCategoryPlans(x,110000,0,key);assert.ok(!canUndoCategoryClose(x,key));
 closeCategoryBudget(x,key);assert.ok(canUndoCategoryClose(x,key));const reset=resetMonthAccounting(s,date);assert.ok(!reset.months[key].cats.some(c=>c.id===x.id));
});

test('zero overall plan converts existing ordinary categories even with detailed records; positive restores permanent',()=>{
 const s=fixture(),m=month(s,date),x=m.cats.find(c=>c.id==='h1'),dynamic=m.cats.find(c=>c.food);
 const before=structuredClone(dynamic);
 Object.assign(x,{target:0,budget:100000,spent:12345,details:[{id:'d',amount:555,note:'record',date}]});
 const entries=structuredClone(x.details);
 assert.equal(month(s,date).cats.find(c=>c.id===x.id).temporary,true);
 assert.equal(x.expenseMode,'general');assert.deepEqual(x.details,entries);assert.equal(spentFor(x),12900);
 assert.equal(x.budget,100000);assert.deepEqual(dynamic,before);
 assert.throws(()=>setCategoryKind(x,'ordinary','detailed',key));
 setCategoryPlans(x,100000,50000,key);assert.equal(x.temporary,undefined);
 setCategoryKind(x,'ordinary','detailed',key);assert.equal(x.expenseMode,'detailed');
 setCategoryPlans(x,100000,0,key);assert.equal(x.temporary,true);assert.equal(x.expenseMode,'general');assert.deepEqual(x.details,entries);
 const saved=JSON.parse(JSON.stringify(s));assert.equal(month(saved,date).cats.find(c=>c.id===x.id).temporary,true);
 assert.ok(!month(saved,'2027-02-01').cats.some(c=>c.id===x.id));
 assert.ok(!resetMonthAccounting(s,date).months[key].cats.some(c=>c.id===x.id));
 assert.equal(spentFor(x),12900);
});
test('zero monthly plan alone does not convert, and unconfigured starter categories retain their editable types',()=>{
 const s=fixture(),m=month(s,date),x=m.cats.find(c=>c.id==='h1');
 assert.equal(x.target,null);assert.equal(x.expenseMode,'detailed');assert.equal(x.temporary,undefined);
 setCategoryPlans(x,0,10000,key);assert.equal(x.temporary,undefined);assert.equal(x.expenseMode,'detailed');
 setCategoryPlans(x,0,0,key);assert.equal(x.temporary,true);assert.equal(x.expenseMode,'general');
});
test('rollover recognizes zero plans on a source month that has not been opened in this app version',()=>{
 const s=fixture(),m=s.months[key],x=m.cats.find(c=>c.id==='u0');
 x.target=0;x.budget=10000;const prior=structuredClone(m);
 assert.ok(!month(s,'2027-02-01').cats.some(c=>c.id===x.id));assert.deepEqual(m,prior);
});

test('editing only a monthly plan preserves an unconfigured overall plan and detailed expenses',()=>{
 const s=fixture(),m=month(s,date),x=m.cats.find(c=>c.id==='h1');
 x.details=[{id:'d',date,amount:12500}];setCategoryPlans(x,50000,null,key);
 assert.equal(x.target,null);assert.equal(x.expenseMode,'detailed');assert.equal(spentFor(x),12500);
 assert.equal(month(s,'2027-02-01').cats.find(c=>c.id===x.id).expenseMode,'detailed');
 assert.ok(resetMonthAccounting(s,date).months[key].cats.find(c=>c.id===x.id));
 setCategoryPlans(x,50000,0,key);assert.equal(x.temporary,true);assert.equal(spentFor(x),12500);
 assert.throws(()=>setCategoryPlans(x,50000,null,key));
});
