import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import '../../../shared/foodSafety.js';
import '../../../shared/shoppingRead.js';
import { householdFixture } from '../../../tools/perf/household-fixture.mjs';

const { MealPrepFoodSafety, MealPrepShoppingRead: cached } = globalThis;
const baseline = vm.createContext({ MealPrepFoodSafety });
vm.runInContext(execFileSync('git', ['show', '0679ca8:shared/shoppingRead.js'], { encoding: 'utf8' }), baseline);
const uncached = baseline.MealPrepShoppingRead;

test('cached ingredient names and pairs agree with the uncached DB and household fixture', () => {
  const household = householdFixture('2026-12-07');
  const pantry = [...new Set(household.pantry.map(row => row.name))];
  const ingredients = [...new Set(household.recipes.flatMap(recipe => recipe.baseIngredients.map(row => row.name)))];
  const names = new Set([
    ...MealPrepFoodSafety.INGREDIENT_DB.flatMap(row => [row.name, ...(row.aliases || [])]),
    ...pantry, ...ingredients, '', '  ONION ', 'onion', 'Milk (optional)', 'an\u0000onion'
  ]);
  for (const name of names) {
    for (const parse of ['normalizeIngredientName', 'ingredientNameSegments', 'ingredientMatchWords']) {
      assert.equal(JSON.stringify(cached[parse](name)), JSON.stringify(uncached[parse](name)));
      assert.equal(JSON.stringify(cached[parse](name)), JSON.stringify(uncached[parse](name)));
    }
  }
  for (const a of ingredients) {
    for (const b of pantry) {
      const expected = uncached.ingredientNamesMatch(a, b);
      assert.equal(cached.ingredientNamesMatch(a, b), expected, `${a} / ${b}`);
      assert.equal(cached.ingredientNamesMatch(a, b), expected, `${a} / ${b} (cached)`);
    }
  }
});

test('cached arrays are immutable and name results survive eviction', () => {
  for (const parse of ['ingredientNameSegments', 'ingredientMatchWords']) {
    assert.throws(() => cached[parse]('chicken').push('milk'), TypeError);
    for (let i = 0; i < 2050; i++) cached[parse](`Ingredient ${i}`);
    assert.deepEqual(cached[parse]('chicken'), ['chicken']);
  }
});
