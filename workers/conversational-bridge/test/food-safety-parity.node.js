// TASK-091: the Worker side of the food-safety parity check. The browser side is
// tests/food-safety-parity.spec.js; both evaluate tests/fixtures/food-safety-parity.json with
// the same evaluator, so passing both means the app and the Worker give identical verdicts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import hardExpiryExpected from '../../../tests/support/hard-expiry-expected.js';
import '../../../tests/fixtures/food-safety-parity-eval.js';

const sharedBeforeWorkerLoad = globalThis.MealPrepFoodSafety;
// Load the Worker the way production does: the shared rules arrive only through its own imports.
await import('../src/index.js');
const FoodSafety = globalThis.MealPrepFoodSafety;
const fixture = JSON.parse(readFileSync(new URL('../../../tests/fixtures/food-safety-parity.json', import.meta.url), 'utf8'));
const { evaluateCase } = globalThis.FoodSafetyParity;

test('the Worker loads the shared food-safety rules by side-effect import', () => {
  assert.equal(sharedBeforeWorkerLoad, undefined);
  assert.ok(FoodSafety, 'globalThis.MealPrepFoodSafety is defined after importing the Worker');
  assert.ok(Object.isFrozen(FoodSafety));
  for (const name of ['categoryShelfLife', 'stockIngredientEntry', 'stockFoodClass', 'stockCalendarDay',
    'daysLeftFrom', 'pantryDaysLeft', 'pantryFridgeSafety', 'pantryDateSignal', 'pantryLotAvailable',
    'isStaple', 'cookedShelfLife', 'cookedDateSignal', 'defaultInferStorage']) {
    assert.equal(typeof FoodSafety[name], 'function', name);
  }
  assert.ok(FoodSafety.INGREDIENT_DB.length > 100);
  assert.equal(FoodSafety.COOKED_FRIDGE_LIMIT, 4);
  assert.equal(FoodSafety.FRESHNESS_WARN_DAYS, 2);
});

test('the parity fixture covers the required cases', () => {
  assert.ok(fixture.cases.length >= 40, `${fixture.cases.length} cases`);
  assert.deepEqual(fixture.todays, ['2026-11-26', '2026-12-31', '2028-02-29']);
  const classes = new Set(fixture.cases.flatMap((c) =>
    Object.values(c.expected).map((e) => e.fridge && e.fridge.safetyClass).filter(Boolean)));
  const ruleClasses = new Set(FoodSafety.FRIDGE_SAFETY_LIMITS.map((rule) => rule.safetyClass));
  assert.deepEqual([...classes].sort(), [...ruleClasses].sort());
});

for (const today of fixture.todays) {
  test(`Node verdicts match the fixture for today = ${today} (shared default storage path)`, () => {
    for (const testCase of fixture.cases) {
      const expected = hardExpiryExpected.expectedAfterHardExpiryCorrection(testCase, today, true);
      assert.deepEqual(evaluateCase(FoodSafety, testCase, today), expected, testCase.id);
    }
  });
}

test('without a storage location the shared default verdict is unknown and never usable', () => {
  const unknown = fixture.cases.filter((c) => c.defaultStorageUnknown);
  assert.ok(unknown.length >= 3);
  for (const testCase of unknown) {
    for (const today of fixture.todays) {
      const result = evaluateCase(FoodSafety, testCase, today);
      assert.equal(result.signal.kind, 'unknown', testCase.id);
      assert.equal(result.signal.safety, 'unknown-storage', testCase.id);
      assert.equal(result.available, false, testCase.id);
    }
  }
});

test('shared functions never read the clock: a missing or malformed today throws', () => {
  const lot = { name: 'Chicken Breast', category: 'Protein', storage: 'fridge', purchaseDate: '2026-11-25' };
  for (const bad of [undefined, '', '2026-2-1', '2027-02-29', '2026-11-26T00:00:00Z', 20261126]) {
    assert.throws(() => FoodSafety.pantryDateSignal(lot, bad), TypeError, String(bad));
    assert.throws(() => FoodSafety.pantryLotAvailable(lot, bad), TypeError, String(bad));
    assert.throws(() => FoodSafety.daysLeftFrom('2026-11-25', 3, bad), TypeError, String(bad));
    assert.throws(() => FoodSafety.cookedDateSignal({ cookedDate: '2026-11-25' }, bad), TypeError, String(bad));
  }
  assert.equal(FoodSafety.pantryLotAvailable(lot, '2026-11-26'), true);
  assert.equal(FoodSafety.pantryLotAvailable(lot, '2026-11-28'), false);
});

test('a supplied inferStorage hook is used when the lot has no storage', () => {
  const lot = { name: 'chicken', category: 'Protein', purchaseDate: '2026-11-25' };
  assert.equal(FoodSafety.pantryDateSignal(lot, '2026-11-26').kind, 'unknown');
  const signal = FoodSafety.pantryDateSignal(lot, '2026-11-26', () => 'fridge');
  assert.equal(signal.safetyClass, 'poultry');
  assert.equal(signal.kind, 'use-soon');
  assert.equal(FoodSafety.defaultInferStorage('Chicken Breast'), 'fridge');
  assert.equal(FoodSafety.defaultInferStorage('chicken'), null);
});

// TASK-103 (D-094): the storage-history cases. The browser side is the last test in
// tests/food-safety-parity.spec.js; both must give the fixture's verdicts.
const historyFixture = JSON.parse(readFileSync(new URL('../../../tests/fixtures/food-safety-parity-history.json', import.meta.url), 'utf8'));
const HISTORY_FIELDS = ['fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod'];

test('TASK-103: the history fixture covers every method, used days 0..limit+1, invalid fields and the freezer', () => {
  const ids = historyFixture.cases.map((c) => c.id);
  assert.deepEqual(historyFixture.todays, fixture.todays);
  for (const key of ['poultry', 'seafood', 'whole-cut', 'cured', 'cooked']) {
    for (const method of FoodSafety.THAW_METHODS) {
      const limit = historyFixture.cases.find((c) => c.id.startsWith(key + '-' + method + '-used0')).expected['2026-11-26'].fridge.limitDays;
      for (let used = 0; used <= limit + 1; used += 1) assert.ok(ids.includes(key + '-' + method + '-used' + used + '-since0'), key + method + used);
    }
    assert.ok(ids.some((id) => id.startsWith(key + '-freezer-')), key + ' freezer');
    assert.ok(ids.filter((id) => id.startsWith(key + '-invalid-')).length >= 9, key + ' invalid');
  }
  assert.ok(historyFixture.cases.every((c) => HISTORY_FIELDS.some((f) => f in c.record)), 'every case carries history');
});

test('TASK-103 review 1: the history fixture covers conflicting history, app-moved lots and refrozen quick thaws', () => {
  const at = (id) => historyFixture.cases.find((c) => c.id === id).expected['2026-11-26'];
  for (const key of ['poultry', 'seafood', 'whole-cut', 'cured', 'cooked']) {
    const ids = historyFixture.cases.map((c) => c.id).filter((id) => id.startsWith(key + '-'));
    assert.ok(ids.filter((id) => id.includes('-conflict-')).length >= 9, key + ' conflict');
    assert.ok(ids.filter((id) => id.includes('-app-thawed-')).length >= 6, key + ' app-thawed');
    assert.ok(ids.filter((id) => id.includes('-refrozen-')).length >= 25, key + ' refrozen');
  }
  // S3: stricter than either clock alone.
  assert.equal(at('poultry-conflict-since-2-bought-1-used0').fridge.daysLeft, 0);
  assert.equal(at('poultry-conflict-frozen-5-bought-2-since0-used0').fridge.daysLeft, 0);
  // MF-3: raw refrozen after a quick thaw is expired; a fridge thaw or a cooked dish is not.
  for (const method of ['cold-water', 'microwave']) {
    assert.equal(at('poultry-refrozen-' + method + '-no-frozenOn').signal.safety, 'refrozen-after-quick-thaw');
    assert.equal(at('poultry-refrozen-' + method + '-no-frozenOn').available, false);
    assert.equal(at('cooked-refrozen-' + method + '-no-frozenOn').available, true);
    assert.equal(at('poultry-refrozen-' + method + '-frozenOn-later').available, true);
  }
  assert.equal(at('poultry-refrozen-fridge-no-frozenOn').available, true);
  // S2: exactly the limit used before freezing is not past it.
  assert.equal(at('poultry-freezer-used2').available, true);
  assert.equal(at('poultry-freezer-used3').signal.safety, 'unsafe-before-freeze');
  // A chat-frozen lot the app moved back: recorded days plus days since the recorded freeze.
  assert.equal(at('poultry-app-thawed-bought0-frozen0-used2').fridge.daysLeft, 0);
});

test('TASK-103 review 2 (S-2): a lot with storage history on the counter is not usable; unreadable history and no fridge limit as before', () => {
  const at = (id) => historyFixture.cases.find((c) => c.id === id).expected['2026-11-26'];
  for (const key of ['poultry', 'seafood', 'whole-cut', 'cured', 'cooked']) {
    for (const variant of ['thawed-today', 'thawed-fresh-long-ago-bought', 'frozen-from-chat', 'used-only', 'method-only']) {
      const verdict = at(key + '-counter-' + variant);
      assert.equal(verdict.signal.kind, 'expired', key + variant);
      assert.equal(verdict.signal.safety, 'unsafe-storage', key + variant);
      assert.equal(verdict.available, false, key + variant);
    }
    assert.equal(at(key + '-counter-unsafe-before-freeze').signal.safety, 'unsafe-before-freeze', key);
    for (const control of ['invalid-used-control', 'invalid-method-control']) {
      assert.equal(at(key + '-counter-' + control).signal.safety, undefined, key + control);
      assert.equal(at(key + '-counter-' + control).available, true, key + control);
    }
  }
  assert.equal(at('eggs-counter-history').available, true);
});

test('TASK-103 review 3 (MF-1): a bought date moved earlier than historyPurchaseDate reads the uncounted days as fridge days', () => {
  const at = (id) => historyFixture.cases.find((c) => c.id === id).expected['2026-11-26'];
  for (const key of ['poultry', 'seafood', 'whole-cut', 'cured', 'cooked']) {
    const ids = historyFixture.cases.map((c) => c.id).filter((id) => id.startsWith(key + '-uncounted-'));
    assert.ok(ids.length >= 16, key + ' uncounted cases');
    // Not earlier, or no readable historyPurchaseDate: the same verdict as the plain history case.
    assert.deepEqual(at(key + '-uncounted-bought-1-counted-1-since0-used0'), at(key + '-uncounted-bought-1-counted-3-since0-used0'));
    for (const invalid of ['counted-invalid', 'counted-not-a-day', 'counted-timestamp']) {
      assert.equal(at(key + '-uncounted-' + invalid).fridge.daysLeft, at(key + '-uncounted-bought-1-counted-1-since0-used0').fridge.daysLeft, key + invalid);
    }
    // In the freezer: quality only, unless the recorded days pass the limit.
    assert.equal(at(key + '-uncounted-freezer-used0').signal.safety, undefined, key);
    assert.equal(at(key + '-uncounted-freezer-used0').available, true, key);
  }
  // Chicken (2-day limit), thawed today with 0 used: 2 left. Bought 2 days earlier than the history
  // counts from: max(0 + 2 + 0, 3 days since bought) = 3 used -> -1, expired.
  assert.equal(at('poultry-uncounted-bought-1-counted-1-since0-used0').fridge.daysLeft, 2);
  assert.equal(at('poultry-uncounted-bought-3-counted-1-since0-used0').fridge.daysLeft, -1);
  assert.equal(at('poultry-uncounted-bought-3-counted-1-since0-used0').available, false);
  // 1 recorded + 1 uncounted = 2 used; the bought-date clock is also 2: 0 left, usable today.
  assert.equal(at('poultry-uncounted-bought-2-counted-1-since0-used1').fridge.daysLeft, 0);
  assert.equal(at('poultry-uncounted-bought-2-counted-1-since0-used1').available, true);
  // Pork Chop (3): bought @-4, counted from @-2, thawed @-1: max(0 + 2 + 1, 4) = 4 -> -1.
  assert.equal(at('whole-cut-uncounted-bought-4-counted-2-since-1-used0').fridge.daysLeft, -1);
  // Incomplete history: recorded 0 + 2 uncounted + 1 since the freeze = 3, vs 3 since bought: -1 for chicken.
  assert.equal(at('poultry-uncounted-app-thawed-bought-3-counted-1-used0').fridge.daysLeft, -1);
  // Quick thaw: still usable on the thaw day only, and the uncounted days still count (expired here).
  assert.equal(at('poultry-uncounted-quick').available, false);
  assert.equal(at('poultry-uncounted-freezer-used3').signal.safety, 'unsafe-before-freeze');
});

test('TASK-103: records without history fields are covered by the unchanged original fixture', () => {
  assert.ok(fixture.cases.every((c) => !c.record || HISTORY_FIELDS.every((f) => !(f in c.record))));
});

for (const today of historyFixture.todays) {
  test(`TASK-103: Node verdicts match the storage-history fixture for today = ${today}`, () => {
    for (const testCase of historyFixture.cases) {
      assert.deepEqual(evaluateCase(FoodSafety, testCase, today), testCase.expected[today], testCase.id);
    }
  });
}
