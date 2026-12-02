import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listInventoryWithSafety } from '../src/operations/inventory.js';
import { nameWordRule } from '../src/operations/nameSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const TODAY = '2026-12-02';
const fixture = JSON.parse(readFileSync(new URL('../../../tests/fixtures/food-safety-parity-ground.json', import.meta.url), 'utf8'));

function checkReaders(row, expected) {
  const rule = FoodSafety.pantryFridgeSafety(row, TODAY);
  assert.equal(rule?.limitDays ?? null, expected.limit, 'shared limit');
  if ('left' in expected) assert.equal(rule.daysLeft, expected.left, 'shared clock');
  assert.equal(FoodSafety.pantryLotAvailable(row, TODAY), expected.usable, 'shared usable');
  assert.equal(listInventoryWithSafety([row], TODAY)[0].safety.usable, expected.usable, 'bridge usable');
}

for (const name of fixture.names) {
  for (const boundary of fixture.boundaries) {
    test(`${name}: common two-day ground clock, bought ${boundary.bought}`, () => {
      checkReaders({ ...fixture.base, name, purchaseDate: boundary.bought },
        { limit: 2, left: boundary.left, usable: boundary.usable });
    });
  }
}

for (const scenario of fixture.cases) {
  test('shared and bridge literal safety: ' + scenario.id, () => {
    checkReaders({ ...fixture.base, ...scenario.overrides }, scenario);
  });
}

test('ground meat containing variety meat retains the stricter accepted one-day clock in both readers', () => {
  for (const name of ['Minced pork liver', 'Pork liver meatballs', 'Ground liver', 'Minced liver', 'Cooked ground liver', 'Leftover minced liver']) {
    const row = { id: name, name, foodType: 'raw-meat', category: 'Protein', quantity: 1,
      unit: 'kg', storage: 'fridge', purchaseDate: '2026-11-30', shelfLifeDays: 3 };
    assert.equal(listInventoryWithSafety([row], TODAY)[0].safety.usable, false, name + ' bridge');
    assert.equal(FoodSafety.pantryFridgeSafety(row, TODAY).limitDays, 1, name + ' shared limit');
    assert.equal(FoodSafety.pantryLotAvailable(row, TODAY), false, name + ' shared availability');
  }
});

test('moved classifier preserves alias boundaries and original false-friend occurrence context', () => {
  for (const [name, expected] of [
    ['xginiling', null], ['xginiling na baboy', { safetyClass: 'whole-cut', days: 3 }],
    ['Market giniling na baboy portion', { safetyClass: 'ground', days: 2 }],
    ['Sabaw ng baboy kidney beans', { safetyClass: 'variety', days: 2 }],
    ['Pork kidney beans', { safetyClass: 'variety', days: 2 }], ['Kidney beans', null],
    ['Siomai wrappers', null], ['Pork mince sauce', { safetyClass: 'whole-cut', days: 3 }]
  ]) assert.deepEqual(nameWordRule(name), expected, name);
});
