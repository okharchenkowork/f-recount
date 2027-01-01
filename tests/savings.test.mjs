import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,savingsCurrencies,savingsGroups,saveSavingEntry,deleteSavingEntry,savingsTotal} from '../finance.js';
const seed=()=>initialState('2027-01-01');
test('add savings in configured currencies, group automatically and keep zero entries',()=>{
 const s=seed();assert.deepEqual(savingsCurrencies(s),['UAH','USD']);
 const a=saveSavingEntry(s,{name:'A',currency:'USD',amount:0});
 const b=saveSavingEntry(s,{name:'B',currency:'USD',amount:12345});
 saveSavingEntry(s,{name:'C',currency:'UAH',amount:100});
 assert.equal(a.blockId,b.blockId);assert.equal(s.savings.length,2);
 assert.deepEqual(savingsGroups(s).map(g=>[g.currency,g.total,g.entries.length]),[['UAH',100,1],['USD',12345,2]]);
 const prev=structuredClone(s);assert.throws(()=>saveSavingEntry(s,{name:'D',currency:'EUR',amount:0}));
 assert.throws(()=>saveSavingEntry(s,{name:'D',currency:'USD',amount:-1}));assert.deepEqual(s,prev);
});
test('merged legacy blocks display without storage changes; filtering keeps full group and grand totals',()=>{
 const s=seed();s.rates.values={UAH:1,USD:40,EUR:45};
 s.savings=[{id:'one',currency:'USD',entries:[{id:'x',name:'Z',amount:100},{id:'y',name:'A',amount:0}]},{id:'two',currency:'USD',entries:[{id:'x',name:'A',amount:200}]},{id:'three',currency:'EUR',entries:[{id:'x',name:'A',amount:300}]},{id:'empty',currency:'UAH',entries:[]}];
 const prev=structuredClone(s),total=savingsTotal(s,'UAH');
 const groups=savingsGroups(s,{name:'A',currency:'USD',order:'name'});
 assert.equal(groups[0].total,300);assert.deepEqual(groups[0].entries.map(x=>[x.blockId,x.entry.id]),[['one','y'],['two','x']]);
 assert.deepEqual(savingsGroups(s).map(g=>g.currency),['USD','EUR']);
 assert.deepEqual(s,prev);assert.equal(savingsTotal(s,'UAH'),total);
 deleteSavingEntry(s,'two','x');assert.equal(s.savings[0].entries[0].id,'x');assert.equal(s.savings[2].entries[0].id,'x');assert.equal(s.savings[1].entries.length,0);
});
test('editing keeps old currency, moving keeps identity, invalid/stale updates never create records',()=>{
 const s=seed();s.savings=[{id:'old',currency:'EUR',entries:[{id:'x',name:'Old',amount:123,extra:'keep'}]},{id:'usd',currency:'USD',entries:[]}];
 saveSavingEntry(s,{blockId:'old',entryId:'x',name:'Renamed',currency:'EUR',amount:0});
 assert.equal(s.savings[0].entries[0].amount,0);
 const moved=saveSavingEntry(s,{blockId:'old',entryId:'x',name:'Renamed',currency:'USD',amount:200});
 assert.deepEqual(moved,{blockId:'usd',entryId:'x'});assert.deepEqual(s.savings[1].entries,[{id:'x',name:'Renamed',amount:200,extra:'keep'}]);
 const prev=structuredClone(s);
 assert.throws(()=>saveSavingEntry(s,{blockId:'old',entryId:'x',name:'No',currency:'USD',amount:0}));assert.throws(()=>deleteSavingEntry(s,'old','x'));
 assert.throws(()=>saveSavingEntry(s,{blockId:'usd',entryId:'x',name:'No',currency:'EUR',amount:0}));assert.deepEqual(s,prev);
});
test('exact-zero unknown-rate savings do not block totals; nonzero unknown rate still does',()=>{
 const s=seed();s.savings=[{id:'a',currency:'USD',entries:[{id:'a',name:'Zero',amount:0}]},{id:'b',currency:'UAH',entries:[{id:'b',name:'Cash',amount:500}]},{id:'c',currency:'EUR',entries:[]}];
 assert.equal(savingsTotal(s,'UAH'),5);assert.equal(savingsGroups(s).find(g=>g.currency==='USD').entries.length,1);
 s.savings[0].entries[0].amount=100;assert.equal(savingsTotal(s,'UAH'),null);
});
test('linked savings can be renamed but not manually revalued or moved',()=>{
 const s=seed();s.savings=[{id:'usd',currency:'USD',entries:[{id:'x',name:'Jar',amount:100,bankJarId:'jar'}]}];
 const prev=structuredClone(s);
 assert.throws(()=>saveSavingEntry(s,{blockId:'usd',entryId:'x',name:'Jar',currency:'USD',amount:0}),/Monobank/);
 assert.throws(()=>saveSavingEntry(s,{blockId:'usd',entryId:'x',name:'Jar',currency:'UAH',amount:100}),/Monobank/);
 assert.deepEqual(s,prev);
 saveSavingEntry(s,{blockId:'usd',entryId:'x',name:'New',currency:'USD',amount:100});
 assert.equal(s.savings[0].entries[0].bankJarId,'jar');
});

test('alphabetical savings sorting retains all entries, currency groups, exact amounts and zero balances',()=>{
 const s=seed();s.rates.values={UAH:1,USD:40};
 for(const [name,currency,amount] of [['Яблоко','UAH',0],['Книга','UAH',100],['Авто','UAH',300],['Якорь','USD',200],['Абрикос','USD',0]])saveSavingEntry(s,{name,currency,amount});
 const prev=structuredClone(s),total=savingsTotal(s,'UAH');
 const names=groups=>groups.map(g=>[g.currency,g.entries.map(x=>x.entry.name)]);
 assert.deepEqual(names(savingsGroups(s,{order:'name'})),[['UAH',['Авто','Книга','Яблоко']],['USD',['Абрикос','Якорь']]]);
 assert.deepEqual(names(savingsGroups(s,{order:'name-desc'})),[['UAH',['Яблоко','Книга','Авто']],['USD',['Якорь','Абрикос']]]);
 assert.deepEqual(names(savingsGroups(s,{order:'name-desc',currency:'USD'})),[['USD',['Якорь','Абрикос']]]);
 assert.equal(savingsTotal(s,'UAH'),total);assert.deepEqual(s,prev);
});
