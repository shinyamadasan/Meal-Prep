const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// OWN-MP-261224035836: imported pantry, unit, store and custom-ingredient values reach the
// Price Book's innerHTML and inline handlers. Every value here is synthetic.

const TAG = '"><img src=x onerror="window.__xss=1">';
const JS = "x');window.__xss=1;//";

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

// Other tabs render from the same records. Clear the marker once they have settled, so that
// what is measured afterwards comes from the Price Book alone.
async function openPriceBook(page) {
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    delete window.__xss;
    showTab('ingredients');
  });
  await expect(page.locator('#ingredients-catalog .ingcat-row').first()).toBeVisible();
}

async function expectInert(page) {
  // Give an injected <img onerror> time to fire before looking.
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(page.locator('#ingredients-catalog img')).toHaveCount(0);
}

// Fires every inline handler in the Price Book once, with the targets replaced by recorders,
// so a breakout inside a handler string would run and the arguments can be compared.
async function fireHandlers(page) {
  return page.evaluate(() => {
    const errors = [];
    const onError = e => errors.push(String(e.message));
    window.addEventListener('error', onError);
    const names = ['removeMyStore', 'saveIngredientUnit', 'saveIngredientStorePrice', 'removeIngredientFromPantry',
      'showPantryAddRow', 'confirmAddIngredientToPantry', 'openEditUserIngredientModal', 'deleteUserIngredient',
      'addMyStore', 'openAddUserIngredientModal', 'filterIngredientCatalog', 'renderIngredientsTab'];
    const real = {};
    const calls = [];
    names.forEach(n => { real[n] = window[n]; window[n] = (...args) => calls.push([n, ...args.map(String)]); });
    const catalog = document.getElementById('ingredients-catalog');
    catalog.querySelectorAll('[onclick], [onchange], [onblur], [oninput]').forEach(el => {
      ['onclick', 'onchange', 'onblur', 'oninput'].forEach(prop => {
        if (el[prop]) el[prop].call(el, new Event(prop.slice(2)));
      });
    });
    names.forEach(n => { window[n] = real[n]; });
    window.removeEventListener('error', onError);
    return { errors, calls };
  });
}

const stored = page => page.evaluate(() => JSON.parse(JSON.stringify({
  pantry: AppState.pantry.map(p => [p.id, p.name, p.quantity, p.unit]),
  userIngredients: AppState.userIngredients.map(i => [i.id, i.name, i.unit]),
  myStores: AppState.myStores,
  prices: AppState.ingredientPrices
})));

test('a crafted import runs no script in the Price Book, before or after reload', async ({ page }) => {
  await load(page);
  const [builtIn, builtInOwned] = await page.evaluate(() => INGREDIENT_DB.slice(0, 2).map(i => i.name));
  const stores = ['tag' + TAG, JS];
  const custom = [
    { id: 'ui_owned' + TAG, name: 'Owned' + TAG, unit: 'g', category: 'Protein' },
    { id: 'ui_' + JS, name: JS, unit: TAG + JS, category: 'Protein' }
  ];
  const file = {
    pantry: [
      { id: 'built' + TAG + JS, name: builtInOwned, quantity: 2, unit: TAG },
      { id: JS + TAG, name: custom[0].name, quantity: 1, unit: TAG }
    ],
    userIngredients: custom,
    myStores: stores,
    ingredientPrices: { [builtIn]: { unit: TAG + JS, prices: { [stores[0]]: TAG } } }
  };

  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => importData());
  await (await chooser).setFiles({
    name: 'hostile.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file))
  });
  await page.getByRole('button', { name: 'Import', exact: true }).last().click();
  await page.waitForFunction(() => AppState.userIngredients.length === 2);
  const before = await stored(page);

  for (const pass of ['first open', 'after reload']) {
    if (pass === 'after reload') {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForRestored(page, () => AppState.userIngredients.length === 2);
    }
    await openPriceBook(page);
    await expectInert(page);
    const fired = await fireHandlers(page);
    expect(fired.errors).toEqual([]);
    await expectInert(page);
    // Each handler receives the value exactly as stored.
    for (const s of stores) expect(fired.calls).toContainEqual(['removeMyStore', s]);
    for (const p of file.pantry) expect(fired.calls).toContainEqual(['removeIngredientFromPantry', p.id]);
    for (const i of custom) {
      expect(fired.calls).toContainEqual(['openEditUserIngredientModal', i.id]);
      expect(fired.calls).toContainEqual(['deleteUserIngredient', i.id]);
      expect(fired.calls).toContainEqual(['saveIngredientStorePrice', i.name, stores[0], '']);
    }
    expect(fired.calls).toContainEqual(['showPantryAddRow', '0', builtIn, TAG + JS]);
    expect(fired.calls).toContainEqual(['showPantryAddRow', 'u1', JS, TAG + JS]);

    // The add row shows the hostile unit as text, for both sections.
    for (const idx of ['0', 'u1']) {
      await page.locator(`#ingpantry-${idx} button`).click();
      await expect(page.locator(`#ingpantry-${idx} .ingcat-qty-unit`)).toHaveText(TAG + JS);
      await expectInert(page);
      const row = await fireHandlers(page);
      expect(row.errors).toEqual([]);
      expect(row.calls).toContainEqual(['confirmAddIngredientToPantry', idx === '0' ? builtIn : JS, idx, TAG + JS]);
      await expectInert(page);
    }
    expect(await stored(page)).toEqual(before);
  }
});

test('a hostile stored quantity, which import rejects but a synced record can carry, stays inert', async ({ page }) => {
  await load(page);
  await page.evaluate(tag => {
    const [first] = INGREDIENT_DB;
    AppState.userIngredients = [{ id: 'ui_a', name: 'Alpha', unit: 'g' }];
    AppState.pantry = [first.name, 'Alpha'].map((name, i) => ({ id: 'p' + i, name, quantity: tag, unit: tag }));
  }, TAG);
  await openPriceBook(page);
  await expectInert(page);
  await expect(page.locator('#ingredients-catalog .ingcat-in-pantry')).toHaveCount(2);
  await expect(page.locator('#ingredients-catalog .ingcat-in-pantry').first()).toContainText(TAG + ' ' + TAG);
});

test('apostrophes display correctly and every Price Book control still works', async ({ page }) => {
  await load(page);
  const store = "Aling Nena's";
  const name = "Lola's Sauce";
  const builtIn = await page.evaluate(([s, n]) => {
    AppState.myStores = [s, 'Puregold'];
    AppState.userIngredients = [{ id: "ui_lola's", name: n, unit: "lola's cup", category: 'Pantry' }];
    AppState.pantry = [];
    saveData();
    return INGREDIENT_DB[0].name;
  }, [store, name]);
  await openPriceBook(page);
  await expect(page.locator('.ingcat-store-tag').first()).toContainText(store);
  const rows = {
    custom: page.locator('.ingcat-custom-section .ingcat-row'),
    builtIn: page.locator(`.ingcat-row[data-name="${builtIn}"]`)
  };
  await expect(rows.custom.locator('.ingcat-item-name')).toHaveText(name);

  for (const [row, itemName] of [[rows.custom, name], [rows.builtIn, builtIn]]) {
    await row.getByRole('button', { name: '+ Pantry' }).click();
    if (itemName === name) await expect(row.locator('.ingcat-qty-unit')).toHaveText("lola's cup");
    await row.locator('.ingcat-qty-input').fill('3');
    await row.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(row.locator('.ingcat-in-pantry')).toContainText('3 ');
    expect(await page.evaluate(n => AppState.pantry.find(p => p.name === n).quantity, itemName)).toBe(3);
    await row.getByRole('button', { name: 'Remove' }).click();
    await expect(row.getByRole('button', { name: '+ Pantry' })).toBeVisible();
    expect(await page.evaluate(n => AppState.pantry.some(p => p.name === n), itemName)).toBe(false);

    await row.locator('.ingcat-price-input').first().fill("₱55 o'clock");
    await row.locator('.ingcat-price-input').first().blur();
    await row.locator('.ingcat-unit-select').selectOption('kg');
    expect(await page.evaluate(n => AppState.ingredientPrices[n], itemName))
      .toEqual({ unit: 'kg', prices: { [store]: "₱55 o'clock" } });
  }

  await rows.custom.getByRole('button', { name: 'Edit' }).click();
  await expect(page.locator('#ui-name')).toHaveValue(name);
  await page.evaluate(() => closeUserIngredientModal());
  await rows.custom.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await expect(page.locator('.ingcat-custom-section')).toHaveCount(0);

  await page.locator('.ingcat-store-remove').first().click();
  expect(await page.evaluate(() => AppState.myStores)).toEqual(['Puregold']);
});
