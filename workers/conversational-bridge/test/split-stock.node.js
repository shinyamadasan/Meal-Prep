import test from 'node:test';
import assert from 'node:assert/strict';
import { splitStock } from '../src/operations/splitStock.js';
import { listInventoryWithSafety } from '../src/operations/inventory.js';

const TODAY = '2026-12-03';
const STAMP = '2026-12-02T00:00:00.000Z';
const NOW = Date.parse('2026-12-03T15:00:00.000Z');
function lot(extra = {}) {
  return Object.assign({ id: 'chicken', name: 'Chicken Breast', foodType: 'raw-poultry', quantity: 1000, unit: 'g',
    category: 'Protein', staple: false, storage: 'fridge', purchaseDate: '2026-12-02', shelfLifeDays: 2, updatedAt: STAMP }, extra);
}
function seed(record = lot()) {
  return { pantry: [record, lot({ id: 'other', quantity: 42 })], deletions: { pantry: { prior: STAMP }, cookedMeals: { keep: STAMP } },
    recipes: [{ id: 'recipe', nested: { keep: true } }], cookedMeals: [{ id: 'ready' }], mealConsumptions: [{ id: 'event' }], revision: 'rev' };
}
function options() {
  let i = 0;
  return { today: TODAY, nowMs: NOW, generateId: () => 'portion-' + (++i) };
}
function run(doc, portions = 4, opts = options()) {
  return splitStock(doc, { ingredientId: 'chicken', portions }, opts);
}
function refused(doc, code, portions = 4) {
  const before = structuredClone(doc);
  assert.throws(() => run(doc, portions), (error) => error.detail?.code === code);
  assert.deepEqual(doc, before);
}

test('four portions conserve measured stock atomically without consumption or preparation', () => {
  const doc = seed();
  const before = structuredClone(doc);
  const r = run(doc);
  assert.equal(r.records.length, 4);
  assert.deepEqual(r.records.map((p) => p.quantity), [250, 250, 250, 250]);
  assert.equal(r.records.reduce((sum, p) => sum + p.quantity, 0), 1000);
  assert.equal(r.pantry.some((p) => p.id === 'chicken'), false);
  assert.equal(r.deletionsPantry.chicken, new Date(NOW).toISOString());
  assert.equal(r.deletionsPantry.prior, STAMP);
  assert.deepEqual(r.write.fieldPaths, ['pantry', 'deletions.pantry']);
  assert.deepEqual(Object.keys(r.write.fields).sort(), ['deletions', 'pantry']);
  assert.deepEqual(Object.keys(r.write.fields.deletions), ['pantry']);
  assert.equal(r.pantry[0], doc.pantry[1]);
  for (const record of r.records) {
    const { id, quantity, updatedAt, ...metadata } = record;
    const { id: oldId, quantity: oldQuantity, updatedAt: oldStamp, ...oldMetadata } = before.pantry[0];
    assert.deepEqual(metadata, oldMetadata);
    assert.equal(Object.hasOwn(record, 'prepared'), false);
  }
  assert.deepEqual(doc, before);
});

test('prepared-raw and nested metadata are inherited without aliasing the source', () => {
  const doc = seed(lot({ prepared: true, notes: { note: ['marinated'] } }));
  const r = run(doc);
  assert.equal(r.records[0].prepared, true);
  r.records[0].notes.note.push('changed');
  assert.deepEqual(doc.pantry[0].notes, { note: ['marinated'] });
  assert.deepEqual(r.records[1].notes, { note: ['marinated'] });
});

test('printed use-by, purchase date and complete freeze/thaw history retain identical safety clocks', () => {
  for (const thawMethod of ['fridge', 'cold-water', 'microwave']) {
    const record = lot({ purchaseDate: '2026-11-20', expiryDate: TODAY, dateMode: 'expiry', printedDateKind: 'use-by',
      fridgeDaysUsed: 1, fridgeSince: TODAY, frozenOn: '2026-11-21', thawMethod, historyAt: STAMP, historyPurchaseDate: '2026-11-20' });
    const r = run(seed(record));
    const safety = listInventoryWithSafety([record], TODAY)[0].safety;
    for (const portion of r.records) {
      for (const key of ['purchaseDate', 'expiryDate', 'dateMode', 'printedDateKind', 'fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod', 'historyPurchaseDate']) {
        assert.equal(portion[key], record[key]);
      }
      assert.equal(portion.historyAt, portion.updatedAt);
      assert.deepEqual(listInventoryWithSafety([portion], TODAY)[0].safety, safety);
      assert.equal(listInventoryWithSafety([portion], '2026-12-04')[0].safety.usable, false);
    }
  }
});

test('decimal conservation does not introduce rounded amounts or underflow', () => {
  for (const [quantity, portions, each] of [[0.3, 3, 0.1], [0.7, 10, 0.07], [1, 32, 0.03125], [1e-10, 4, 2.5e-11]]) {
    const r = run(seed(lot({ quantity })), portions);
    assert.ok(r.records.every((p) => p.quantity === each));
  }
  refused(seed(lot({ quantity: 1 })), 'invalid_split', 3);
  refused(seed(lot({ quantity: Number.MIN_VALUE })), 'invalid_split', 4);
});

test('unknown amounts, units, invalid counts and unreadable records never write', () => {
  for (const quantity of [undefined, null, 0, -1, Number.MAX_SAFE_INTEGER + 1]) refused(seed(lot({ quantity })), 'presence_only');
  assert.throws(() => run(seed(lot({ unit: 'unknown' }))), /unsupported_unit/);
  for (const portions of [0, 1, 33, 2.5, '4', null, NaN, Infinity]) refused(seed(), 'invalid_split', portions);
  refused(seed(lot({ name: { invalid: true } })), 'invalid_record');
  refused(seed(lot({ staple: true })), 'presence_only');
  assert.throws(() => splitStock(seed(), { ingredientId: 'chicken', portions: 4, path: 'recipes' }, options()), /Unknown split field/);
});

test('expired, frozen, unsafe storage, cooked and stale-history lots refuse conservatively', () => {
  refused(seed(lot({ purchaseDate: '2026-11-29' })), 'expired_input');
  refused(seed(lot({ expiryDate: '2026-12-02', dateMode: 'expiry' })), 'expired_input');
  refused(seed(lot({ storage: 'freezer', purchaseDate: TODAY, fridgeDaysUsed: 0, frozenOn: TODAY, historyAt: STAMP })), 'thaw_first');
  // The existing read can already reject unsafe storage or cooked classification.
  assert.throws(() => run(seed(lot({ storage: 'counter' }))));
  assert.throws(() => run(seed(lot({ foodType: 'cooked' }))));
  refused(seed(lot({ fridgeDaysUsed: 0, fridgeSince: TODAY, historyAt: 'stale' })), 'needs_storage_history');
  refused(seed(lot({ fridgeDaysUsed: 0, fridgeSince: TODAY, frozenOn: '2026-12-02', thawMethod: 'cold-water', historyAt: STAMP,
    purchaseDate: '2026-12-01', historyPurchaseDate: '2026-12-02' })), 'needs_storage_history');
  refused(seed(lot({ fridgeDaysUsed: 0, fridgeSince: '2026-12-02', thawMethod: 'microwave', historyAt: STAMP })), 'expired_input');
});

test('IDs cannot collide with live, deleted or generated lots or escape a record segment', () => {
  for (const id of ['chicken', 'other', 'prior', '__proto__', 'constructor', 'a/b', 'a.b', '', 'has space', 42]) {
    const doc = seed();
    const before = structuredClone(doc);
    assert.throws(() => run(doc, 4, { ...options(), generateId: () => id }), /generated lot ID/);
    assert.deepEqual(doc, before);
  }
  assert.throws(() => run(seed(), 4, { ...options(), generateId: () => 'duplicate' }), /generated lot ID/);
  assert.throws(() => run(seed(), 4, { today: TODAY, nowMs: NOW }), /ID generator/);
});

test('missing, tombstoned or duplicate sources cannot be split', () => {
  const doc = seed();
  doc.deletions.pantry.chicken = STAMP;
  assert.throws(() => run(doc), (error) => error.code === 'not_found');
  assert.throws(() => splitStock(seed(), { ingredientId: 'missing', portions: 4 }, options()), (error) => error.code === 'not_found');
  const duplicate = seed();
  duplicate.pantry.push(lot());
  refused(duplicate, 'invalid_record');
});
