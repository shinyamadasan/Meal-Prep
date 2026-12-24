const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261224-071: ticking Staple must not remove a lot's fridge safety limit.
// Synthetic records, fixed clock.

async function boot(page) {
  await page.clock.setFixedTime(new Date('2026-08-15T12:00:00'));
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
}

async function seed(page, lots) {
  await page.evaluate(lots => {
    AppState.pantry = lots.map(([id, name, ageDays, extra]) => Object.assign({
      id, name, storage: 'fridge', quantity: 1, unit: 'pack',
      purchaseDate: new Date(Date.UTC(2026, 7, 15 - ageDays)).toISOString().slice(0, 10)
    }, extra));
    showTab('fridge');
    renderPantry();
    document.querySelectorAll('#pantry-list .pi-expand').forEach(el => el.classList.remove('hidden'));
  }, lots);
}

const read = (page, id) => page.evaluate(id => {
  const p = AppState.pantry.find(x => x.id === id);
  return { staple: p.staple === true, safety: pantryDateSignal(p).safety || null,
    kind: pantryDateSignal(p).kind, available: pantryLotAvailable(p) };
}, id);

const box = (page, id) => page.locator('#piexp-' + id + ' .pi-staple-label input');

// Ham takes Protein from the ingredient list when it has no category; it loses the limit under Other.
for (const [name, extra] of [['Leftovers'], ['Soup'], ['Curry'], ['Ham', { category: 'Other' }]]) {
  test('expired fridge ' + name + ' stays unavailable and unticked, with a reason', async ({ page }) => {
    await boot(page);
    await seed(page, [['lot', name, 10, extra]]);
    const before = await read(page, 'lot');
    expect(before).toMatchObject({ kind: 'expired', available: false });
    await box(page, 'lot').click();
    await expect(page.locator('.error-message')).toContainText('Staple not ticked: ' + name);
    await expect(page.locator('.error-message')).toContainText('fridge safety limit');
    await expect(box(page, 'lot')).not.toBeChecked();
    expect(await read(page, 'lot')).toEqual(before);
    expect(await page.evaluate(() => AppState.groceryList.some(g => g.fromStaple))).toBe(false);
  });

  test('fresh fridge ' + name + ' still expires on a later day after the tick', async ({ page }) => {
    await boot(page);
    await seed(page, [['lot', name, 0, extra]]);
    await box(page, 'lot').click();
    await expect(box(page, 'lot')).not.toBeChecked();
    await page.clock.setFixedTime(new Date('2026-08-25T12:00:00'));
    expect(await read(page, 'lot')).toMatchObject({ staple: false, kind: 'expired', available: false });
  });
}

test('a frozen Soup cannot be ticked and then thawed into a lot with no limit', async ({ page }) => {
  await boot(page);
  await seed(page, [['lot', 'Soup', 10, { storage: 'freezer' }]]);
  await box(page, 'lot').click();
  await expect(box(page, 'lot')).not.toBeChecked();
  await page.evaluate(() => setPantryStorage('lot', 'fridge'));
  expect(await read(page, 'lot')).toMatchObject({ staple: false, available: false });
});

test('genuine staples can be ticked, and unticking works as before', async ({ page }) => {
  await boot(page);
  const lots = [
    ['soy', 'Soy Sauce', 10, { category: 'Pantry' }],
    ['butter', 'Butter', 10, { category: 'Dairy' }],
    ['cumin', 'Cumin', 10],
    ['currypowder', 'Curry Powder', 10],
    ['currypaste', 'Curry Paste', 10],
    ['rice', 'Rice', 10],
    ['flour', 'Flour', 10, { storage: 'counter' }],
    ['instant', 'Instant soup', 10, { storage: 'counter' }],
    ['frozenbutter', 'Butter', 10, { storage: 'freezer' }]
  ];
  await seed(page, lots.map(([id, ...rest]) => [id, ...rest]));
  for (const [id] of lots) {
    // Some of these are staples by default; start every one unticked.
    await page.evaluate(id => togglePantryStaple(id, false), id);
    await box(page, id).click();
    await expect(box(page, id), id).toBeChecked();
    await box(page, id).click();
    await expect(box(page, id), id).not.toBeChecked();
  }
  await expect(page.locator('.error-message')).toHaveCount(0);
});

test('a lot saved as a staple is not rewritten and can still be unticked', async ({ page }) => {
  await boot(page);
  await seed(page, [['lot', 'Leftovers', 10, { staple: true }]]);
  expect(await read(page, 'lot')).toMatchObject({ staple: true, available: true });
  await box(page, 'lot').click();
  expect(await read(page, 'lot')).toMatchObject({ staple: false, kind: 'expired', available: false });
});

test('no name and category combination loses a safety verdict by ticking Staple', async ({ page }) => {
  await boot(page);
  const lost = await page.evaluate(() => {
    const names = ['Leftovers', 'Soup', 'Curry', 'Ham', 'Stew', 'Chicken adobo', 'Cooked rice', 'Bacon',
      'Hotdog', 'Longganisa', 'Ground pork', 'Chicken', 'Fish', 'Beef', 'Liver', 'Spam', 'Sinigang soup']
      .concat(INGREDIENT_DB.map(i => i.name));
    const categories = [undefined, '', 'Protein', 'Vegetable', 'Fruit', 'Dairy', 'Pantry', 'Grain', 'Other'];
    const out = [];
    for (const name of names) for (const category of categories) {
      AppState.pantry = [{ id: 'x', name, category, storage: 'fridge', quantity: 1, purchaseDate: '2026-08-05' }];
      const before = pantryDateSignal(AppState.pantry[0]).safety;
      togglePantryStaple('x', true);
      if (before && !pantryDateSignal(AppState.pantry[0]).safety) out.push(name + '/' + category);
    }
    return out;
  });
  expect(lost).toEqual([]);
});
