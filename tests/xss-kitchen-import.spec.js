const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// AP-MP-20261224-056: imported pantry and cooked-meal values reach Kitchen's innerHTML.
// Every value here is synthetic.

const TAG = '"><img src=x onerror="window.__xss=1">';
const JS = "x');window.__xss=1;//";
const ODD_ID = 'q\'uo"te\\<b>&id';

async function load(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
}

function today(page) {
  return page.evaluate(() => todayISO());
}

// Renders Kitchen, opens every row, then fires each control's inline handler once on a
// detached copy of the state, so a breakout inside a handler string would also run.
async function renderAndPoke(page) {
  await page.evaluate(() => {
    openKitchenSection('ingredients');
    renderPantry();
    renderCookedMeals();
  });
  await page.evaluate(() => {
    document.querySelectorAll('#pantry-list .pi-expand').forEach(el => el.classList.remove('hidden'));
  });
}

async function fireHandlers(page) {
  return page.evaluate(() => {
    const errors = [];
    const onError = e => errors.push(String(e.message));
    window.addEventListener('error', onError);
    const names = ['cycleStapleLevel', 'togglePantrySelected', 'togglePantryExpand', 'removeAttentionItem',
      'removeFromPantry', 'updatePantryQty', 'setPantryStorage', 'updatePantryDate', 'togglePantryDateMode',
      'updatePantryPrintedDateKind', 'togglePantryStaple', 'updateCookedDate', 'setCookedStorage',
      'setCookedProteinType', 'useCookedPortion', 'removeCookedMeal', 'openFlavorFromReadyFood'];
    const real = {};
    const calls = [];
    names.forEach(n => { real[n] = window[n]; window[n] = (...args) => calls.push([n, String(args[0])]); });
    const handled = '#pantry-list [onclick], #pantry-list [onchange], #cooked-meals-list [onclick], #cooked-meals-list [onchange]';
    document.querySelectorAll(handled).forEach(el => {
      ['onclick', 'onchange'].forEach(prop => { if (el[prop]) el[prop].call(el, new Event(prop.slice(2))); });
    });
    names.forEach(n => { window[n] = real[n]; });
    window.removeEventListener('error', onError);
    return { errors, calls };
  });
}

async function expectInert(page) {
  // Give an injected <img onerror> time to fire before looking.
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(page.locator('#pantry-list img, #cooked-meals-list img')).toHaveCount(0);
}

test('an imported file with hostile ids and dates does not execute in Kitchen, before or after reload', async ({ page }) => {
  await load(page);
  const date = await today(page);
  const pantry = [
    { id: 'id-tag' + TAG, name: 'Alpha', quantity: 1, purchaseDate: date },
    { id: JS, name: 'Bravo', quantity: 1, purchaseDate: date },
    { id: 'p-bought', name: 'Charlie', quantity: 1, purchaseDate: TAG },
    { id: 'p-expiry', name: 'Delta', quantity: 1, dateMode: 'expiry', expiryDate: TAG }
  ];
  const cookedMeals = [
    { id: 'meal-tag' + TAG, name: 'Echo', cookedDate: date, storage: 'fridge', portionsRemaining: 2 },
    { id: JS + 'meal', name: 'Foxtrot', cookedDate: date, storage: 'fridge', portionsRemaining: 2 },
    { id: 'm-date', name: 'Golf', cookedDate: TAG, storage: 'fridge' }
  ];

  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => importData());
  await (await chooser).setFiles({
    name: 'hostile.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ pantry, cookedMeals }))
  });
  await page.locator('.confirm-overlay').getByRole('button', { name: 'Import', exact: true }).click();
  await page.waitForFunction(() => AppState.pantry.some(p => p.name === 'Delta'));

  const stored = () => page.evaluate(() => ({
    pantry: AppState.pantry.map(p => [p.name, p.id, p.purchaseDate || null, p.expiryDate || null]),
    cooked: AppState.cookedMeals.map(m => [m.name, m.id, m.cookedDate])
  }));
  const before = await stored();

  for (const pass of ['first render', 'after reload']) {
    if (pass === 'after reload') {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForRestored(page, () => AppState.pantry.some(p => p.name === 'Delta'));
    }
    await renderAndPoke(page);
    await expectInert(page);
    await expect(page.locator('#pantry-list .pi-item')).toHaveCount(4);
    await expect(page.locator('#cooked-meals-list .cooked-card')).toHaveCount(3);
    const fired = await fireHandlers(page);
    expect(fired.errors).toEqual([]);
    // Each handler receives the id exactly as stored.
    for (const id of ['id-tag' + TAG, JS]) expect(fired.calls).toContainEqual(['updatePantryQty', id]);
    for (const id of ['meal-tag' + TAG, JS + 'meal']) {
      expect(fired.calls).toContainEqual(['removeCookedMeal', id]);
      expect(fired.calls).toContainEqual(['useCookedPortion', id]);
    }
    await expectInert(page);
    expect(await stored()).toEqual(before);
  }
});

test('hostile values that only a synced record can carry stay inert', async ({ page }) => {
  await load(page);
  await page.evaluate(([tag, js, date]) => {
    AppState.pantry = [
      { id: 'a', name: 'Alpha', quantity: tag, unit: tag, purchaseDate: date, shelfLifeDays: tag },
      { id: 'b', name: 'Bravo', staple: true, stockLevel: tag },
      { id: js, name: 'Charlie', staple: true, stockLevel: 'full', storage: tag }
    ];
    AppState.pantry[2].storage = 'fridge';
    AppState.cookedMeals = [{ id: 'm', name: 'Echo', cookedDate: date, storage: 'fridge',
      fridgeLife: tag, freezerLife: tag, portionsRemaining: '2', proteinType: tag, source: tag }];
  }, [TAG, JS, await today(page)]);
  await renderAndPoke(page);
  await expectInert(page);
  await expect(page.locator('#pantry-list .pi-item')).toHaveCount(3);
  await expect(page.locator('#cooked-meals-list .cooked-card')).toHaveCount(1);
  expect((await fireHandlers(page)).errors).toEqual([]);
  await expectInert(page);
});

test('a flavor id shown on a cooked-meal card is passed through as text', async ({ page }) => {
  await load(page);
  const id = 'f' + TAG + JS;
  await page.evaluate(([flavorId, date]) => {
    window.getCompatibleFlavorsForCookedMeal = () =>
      ({ matchable: true, flavors: [{ flavor: { id: flavorId, name: 'Sauce' } }] });
    AppState.cookedMeals = [{ id: 'm', name: 'Echo', cookedDate: date, storage: 'fridge' }];
  }, [id, await today(page)]);
  await renderAndPoke(page);
  await expectInert(page);
  const fired = await fireHandlers(page);
  expect(fired.errors).toEqual([]);
  expect(fired.calls).toContainEqual(['openFlavorFromReadyFood', id]);
  await expectInert(page);
});

for (const [label, pantryId, mealId] of [
  ['numeric', 1700000000001, 1700000000002],
  ['string', 'pantry-abc', 'meal-abc'],
  ['quote-containing', 'p' + ODD_ID, 'm' + ODD_ID]
]) {
  test(`Kitchen row actions work with ${label} ids and leave the ids unchanged`, async ({ page }) => {
    await load(page);
    await page.evaluate(([pid, mid, date]) => {
      AppState.pantry = [{ id: pid, name: 'Zeta carrots', quantity: 3, unit: 'pieces', purchaseDate: date, storage: 'fridge' }];
      AppState.cookedMeals = [{ id: mid, name: 'Zeta stew', cookedDate: date, storage: 'fridge',
        initialPortions: 3, portionsRemaining: 3 }];
      saveData();
      openKitchenSection('ingredients');
      renderPantry();
      renderCookedMeals();
    }, [pantryId, mealId, await today(page)]);

    const item = () => page.evaluate(() => AppState.pantry[0] || null);
    const meal = () => page.evaluate(() => AppState.cookedMeals[0] || null);
    const row = page.locator('#pantry-list .pi-item');

    await row.locator('.pi-name').click();
    await row.locator('.pt-stock').fill('5');
    await row.locator('.pt-stock').dispatchEvent('change');
    expect((await item()).quantity).toBe(5);

    await row.locator('.pt-where').selectOption('freezer');
    expect((await item()).storage).toBe('freezer');
    // Moving storage can move the row to another group; reopen it if it closed.
    const open = async () => {
      if (!(await row.locator('.pi-expand').isVisible())) await row.locator('.pi-name').click();
    };
    await open();
    await row.locator('.pt-date').fill('2026-01-15');
    await row.locator('.pt-date').dispatchEvent('change');
    expect((await item()).purchaseDate).toBe('2026-01-15');

    await open();
    await row.locator('.pt-datemode').click();
    expect((await item()).dateMode).toBe('expiry');
    await open();
    await row.locator('.pt-date-kind').selectOption('best-before');
    expect((await item()).printedDateKind).toBe('best-before');

    await open();
    await row.locator('.pi-staple-label input').check();
    expect((await item()).staple).toBe(true);
    await row.locator('.pt-level').click();
    expect((await item()).stockLevel).toBe('full');
    expect((await item()).id).toBe(pantryId);

    await page.locator('#pantry-select-toggle').click();
    await row.locator('.pi-select-checkbox').check();
    await expect(page.locator('.pantry-bulk-count')).toHaveText('1 selected');
    await row.locator('.pi-name').click();
    await expect(row.locator('.pi-select-checkbox')).not.toBeChecked();
    await page.locator('#pantry-select-toggle').click();

    await page.evaluate(() => openKitchenSection('ready'));
    const card = page.locator('#cooked-meals-list .cooked-card');
    await card.locator('input[type="date"]').fill(await today(page));
    await card.locator('input[type="date"]').dispatchEvent('change');
    await card.locator('.cooked-storage-toggle button', { hasText: 'Freezer' }).click();
    expect((await meal()).storage).toBe('freezer');
    // Used 1 is refused for a freezer batch with no freezer life, so move it back.
    await card.locator('.cooked-storage-toggle button', { hasText: 'Fridge' }).click();
    expect((await meal()).storage).toBe('fridge');
    await card.locator('.cooked-protein-field select').selectOption('chicken');
    expect((await meal()).proteinType).toBe('chicken');
    await card.locator('.cooked-use-one').click();
    expect((await meal()).portionsRemaining).toBe(2);
    expect((await meal()).id).toBe(mealId);
    await card.locator('.cooked-remove').click();
    expect(await meal()).toBeNull();

    await page.evaluate(() => openKitchenSection('ingredients'));
    await open();
    await row.locator('.pi-remove-btn').click();
    expect(await item()).toBeNull();
  });
}
