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
// '@-N' -> -N, so relative days compare as numbers (as strings '@-1' < '@-3', the wrong way round).
function relDay(rel) {
  return Number(rel.slice(1));
}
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

  // TASK-103 review 1 (D-094 addendum, S3): a bought date later than fridgeSince or frozenOn is
  // conflicting history, read by the stricter of the history and purchase-date clocks.
  for (const [bought, since, used] of [['@-1', '@-2', 0], ['@0', '@-1', 1], ['@-1', '@-3', 0], ['@-2', '@-3', 1]]) {
    add(lot.key + '-conflict-since' + since.slice(1) + '-bought' + bought.slice(1) + '-used' + used,
      Object.assign({}, base, { storage: 'fridge', purchaseDate: bought, fridgeDaysUsed: used, fridgeSince: since, thawMethod: 'fridge' }),
      'fridgeSince before the bought date: stricter clock');
  }
  for (const [bought, frozen, since, used] of [['@-2', '@-5', '@0', 0], ['@-1', '@-4', '@-1', 0], ['@-3', '@-4', '@0', 1], ['@-1', '@-1', '@0', 0]]) {
    add(lot.key + '-conflict-frozen' + frozen.slice(1) + '-bought' + bought.slice(1) + '-since' + since.slice(1) + '-used' + used,
      Object.assign({}, base, { storage: 'fridge', purchaseDate: bought, fridgeDaysUsed: used, fridgeSince: since, frozenOn: frozen, thawMethod: 'fridge' }),
      frozen < bought ? 'frozenOn before the bought date: stricter clock' : 'frozenOn on the bought date: not conflicting');
  }
  add(lot.key + '-conflict-quick', Object.assign({}, base, { storage: 'fridge', purchaseDate: '@0', fridgeDaysUsed: 0, fridgeSince: '@-1', thawMethod: 'cold-water' }), 'conflicting and quick thaw');

  // TASK-103 review 1: a chat-frozen lot the app moved back to the fridge (fridgeDaysUsed and frozenOn,
  // no fridgeSince) never reads fewer days than recorded plus the days since its recorded freeze.
  for (const [bought, frozen, used] of [['@0', '@0', 2], ['@-1', '@-1', 1], ['@-1', '@-1', 0], ['@0', null, 1], ['@-2', '@-1', 3], ['@-3', '@-1', 1]]) {
    const fields = { storage: 'fridge', purchaseDate: bought, fridgeDaysUsed: used };
    if (frozen) fields.frozenOn = frozen;
    add(lot.key + '-app-thawed-bought' + bought.slice(1) + (frozen ? '-frozen' + frozen.slice(1) : '-no-frozenOn') + '-used' + used,
      Object.assign({}, base, fields), 'moved back to the fridge in the app: recorded days count');
  }

  // TASK-103 review 1 (MF-3): a lot refrozen (in the app) after a cold-water or microwave thaw.
  for (const method of METHODS) {
    for (const [key, fields] of Object.entries({
      'no-frozenOn': { fridgeDaysUsed: 0, fridgeSince: '@-3' },
      'no-frozenOn-thawed-today': { fridgeDaysUsed: 1, fridgeSince: '@0' },
      'no-used': { fridgeSince: '@-3' },
      'frozenOn-same-day': { fridgeDaysUsed: 0, fridgeSince: '@-3', frozenOn: '@-3' },
      'frozenOn-later': { fridgeDaysUsed: 1, fridgeSince: '@-3', frozenOn: '@-2' },
      'frozenOn-earlier': { fridgeDaysUsed: 0, fridgeSince: '@-3', frozenOn: '@-6' },
      'since-invalid': { fridgeDaysUsed: 0, fridgeSince: '2026-02-30' },
      'no-since': { fridgeDaysUsed: 0 }
    })) {
      add(lot.key + '-refrozen-' + method + '-' + key, Object.assign({}, base, { storage: 'freezer', thawMethod: method }, fields),
        'in the freezer after a ' + method + ' thaw');
    }
  }
  // Thawed again in the app (back in the fridge, old fridgeSince): the quick thaw ended long ago.
  add(lot.key + '-refrozen-cold-water-app-thawed', Object.assign({}, base, { storage: 'fridge', thawMethod: 'cold-water', fridgeDaysUsed: 0, fridgeSince: '@-3' }), 'app thawed it again');

  // TASK-103 review 2 (S-2): a lot with storage history the app put on the counter is not usable
  // (unsafe-storage); with history the shared rules cannot read, as before (records with no history
  // fields at all are the original fixture's: unchanged).
  for (const [key, fields] of Object.entries({
    'thawed-today': { fridgeDaysUsed: 0, fridgeSince: '@0', thawMethod: 'fridge', purchaseDate: '@0' },
    'thawed-fresh-long-ago-bought': { fridgeDaysUsed: 0, fridgeSince: '@0', thawMethod: 'fridge' },
    'frozen-from-chat': { fridgeDaysUsed: 1, frozenOn: '@-2', purchaseDate: '@-3' },
    'used-only': { fridgeDaysUsed: 0, purchaseDate: '@0' },
    'method-only': { thawMethod: 'cold-water', fridgeSince: '@-1', purchaseDate: '@-1' },
    'unsafe-before-freeze': { fridgeDaysUsed: lot.limit + 1, frozenOn: '@-2', purchaseDate: '@-9' },
    'invalid-used-control': { fridgeDaysUsed: '1', purchaseDate: '@0' },
    'invalid-method-control': { thawMethod: 'sun', fridgeSince: '@0', purchaseDate: '@0' }
  })) {
    add(lot.key + '-counter-' + key, Object.assign({}, base, { storage: 'counter' }, fields),
      key.endsWith('-control') ? 'on the counter, no readable history: as before' : 'on the counter with storage history: unsafe storage');
  }

  // TASK-103 review 3 (MF-1): historyPurchaseDate is the bought date the history counts from. A
  // purchaseDate the app moved EARLIER adds days the history never counted: read as fridge days (the
  // stricter of history + those days and the bought-date clock). Equal, later, missing or invalid:
  // as before.
  for (const [bought, counted, since, used] of [['@-1', '@-1', '@0', 0], ['@-3', '@-1', '@0', 0], ['@-2', '@-1', '@0', 1],
    ['@-6', '@-1', '@0', 0], ['@-4', '@-2', '@-1', 0], ['@-1', '@-3', '@0', 0], ['@-2', '@-2', '@-1', 1]]) {
    add(lot.key + '-uncounted-bought' + bought.slice(1) + '-counted' + counted.slice(1) + '-since' + since.slice(1) + '-used' + used,
      Object.assign({}, base, { storage: 'fridge', purchaseDate: bought, historyPurchaseDate: counted, fridgeDaysUsed: used, fridgeSince: since, thawMethod: 'fridge' }),
      relDay(bought) < relDay(counted) ? 'bought date moved earlier than the history counts from: uncounted days are fridge days' : 'bought date not earlier: as before');
  }
  add(lot.key + '-uncounted-quick', Object.assign({}, base, { storage: 'fridge', purchaseDate: '@-3', historyPurchaseDate: '@0', fridgeDaysUsed: 0, fridgeSince: '@0', thawMethod: 'cold-water' }), 'uncounted days and a quick thaw');
  for (const [key, counted] of Object.entries({ 'counted-invalid': '2026-02-30', 'counted-not-a-day': 'x', 'counted-timestamp': '2026-11-26T00:00:00Z' })) {
    add(lot.key + '-uncounted-' + key, Object.assign({}, base, { storage: 'fridge', purchaseDate: '@-6', historyPurchaseDate: counted, fridgeDaysUsed: 0, fridgeSince: '@0', thawMethod: 'fridge' }), 'invalid historyPurchaseDate: as before');
  }
  // Incomplete history (the app moved a chat-frozen lot back to the fridge): the uncounted days are
  // added to the recorded floor.
  for (const [bought, counted, frozen, used] of [['@-3', '@-1', '@-1', 0], ['@-4', '@-2', '@-1', 1], ['@-2', '@-2', '@-1', 1]]) {
    add(lot.key + '-uncounted-app-thawed-bought' + bought.slice(1) + '-counted' + counted.slice(1) + '-used' + used,
      Object.assign({}, base, { storage: 'fridge', purchaseDate: bought, historyPurchaseDate: counted, fridgeDaysUsed: used, frozenOn: frozen }),
      'app-thawed chat freeze with a bought date moved earlier');
  }
  // In the freezer the read stays quality only (asked at the chat thaw), unless the recorded days pass the limit.
  for (const used of [0, lot.limit + 1]) {
    add(lot.key + '-uncounted-freezer-used' + used, Object.assign({}, base, { storage: 'freezer', purchaseDate: '@-6', historyPurchaseDate: '@-1', fridgeDaysUsed: used, frozenOn: '@-1' }), 'in the freezer with uncounted days');
  }
}
// Not a fridge safety lot: storage history on the counter changes nothing.
add('eggs-counter-history', { name: 'Eggs', category: 'Protein', storage: 'counter', quantity: 6, unit: 'pieces', shelfLifeDays: 35, purchaseDate: '@-1', fridgeDaysUsed: 0, fridgeSince: '@0', thawMethod: 'fridge' }, 'no fridge limit, counter');
// Not a fridge safety lot: a quick-thaw history in the freezer changes nothing.
add('eggs-refrozen-quick', { name: 'Eggs', category: 'Protein', storage: 'freezer', quantity: 6, unit: 'pieces', shelfLifeDays: 35, purchaseDate: '@-10', fridgeDaysUsed: 0, fridgeSince: '@-3', thawMethod: 'microwave' }, 'no fridge limit, freezer');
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
