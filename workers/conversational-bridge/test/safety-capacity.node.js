import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import * as inventory from '../src/operations/inventory.js';
import { planChanges } from '../src/operations/applyChanges.js';
import { capacityCases, capacityDays, capacityResult } from './support/capacityCases.js';
import acceptedBridge from '../../../tests/support/accepted-bridge.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const oracle = JSON.parse(readFileSync(new URL('./fixtures/safety-capacity-oracle.json', import.meta.url), 'utf8'));
const source = readFileSync(new URL('../../../shared/foodSafety.js', import.meta.url), 'utf8');

test('complete results preserve the immutable oracle except expired printed staple availability', async () => {
  assert.equal(oracle.baseline, '895022ff5bcb77999f6258e7eadea0937399b667');
  // Load both pure safety and inventory from accepted 9de34e3, independently of the
  // implementation under test. It must still reproduce every original oracle digest.
  let baselineInventory;
  let baselineFoodSafety;
  try {
    baselineInventory = await acceptedBridge.importAcceptedBridge('inventory');
    baselineFoodSafety = globalThis.MealPrepFoodSafety;
  } finally {
    globalThis.MealPrepFoodSafety = FoodSafety;
  }
  const records = capacityCases();
  assert.equal(records.length, oracle.records);
  const changed = { available: 0, registration: 0 };
  for (const today of capacityDays) {
    const baseline = records.map(record => capacityResult(baselineFoodSafety, baselineInventory, record, today));
    const digest = createHash('sha256');
    for (const result of baseline) digest.update(JSON.stringify(result) + '\n');
    assert.equal(digest.digest('hex'), oracle.days[today], today + ' accepted baseline');
    for (const scoped of [false, true]) {
      const evaluate = () => {
        records.forEach((record, index) => {
          const previous = baseline[index];
          const expected = { ...previous };
          // Only a valid past printed use-by (including legacy unspecified kind), on
          // an independently classified staple, may change true availability to false.
          // Best-before, unknown dates, labels, safety clocks and every other field stay exact.
          const expiryDay = record?.dateMode === 'expiry' ? baselineFoodSafety.stockCalendarDay(record.expiryDate) : null;
          const todayDay = baselineFoodSafety.stockCalendarDay(today);
          const expiredPrintedStaple = expiryDay != null && todayDay != null && expiryDay < todayDay &&
            record.printedDateKind !== 'best-before' && baselineFoodSafety.isStaple(record);
          for (const field of ['available', 'registration']) {
            if (expiredPrintedStaple && previous[field].value === true) {
              expected[field] = { value: false };
              if (!scoped) changed[field]++;
            }
          }
          const actual = capacityResult(FoodSafety, inventory, record, today);
          assert.deepEqual(actual, expected, today + ' record=' + index + ' scoped=' + scoped);
        });
      };
      if (scoped) FoodSafety.withPantryEvaluation(evaluate);
      else evaluate();
    }
  }
  assert.deepEqual(changed, { available: 121, registration: 124 });
});

test('one evaluation scope observes intermediate lot edits, thaw changes, day rollover and undo', () => {
  const base = { id: 'mutable', name: 'Pork mince', category: 'Protein', storage: 'fridge', quantity: 1, unit: 'kg', purchaseDate: '2026-11-27' };
  const steps = [
    { record: base, today: '2026-11-27' },
    { record: { ...base, quantity: 0 }, today: '2026-11-27' },
    { record: { ...base, name: 'Canned chicken', foodType: 'pantry' }, today: '2026-11-30' },
    { record: { ...base, storage: 'freezer', fridgeDaysUsed: 4 }, today: '2026-11-30' },
    { record: { ...base, fridgeDaysUsed: 0, fridgeSince: '2026-11-27', thawMethod: 'microwave' }, today: '2026-11-28' },
    { record: base, today: '2026-11-27' }
  ];
  const expected = steps.map(step => capacityResult(FoodSafety, inventory, step.record, step.today));
  const mutable = {};
  FoodSafety.withPantryEvaluation(() => {
    steps.forEach((step, index) => {
      Object.keys(mutable).forEach(key => delete mutable[key]);
      Object.assign(mutable, step.record);
      assert.deepEqual(capacityResult(FoodSafety, inventory, mutable, step.today), expected[index]);
    });
  });
});

test('combined evaluation preserves complete answers and does not retain mutable lot/day state', () => {
  const p = { name: 'Pork mince', category: 'Protein', storage: 'fridge', quantity: 1, purchaseDate: '2026-11-27' };
  for (const today of ['2026-11-27', '2026-11-29', '2026-11-30']) {
    for (const change of [{}, { quantity: 0 }, { stockLevel: 'empty' }, { storage: 'freezer', fridgeDaysUsed: 4 },
      { storage: 'fridge', stockLevel: 'full', quantity: 1, fridgeSince: '2026-11-27', fridgeDaysUsed: 0, thawMethod: 'microwave' }]) {
      Object.assign(p, change);
      assert.deepEqual(FoodSafety.evaluatePantryLot(p, today), {
        signal: FoodSafety.pantryDateSignal(p, today), available: FoodSafety.pantryLotAvailable(p, today),
        fridge: FoodSafety.pantryFridgeSafety(p, today)
      });
    }
  }
});

test('evaluation parses a repeated primitive day once, releases after errors and bounds memory without truncating inputs', () => {
  let dates = 0;
  class CountingDate extends Date { constructor(...args) { super(...args); dates++; } }
  const context = vm.createContext({ Date: CountingDate });
  vm.runInContext(source, context);
  const core = context.MealPrepFoodSafety;
  dates = 0;
  core.withPantryEvaluation(() => {
    for (let i = 0; i < 1000; i++) assert.equal(core.stockCalendarDay('2026-11-27'), 20784);
  });
  assert.equal(dates, 1, 'repeated parsing must be eliminated, not merely made slightly faster');
  assert.throws(() => core.withPantryEvaluation(() => { core.stockCalendarDay('2026-11-27'); throw new Error('scope failure'); }));
  const before = dates;
  core.stockCalendarDay('2026-11-27');
  assert.equal(dates, before + 1, 'no cache survives its evaluation scope');
  core.withPantryEvaluation(() => {
    for (let i = 1; i < 500; i++) {
      const day = new Date(Date.UTC(2026, 0, i)).toISOString().slice(0, 10);
      assert.equal(core.stockCalendarDay(day), Date.parse(day) / 86400000);
    }
  });
});

test('name-rule results are not shared mutable cache objects', () => {
  FoodSafety.withPantryEvaluation(() => {
    const first = FoodSafety.nameWordRule('Pork mince');
    const expected = { ...first };
    first.days = 999;
    assert.deepEqual(FoodSafety.nameWordRule('Pork mince'), expected);
    assert.equal(FoodSafety.nameWordRule('Canned chicken'), null);
  });
});

test('batch evaluation reuses primitive work across steps and releases its scope on refusal', () => {
  const OriginalDate = globalThis.Date;
  let dates = 0;
  globalThis.Date = class extends OriginalDate { constructor(...args) { super(...args); dates++; } };
  try {
    const plans = Array.from({ length: 10 }, () => ({ apply() {
      const day = FoodSafety.stockCalendarDay('2026-11-27');
      return { write: null, result: () => ({ day }) };
    } }));
    const operations = plans.map(() => ({ tool: 'set_inventory_quantity' }));
    const result = planChanges({ revision: 5, pantry: [], deletions: {} }, plans, operations, error => error);
    assert.equal(result.results.length, 10);
    assert.ok(result.results.every(step => step.result.day === 20784));
    assert.equal(dates, 1, 'one batch must not parse the same primitive once per operation');
    assert.throws(() => planChanges({ revision: 5, pantry: [], deletions: {} }, [{ apply() {
      FoodSafety.stockCalendarDay('2026-11-27');
      throw new Error('refused');
    } }], [{ tool: 'convert_stock' }], error => error), /refused/);
    const before = dates;
    FoodSafety.stockCalendarDay('2026-11-27');
    assert.equal(dates, before + 1, 'refusal must not retain evaluation state');
  } finally { globalThis.Date = OriginalDate; }
});
