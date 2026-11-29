// TASK-103 (D-094): generates tests/fixtures/food-safety-parity-history.json, the storage-history
// parity cases. `expected` is the shared module's own verdict in Node (node tests/fixtures/
// food-safety-parity-history-gen.js); the browser spec (tests/food-safety-parity.spec.js) and the
// Worker's Node test (workers/conversational-bridge/test/food-safety-parity.node.js) both check every
// case against it, so app and chat give the same answer. The meaning of the verdicts is checked by
// hand-computed tests in workers/conversational-bridge/test/storage-history.node.js.
'use strict';
const fs = require('fs');
const path = require('path');
require('../../shared/foodSafety.js');
require('./food-safety-parity-eval.js');

const FoodSafety = globalThis.MealPrepFoodSafety;
const { evaluateCase } = globalThis.FoodSafetyParity;
const TODAYS = ['2026-11-26', '2026-12-31', '2028-02-29'];

// One known name per D-093 safety type whose shared class matches it, plus a cooked leftover.
const LOTS = [
  { key: 'poultry', name: 'Chicken Breast', category: 'Protein', shelfLifeDays: 2, limit: 2 },
  { key: 'seafood', name: 'Tilapia', category: 'Protein', shelfLifeDays: 2, limit: 2 },
  { key: 'whole-cut', name: 'Pork Chop', category: 'Protein', shelfLifeDays: 3, limit: 3 },
  { key: 'cured', name: 'Ham', category: 'Protein', shelfLifeDays: 7, limit: 3 },
  { key: 'cooked', name: 'Leftover Adobo', category: '', shelfLifeDays: 4, limit: 4 }
];
const METHODS = ['fridge', 'cold-water', 'microwave'];

const cases = [];
function add(id, record, note) {
  cases.push({ id, kind: 'pantry', note, record });
}

for (const lot of LOTS) {
  const base = { name: lot.name, category: lot.category, quantity: 1, unit: 'kg', shelfLifeDays: lot.shelfLifeDays, purchaseDate: '@-30' };
  for (const method of METHODS) {
    for (let used = 0; used <= lot.limit + 1; used += 1) {
      for (const since of [0, -1]) {
        add(lot.key + '-' + method + '-used' + used + '-since' + since,
          Object.assign({}, base, { storage: 'fridge', fridgeDaysUsed: used, fridgeSince: '@' + since, thawMethod: method }),
          'complete history, thawed ' + (since === 0 ? 'today' : 'yesterday'));
      }
    }
  }
  // Longer in the fridge after a fridge thaw: the shared limit counts every fridge day.
  add(lot.key + '-fridge-used1-since-limit', Object.assign({}, base, { storage: 'fridge', fridgeDaysUsed: 1, fridgeSince: '@-' + lot.limit, thawMethod: 'fridge' }), 'past the limit after the thaw');
  // No thawMethod recorded: the normal fridge clock.
  add(lot.key + '-no-method', Object.assign({}, base, { storage: 'fridge', fridgeDaysUsed: 0, fridgeSince: '@-1' }), 'no thawMethod');
  // Freezer: history read only for the unsafe-before-freeze rule.
  for (const used of [0, lot.limit - 1, lot.limit, lot.limit + 1]) {
    add(lot.key + '-freezer-used' + used, Object.assign({}, base, { storage: 'freezer', fridgeDaysUsed: used, frozenOn: '@-5' }), 'in the freezer');
  }
  // Invalid or incomplete history: the purchase-date clock (purchaseDate @-30: expired; @0: fresh).
  const invalid = {
    'used-negative': { fridgeDaysUsed: -1, fridgeSince: '@0', thawMethod: 'fridge' },
    'used-fraction': { fridgeDaysUsed: 1.5, fridgeSince: '@0', thawMethod: 'fridge' },
    'used-text': { fridgeDaysUsed: '1', fridgeSince: '@0', thawMethod: 'fridge' },
    'since-future': { fridgeDaysUsed: 0, fridgeSince: '@1', thawMethod: 'fridge' },
    'since-malformed': { fridgeDaysUsed: 0, fridgeSince: '2026-02-30', thawMethod: 'fridge' },
    'since-not-a-day': { fridgeDaysUsed: 0, fridgeSince: '2026-11-26T00:00:00Z', thawMethod: 'fridge' },
    'since-missing': { fridgeDaysUsed: 0, thawMethod: 'fridge' },
    'used-missing': { fridgeSince: '@0', thawMethod: 'fridge' },
    'method-unknown': { fridgeDaysUsed: 0, fridgeSince: '@0', thawMethod: 'sun' }
  };
  for (const [key, fields] of Object.entries(invalid)) {
    add(lot.key + '-invalid-' + key, Object.assign({}, base, { storage: 'fridge' }, fields), 'invalid history: purchase-date clock');
    add(lot.key + '-invalid-' + key + '-fresh', Object.assign({}, base, { storage: 'fridge', purchaseDate: '@0' }, fields), 'invalid history, bought today');
  }
  add(lot.key + '-since-before-bought', Object.assign({}, base, { storage: 'fridge', purchaseDate: '@0', fridgeDaysUsed: 0, fridgeSince: '@-1', thawMethod: 'fridge' }), 'fridgeSince before purchase: conflicting');
  add(lot.key + '-no-bought-date', Object.assign({}, base, { storage: 'fridge', purchaseDate: undefined, fridgeDaysUsed: 0, fridgeSince: '@0', thawMethod: 'fridge' }), 'no bought date: conflicting');
  // A printed use-by still applies on a history lot.
  add(lot.key + '-printed-passed', Object.assign({}, base, { storage: 'fridge', fridgeDaysUsed: 0, fridgeSince: '@0', thawMethod: 'fridge', dateMode: 'expiry', expiryDate: '@-1' }), 'printed use-by passed');
}
// Not a fridge safety lot: history moves only the estimate's start (fridge storage), nothing else.
add('eggs-history-fridge', { name: 'Eggs', category: 'Protein', storage: 'fridge', quantity: 6, unit: 'pieces', shelfLifeDays: 35, purchaseDate: '@-60', fridgeDaysUsed: 2, fridgeSince: '@-1', thawMethod: 'cold-water' }, 'no fridge limit');
add('garlic-history-freezer', { name: 'Garlic (Bawang)', category: 'Vegetable', storage: 'freezer', quantity: 1, unit: 'g', shelfLifeDays: 90, purchaseDate: '@-60', fridgeDaysUsed: 9, frozenOn: '@-10' }, 'no fridge limit, freezer');

for (const c of cases) {
  // undefined fields are dropped by JSON; keep the key out explicitly.
  Object.keys(c.record).forEach((key) => { if (c.record[key] === undefined) delete c.record[key]; });
  c.expected = {};
  for (const today of TODAYS) c.expected[today] = evaluateCase(FoodSafety, c, today);
}

const out = {
  description: 'TASK-103 (D-094) storage-history parity fixture. Records carry fridgeDaysUsed / fridgeSince / frozenOn / ' +
    'thawMethod. expected = the shared module verdict generated in Node by food-safety-parity-history-gen.js; the browser ' +
    '(app load) and the Worker must both give exactly it. Dates: @N = today + N days. Records WITHOUT history fields are ' +
    'covered by food-safety-parity.json, which this task does not change.',
  todays: TODAYS,
  cases
};
// One case per line keeps the file reviewable.
const body = '{\n "description": ' + JSON.stringify(out.description) + ',\n "todays": ' + JSON.stringify(out.todays) +
  ',\n "cases": [\n' + out.cases.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}\n';
fs.writeFileSync(path.join(__dirname, 'food-safety-parity-history.json'), body);
console.log(cases.length + ' cases');
