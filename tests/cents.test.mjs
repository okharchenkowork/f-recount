import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,centsMode,showCurrencyCents,setCentsMode,calculate} from '../finance.js';
import {makeSnapshot,parseSnapshot,hasLocalEdits} from '../drive.js';

test('four currency-specific display modes follow the displayed currency and preserve legacy flags',()=>{
 const s=initialState('2027-01-01'),settings=s.settings;
 for(const [stored,mode] of [[undefined,'none'],[false,'none'],[true,'all'],['invalid','none']]){
  settings.showCents=stored;
  assert.equal(centsMode(settings),mode);
 }
 const matrix={none:[false,false,false],all:[true,true,true],primary:[true,false,false],secondary:[false,true,false]};
 for(const [mode,expected] of Object.entries(matrix)){
  setCentsMode(settings,mode);
  assert.equal(centsMode(settings),mode);
  assert.deepEqual(['UAH','USD','EUR'].map(c=>showCurrencyCents(settings,c)),expected);
 }
 settings.primary='USD';settings.secondary='EUR';
 assert.deepEqual(['UAH','USD','EUR'].map(c=>showCurrencyCents(settings,c)),[false,false,true]);
 assert.throws(()=>setCentsMode(settings,'invalid'));
 assert.equal(centsMode(settings),'secondary');
});
test('display preference round-trips in snapshots, no monetary amounts or calculations change',()=>{
 const s=initialState('2027-01-01');
 s.months['2027-01'].balances.black=123456;
 s.savings=[{id:'test',currency:'USD',entries:[{id:'test-entry',amount:4567,name:'Test'}]}];
 const before=structuredClone(s),fact=calculate(s,'2027-01-01').fact;
 for(const mode of ['all','primary','secondary','none']){
  setCentsMode(s.settings,mode);
  const snap=makeSnapshot(s),restored=parseSnapshot(snap,snap.revision).state;
  assert.equal(centsMode(restored.settings),mode);
  assert.deepEqual(restored.months,before.months);
  assert.deepEqual(restored.savings,before.savings);
  assert.equal(calculate(restored,'2027-01-01').fact,fact);
 }
 assert.deepEqual(s,before);
 const fresh=initialState('2027-01-01');
 assert.equal(hasLocalEdits(fresh),false);
 setCentsMode(fresh.settings,'primary');assert.equal(hasLocalEdits(fresh),true);
 setCentsMode(fresh.settings,'none');assert.equal(hasLocalEdits(fresh),false);
});
