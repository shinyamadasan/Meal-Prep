const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// AP-MP-20261224-061: the card's Delete button passes a STRING id, but the add form,
// draft import and CSV import create NUMBER ids (Date.now()).

async function load(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(() => {
    showTab('recipes');
    // Record photo-doc deletions while keeping the real behaviour.
    window.__photoDeletes = [];
    const real = deletePhotoDoc;
    window.deletePhotoDoc = id => { window.__photoDeletes.push(String(id)); real(id); };
  });
}

const card = (page, name) => page.locator('#recipes-grid .recipe-card')
  .filter({ has: page.locator('.recipe-title', { hasText: name }) });

const idOf = (page, name) => page.evaluate(n => AppState.recipes.find(r => r.name === n).id, name);

async function addThroughForm(page, name) {
  await page.evaluate(() => openAddRecipeModal());
  await page.locator('#recipe-name').fill(name);
  await page.locator('#recipe-category').selectOption('Main Dish');
  await page.locator('#prep-time').fill('5');
  await page.locator('#cook-time').fill('10');
  await page.locator('#servings').fill('2');
  await page.locator('#instructions').fill('Boil.');
  const ing = page.locator('#ingredients-list .ingredient-item').first();
  await ing.locator('input[type="text"]').fill('Test beans');
  await ing.locator('input[type="number"]').fill('100');
  await ing.locator('select').nth(0).selectOption('g');
  await ing.locator('select').nth(1).selectOption('Protein');
  await page.locator('#recipe-submit-btn').click();
  await expect(card(page, name)).toHaveCount(1);
}

async function addThroughCSV(page, name) {
  const header = 'name,category,prep_time,cook_time,servings,fridge_life,freezer_life,cost,storage_notes,instructions,ingredients';
  const row = `${name},Main Dish,10,30,4,3,30,200,Keep cold,Boil.,Test beans:500:g:Protein`;
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => importFromCSV());
  await (await chooser).setFiles({ name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from(header + '\n' + row + '\n') });
  await page.locator('#confirm-csv-import-btn').click();
  await expect(card(page, name)).toHaveCount(1);
}

async function addThroughDraft(page, name) {
  await page.evaluate(n => persistRecipe(buildRecipeFromImportDraft({
    name: n, baseServings: 2, instructions: 'Boil.',
    ingredients: [{ name: 'Test beans', quantity: 100, unit: 'g', category: 'Protein' }]
  })), name);
  await expect(card(page, name)).toHaveCount(1);
}

async function addWithStringId(page, name) {
  await page.evaluate(n => persistRecipe({
    id: 'r-string-1', name: n, category: 'Main Dish', basePrepTime: 5, baseCookTime: 5,
    baseServings: 2, currentServings: 2,
    baseIngredients: [{ name: 'Test beans', baseQuantity: 100, unit: 'g', category: 'Protein' }]
  }), name);
  await expect(card(page, name)).toHaveCount(1);
}

async function deleteFromCard(page, name, button = '.confirm-ok-btn') {
  await card(page, name).getByRole('button', { name: 'Delete', exact: true }).click();
  await page.locator(button).click();
}

for (const [label, add, idType] of [
  ['add form', addThroughForm, 'number'],
  ['CSV import', addThroughCSV, 'number'],
  ['draft import', addThroughDraft, 'number'],
  ['string id', addWithStringId, 'string']
]) {
  test(`card Delete removes a recipe (${label}) now and after reload, with a tombstone`, async ({ page }) => {
    await load(page);
    await add(page, 'Delete Me');
    const id = await idOf(page, 'Delete Me');
    expect(typeof id).toBe(idType);
    const others = await page.evaluate(() => AppState.recipes.filter(r => r.name !== 'Delete Me').map(r => String(r.id)));
    await page.evaluate(() => { window.__photoDeletes.length = 0; });

    await deleteFromCard(page, 'Delete Me');

    await expect(card(page, 'Delete Me')).toHaveCount(0);
    const state = () => page.evaluate(key => ({
      ids: AppState.recipes.map(r => String(r.id)),
      tombstoned: !!AppState.deletions.recipes[key]
    }), String(id));
    expect(await state()).toEqual({ ids: others, tombstoned: true });
    expect(await page.evaluate(() => window.__photoDeletes)).toEqual([String(id)]);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRestored(page, key => !!AppState.deletions.recipes[key], String(id));
    expect(await state()).toEqual({ ids: others, tombstoned: true });
  });
}

for (const stored of ['number', 'string']) {
  test(`Delete clears plan slots, snacks and batches that hold the id as a ${stored}`, async ({ page }) => {
    await load(page);
    await addThroughForm(page, 'Delete Me');
    await addThroughDraft(page, 'Keep Me');
    const { id, keep } = await page.evaluate(stored => {
      const find = n => AppState.recipes.find(r => r.name === n).id;
      const as = v => stored === 'number' ? Number(v) : String(v);
      const id = as(find('Delete Me')), keep = as(find('Keep Me'));
      AppState.weeklyPlan.Monday = { breakfast: id, lunch: keep, dinner: null, snacks: [keep, id] };
      AppState.weeklyPlan.Friday = { breakfast: null, lunch: null, dinner: id, snacks: [] };
      AppState.plannedBatches = [
        { id: 'pb-gone', recipeId: String(id), servings: 2, addedAt: null },
        { id: 'pb-keep', recipeId: String(keep), servings: 2, addedAt: null }
      ];
      generateGroceryList();
      saveData();
      return { id, keep };
    }, stored);
    const sources = () => page.evaluate(() => AppState.groceryList.flatMap(g => g.plannedNeed?.sources || g.sources || []).join('|'));
    expect(await sources()).toContain('Delete Me');

    await deleteFromCard(page, 'Delete Me');

    const plan = () => page.evaluate(() => ({
      Monday: AppState.weeklyPlan.Monday,
      Friday: AppState.weeklyPlan.Friday,
      batches: AppState.plannedBatches.map(b => b.id)
    }));
    const expected = {
      Monday: { breakfast: null, lunch: keep, dinner: null, snacks: [keep] },
      Friday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
      batches: ['pb-keep']
    };
    expect(await plan()).toEqual(expected);
    expect(await sources()).not.toContain('Delete Me');
    expect(await sources()).toContain('Keep Me');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRestored(page, key => !!AppState.deletions.recipes[key], String(id));
    expect(await plan()).toEqual(expected);
  });
}

test('cancel, or an id that matches no recipe, deletes neither recipe nor photo', async ({ page }) => {
  await load(page);
  await addThroughForm(page, 'Delete Me');
  const before = await page.evaluate(() => AppState.recipes.length);
  await page.evaluate(() => { window.__photoDeletes.length = 0; });

  await deleteFromCard(page, 'Delete Me', '.confirm-cancel-btn');
  await page.evaluate(() => deleteRecipe('no-such-recipe'));
  await page.locator('.confirm-ok-btn').click();

  expect(await page.evaluate(() => AppState.recipes.length)).toBe(before);
  expect(await page.evaluate(() => window.__photoDeletes)).toEqual([]);
});
