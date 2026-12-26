const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

/**
 * Cook deduction uses the same ingredient identity rule as the read paths (D-086):
 * ingredientNamesMatch(), never raw substring. A substring match deducted, and at
 * zero tombstoned, a different food than the recipe called for.
 *
 * All data is synthetic.
 */

test.beforeEach(async ({ page }) => {
  await page.route('**/firebasejs/**', (r) => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
});

// Seeds the pantry and one recipe. Lots are [id, name, quantity, extra].
async function seed(page, lots, ingredients) {
  await page.evaluate(([lots, ingredients]) => {
    AppState.deletions = {};
    AppState.cookedMeals = [];
    AppState.pantry = lots.map(([id, name, quantity, extra]) => Object.assign({
      id, name, category: 'Vegetable', staple: false, quantity, unit: 'g',
      storage: 'fridge', purchaseDate: todayISO(), shelfLifeDays: 30,
      updatedAt: new Date().toISOString()
    }, extra));
    snapshotIdBaseline();
    AppState.recipes.push({
      id: 'r_match', name: 'Synthetic Dish', category: 'Main Dish',
      baseServings: 1, currentServings: 1, fridgeLife: 4, freezerLife: 60, instructions: '',
      nutritionPerServing: { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0 },
      baseIngredients: ingredients.map((name) => ({ name, baseQuantity: 100, unit: 'g' }))
    });
  }, [lots, ingredients]);
}

const cook = (page) => page.evaluate(() => {
  const recipe = AppState.recipes.find((r) => r.id === 'r_match');
  const missing = checkMissingIngredients(recipe, 1);
  const sum = deductIngredientsForRecipe(recipe, 1);
  return {
    missing,
    deducted: sum.deducted,
    left: Object.fromEntries(AppState.pantry.map((p) => [p.id, p.quantity])),
    tombstones: Object.keys(AppState.deletions.pantry || {})
  };
});

for (const [wanted, other] of [
  ['Rice Vinegar', 'Rice'],
  ['Egg', 'Eggplant'],
  ['Rice', 'Rice Noodles'],
  ['Butter', 'Peanut Butter'],
  ['Milk', 'Coconut Milk']
]) {
  test(`cooking with ${wanted} leaves ${other} alone and reports it missing`, async ({ page }) => {
    await seed(page, [['other', other, 100]], [wanted]);

    await page.evaluate(() => markRecipeCooked('r_match', null));
    await page.locator('.confirm-ok-btn').click();
    const dialog = page.locator('.confirm-dialog');
    await expect(dialog.locator('.confirm-title')).toHaveText('Not enough ingredients?');
    await expect(dialog.locator('.confirm-body strong')).toHaveText(wanted);
    await dialog.locator('.confirm-ok-btn').click();

    const after = await page.evaluate(() => ({
      quantity: AppState.pantry.find((p) => p.id === 'other')?.quantity,
      tombstones: Object.keys(AppState.deletions.pantry || {}),
      cooked: AppState.cookedMeals.length
    }));
    expect(after).toEqual({ quantity: 100, tombstones: [], cooked: 1 });
  });
}

for (const [wanted, lot] of [
  ['Zucchini', 'zucchini'],
  ['Tomatoes', 'Tomato'],
  ['Onion', 'Onions'],
  ['Rice', 'Jasmine Rice'],
  ['Scallions', 'Green Onion'] // INGREDIENT_DB alias
]) {
  test(`cooking with ${wanted} still deducts ${lot}`, async ({ page }) => {
    await seed(page, [['lot', lot, 500]], [wanted]);
    const after = await cook(page);
    expect(after.missing).toEqual([]);
    expect(after.left).toEqual({ lot: 400 });
  });
}

for (const [wanted, exact, looser] of [
  ['Rice', 'Rice', 'Jasmine Rice'],
  ['Tomatoes', 'Tomato', 'Cherry Tomato'] // plural of the same name beats a variety
]) {
  for (const looserFirst of [true, false]) {
    test(`${exact} is deducted over ${looser} (${looser} ${looserFirst ? 'first' : 'last'})`, async ({ page }) => {
      const lots = [['looser', looser, 500], ['exact', exact, 500]];
      await seed(page, looserFirst ? lots : lots.reverse(), [wanted]);
      expect((await cook(page)).left).toEqual({ exact: 400, looser: 500 });
    });
  }
}

test('a blank or missing pantry name is never matched and does not throw', async ({ page }) => {
  await seed(page, [['blank', '', 100], ['spaces', '   ', 100], ['none', undefined, 100], ['num', 7, 100]], ['Zucchini', '']);
  const after = await cook(page);
  expect(after.missing).toEqual(['Zucchini', '']);
  expect(after.deducted).toEqual([]);
  expect(after.left).toEqual({ blank: 100, spaces: 100, none: 100, num: 100 });
  expect(after.tombstones).toEqual([]);
});

test('staples and lots with no quantity are never deducted; a depleted lot is tombstoned', async ({ page }) => {
  await seed(page, [
    ['staple', 'Salt', 100, { staple: true }],
    ['untracked', 'Kale', null],
    ['gone', 'Okra', 100]
  ], ['Salt', 'Kale', 'Okra']);
  const after = await cook(page);
  expect(after.missing).toEqual([]);
  expect(after.left).toEqual({ staple: 100, untracked: null });
  expect(after.tombstones).toEqual(['gone']);
});
