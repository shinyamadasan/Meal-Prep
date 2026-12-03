import test from 'node:test';
import assert from 'node:assert/strict';
import { setReadyFoodStorage } from '../src/operations/readyFoodStorage.js';
import { listReadyFoodWithSafety } from '../src/operations/readyFood.js';

const TODAY = '2026-12-03';
const STAMP = '2026-12-02T00:00:00.000Z';
const NOW = Date.parse('2026-12-03T15:00:00.000Z');
const OPTS = { today: TODAY, nowMs: NOW };
function batch(extra = {}) {
  return Object.assign({ id: 'rice', name: 'Rice and chicken', cookedDate: '2026-12-02', source: 'leftovers', recipeId: 'recipe',
    storage: 'fridge', fridgeLife: 3, freezerLife: 90, initialPortions: 6, portionsRemaining: 4, updatedAt: STAMP,
    nutrition: { calories: 500 }, custom: { note: ['keep'] } }, extra);
}
function seed(record = batch()) {
  return { cookedMeals: [record, batch({ id: 'other' })], pantry: [{ id: 'raw', quantity: 1000 }], recipes: [{ id: 'recipe' }],
    mealConsumptions: [{ id: 'ate2', cookedMealId: 'rice', servings: 2, consumedDate: TODAY }],
    deletions: { cookedMeals: { prior: STAMP }, pantry: { rawRemoved: STAMP } }, revision: 'revision' };
}
function run(doc, storage = 'freezer') {
  return setReadyFoodStorage(doc, { cookedMealId: 'rice', storage }, OPTS);
}
function refused(doc, code, storage = 'freezer') {
  const before = structuredClone(doc);
  assert.throws(() => run(doc, storage), (error) => error.detail?.code === code);
  assert.deepEqual(doc, before);
}

test('freeze four remaining from six cooked portions: only storage and updatedAt change', () => {
  const doc = seed();
  const original = structuredClone(doc);
  const result = run(doc);
  assert.equal(result.record.initialPortions, 6);
  assert.equal(result.record.portionsRemaining, 4);
  assert.equal(result.item.servingsRemaining, 4);
  assert.equal(result.item.storage, 'freezer');
  assert.equal(result.item.cookedDate, '2026-12-02');
  assert.equal(result.record.updatedAt, new Date(NOW).toISOString());
  const { storage, updatedAt, ...metadata } = result.record;
  const { storage: oldStorage, updatedAt: oldStamp, ...oldMetadata } = original.cookedMeals[0];
  assert.deepEqual(metadata, oldMetadata);
  assert.deepEqual(result.write, { fieldPaths: ['cookedMeals'], fields: { cookedMeals: result.cookedMeals } });
  assert.equal(result.cookedMeals.length, 2);
  assert.equal(result.cookedMeals[1], doc.cookedMeals[1]);
  assert.deepEqual(doc, original);
  result.record.custom.note.push('new');
  assert.deepEqual(doc.cookedMeals[0].custom.note, ['keep']);
});

test('same-storage move is an idempotent no-op and keeps its timestamp', () => {
  for (const storage of ['fridge', 'freezer']) {
    const doc = seed(batch({ storage }));
    const result = run(doc, storage);
    assert.equal(result.write, null);
    assert.equal(result.unchanged, true);
    assert.equal(result.record, doc.cookedMeals[0]);
    assert.equal(result.cookedMeals, doc.cookedMeals);
    assert.equal(result.item.updatedAt, STAMP);
  }
});

test('expired fridge food cannot become usable through freezing', () => {
  refused(seed(batch({ cookedDate: '2026-11-28' })), 'input_not_usable');
  refused(seed(batch({ cookedDate: '2026-11-28' })), 'input_not_usable', 'fridge');
  const lastDay = seed(batch({ cookedDate: '2026-11-30' }));
  assert.equal(listReadyFoodWithSafety(lastDay.cookedMeals, TODAY)[0].safety.daysLeft, 0);
  assert.equal(run(lastDay).record.cookedDate, '2026-11-30');
});

test('freezer to fridge uses the original cooked clock, refusing expired or unknown destination', () => {
  const recent = seed(batch({ storage: 'freezer', cookedDate: '2026-12-01' }));
  const result = run(recent, 'fridge');
  assert.equal(result.record.cookedDate, '2026-12-01');
  assert.equal(result.item.safety.daysLeft, 1);
  refused(seed(batch({ storage: 'freezer', cookedDate: '2026-11-01' })), 'storage_not_usable', 'fridge');
  refused(seed(batch({ storage: 'freezer', fridgeLife: 'unreadable' })), 'storage_not_usable', 'fridge');
});

test('freezer quality limits and accepted no-quality-window rule retain shared semantics', () => {
  refused(seed(batch({ storage: 'freezer', cookedDate: '2026-08-01' })), 'input_not_usable', 'fridge');
  const noWindow = seed(batch({ freezerLife: null }));
  assert.equal(run(noWindow).item.safety.reason, 'no-quality-window');
  refused(seed(batch({ freezerLife: -1, cookedDate: TODAY })), 'storage_not_usable');
  refused(seed(batch({ freezerLife: 1e20 })), 'storage_not_usable');
});

test('unknown, future and unreadable sources or empty batches cannot move', () => {
  for (const extra of [{ cookedDate: null }, { cookedDate: '2026-02-30' }, { cookedDate: '2026-12-04' },
    { source: 'unrecognized' }, { name: { bad: true } }, { portionsRemaining: 0 }, { portionsRemaining: 1.5 },
    { storage: 'counter' }, { fridgeLife: 'unreadable' }]) {
    refused(seed(batch(extra)), 'input_not_usable');
  }
});

test('missing, duplicate and tombstoned sources are refused without edits', () => {
  const missing = seed();
  missing.cookedMeals.shift();
  assert.throws(() => run(missing), (error) => error.code === 'not_found');
  const deleted = seed();
  deleted.deletions.cookedMeals.rice = STAMP;
  assert.throws(() => run(deleted), (error) => error.code === 'not_found');
  const duplicates = seed();
  duplicates.cookedMeals.push(batch());
  refused(duplicates, 'invalid_record');
});

test('input cannot select a write path or change quantities or dates', () => {
  for (const storage of [null, undefined, 'counter', 'Freezer', {}, 4]) {
    assert.throws(() => setReadyFoodStorage(seed(), { cookedMealId: 'rice', storage }, OPTS), (error) => error.detail?.code === 'invalid_storage');
  }
  for (const cookedMealId of [null, '', '  ', 42, {}]) {
    assert.throws(() => setReadyFoodStorage(seed(), { cookedMealId, storage: 'freezer' }, OPTS), /cookedMealId must/);
  }
  for (const extra of [{ cookedDate: TODAY }, { portionsRemaining: 6 }, { path: 'pantry' }]) {
    assert.throws(() => setReadyFoodStorage(seed(), { cookedMealId: 'rice', storage: 'freezer', ...extra }, OPTS), /Unknown storage field/);
  }
  assert.throws(() => setReadyFoodStorage(seed(), { cookedMealId: 'rice', storage: 'freezer' }, { today: TODAY, nowMs: Infinity }), /finite clock/);
});
