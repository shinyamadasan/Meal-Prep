import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../../../shared/foodSafety.js';
import '../../../shared/shoppingRead.js';
const original = execFileSync('git',['show','7d8b11a:app.js'],{encoding:'utf8',maxBuffer:3e6});
function extract(name) {
 const start=original.indexOf('function '+name+'('), brace=original.indexOf('{',start);
 let end=brace+1, depth=1;
 while(depth) { if(original[end]==='{')depth++; if(original[end]==='}')depth--; end++; }
 return original.slice(start,end);
}
const names=['statedMinutes','normalizeIngredientName','ingredientNameSegments','hasIngredientIdentityModifier','ingredientMatchWords','ingredientNamesMatch','ingredientLineRole','normalizeUnit','stockUnitKey','groceryUnitsCompatible','groceryRowAmount','shouldRestockStaple','pantryMatchesForShop','isInPantry','groceryItemInPantry','groceryItemChecked'];
const constants=original.slice(original.indexOf('const SERVING_INGREDIENT_NOTE'),original.indexOf('function ingredientLineRole'))+original.slice(original.indexOf('const INGREDIENT_IDENTITY_MODIFIERS'),original.indexOf('function hasIngredientIdentityModifier'));
const aliases=original.slice(original.indexOf('const INGREDIENT_AVAILABILITY_ALIASES'),original.indexOf('function filterIngredients'));
const baseline=vm.createContext({ MealPrepFoodSafety:globalThis.MealPrepFoodSafety,
 INGREDIENT_DB:globalThis.MealPrepFoodSafety.INGREDIENT_DB,
 AppState:{pantry:[]}, pantryLotAvailable:p=>p.available, isStaple:p=>globalThis.MealPrepFoodSafety.isStaple(p) });
vm.runInContext(constants+names.map(extract).join('\n')+aliases,baseline);
const shared=globalThis.MealPrepShoppingRead;
const clone=x=>JSON.parse(JSON.stringify(x));

test('frozen stated-minutes parity preserves unknown, fallback and zero',()=>{
 for(const primary of [undefined,null,'',0,'0',5,'5',-1,'bad']) for(const legacy of [undefined,null,'',0,'0',12,'12',-1,'bad'])
  assert.equal(shared.statedMinutes(primary,legacy),baseline.statedMinutes(primary,legacy));
});
test('frozen pre-extraction matcher/role parity covers complete DB names and aliases',()=>{
 const db=globalThis.MealPrepFoodSafety.INGREDIENT_DB;
 const names=db.flatMap(row=>[row.name,...row.aliases||[]]).concat(['coconut milk','milk','Rice, for serving','Water','Salt (optional)','Boneless, skinless chicken thighs']);
 for(const a of names) {
  assert.equal(shared.ingredientLineRole({name:a}),baseline.ingredientLineRole({name:a}));
  for(const b of names) assert.equal(shared.ingredientNamesMatch(a,b),baseline.ingredientNamesMatch(a,b),a+' / '+b);
 }
});
test('frozen original shopping flags/amount/restock parity and zero mutation',()=>{
 const pantry=Object.freeze([
  Object.freeze({id:'a',name:'Rice',staple:true,stockLevel:'low',available:true}),
  Object.freeze({id:'b',name:'Garlic',staple:false,quantity:3,available:true}),
  Object.freeze({id:'c',name:'Milk',staple:false,available:false})]);
 baseline.AppState.pantry=pantry;
 for(const name of ['Rice','Garlic','Milk','Missing']) for(const userSet of [false,true]) for(const checked of [false,true]) for(const fromStaple of [false,true]) for(const custom of [false,true]) {
  const row=Object.freeze({name,userSet,checked,fromStaple,custom});
  assert.equal(shared.groceryItemInPantry(row,pantry,p=>p.available),baseline.groceryItemInPantry(row));
  assert.equal(shared.groceryItemChecked(row,pantry,p=>p.available),baseline.groceryItemChecked(row));
 }
 for(const unit of ['cup','cups','g','grams','jar','bag']) for(const other of ['cups','g','jar']) for(const quantity of [null,0,2]) {
  const row=Object.freeze({quantity,unit,plannedNeed:Object.freeze({quantity:3,unit:other})});
  assert.deepEqual(clone(shared.groceryRowAmount(row,shared.groceryUnitsCompatible)),clone(baseline.groceryRowAmount(row)));
 }
 for(const p of pantry) assert.equal(shared.shouldRestockStaple(p),baseline.shouldRestockStaple(p));
});
