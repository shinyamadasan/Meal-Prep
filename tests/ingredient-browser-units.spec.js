const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// AP-MP-20261225-122: the ingredient browser labels a lot with the unit its number is stored in.
// All data is synthetic.

// Database units differ from the stored ones on purpose: Chicken Breast is 'kg' there.
const LOTS = [
  { id: 't_chicken', name: 'Chicken Breast', category: 'Protein', storage: 'fridge', quantity: 500, unit: 'g' },
  { id: 't_thigh', name: 'Chicken Thigh', category: 'Protein', storage: 'fridge', quantity: 3 },
  { id: 't_pork', name: 'Ground Pork', category: 'Protein', storage: 'fridge', quantity: 4, unit: '' }
];

const chip = (page, name) => page.locator('#ib-content .ib-chip--active[data-name="' + name + '"]');
const lots = page => page.evaluate(() => JSON.parse(JSON.stringify(AppState.pantry)));

async function load(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(seed => {
    AppState.pantry = seed.map(lot => Object.assign({ purchaseDate: null, shelfLifeDays: 3 }, lot));
    saveData();
    openIngredientBrowser();
  }, LOTS);
}

for (const [width, height] of [[390, 844], [1280, 800]]) {
  test(`a lot is labelled with its stored unit, before and after editing (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await load(page);
    const row = chip(page, 'Chicken Breast');
    await expect(row.locator('.ib-qty')).toHaveValue('500');
    await expect(row.locator('.ib-unit')).toHaveText('g');
    await expect(row.locator('.ib-unit')).toBeVisible();

    const before = await lots(page);
    await row.locator('.ib-qty').fill('750');
    await row.locator('.ib-qty').blur();
    await expect(row.locator('.ib-unit')).toHaveText('g');
    const after = await lots(page);
    expect(after[0].quantity).toBe(750);
    const rest = ({ quantity, updatedAt, ...lot }) => lot;
    expect(rest(after[0])).toEqual(rest(before[0]));
    expect(after.slice(1)).toEqual(before.slice(1));

    await page.reload();
    await waitForRestored(page, () => AppState.pantry.some(p => p.id === 't_chicken' && p.quantity === 750));
    await page.evaluate(() => openIngredientBrowser());
    await expect(row.locator('.ib-qty')).toHaveValue('750');
    await expect(row.locator('.ib-unit')).toHaveText('g');
  });
}

test('a lot with no stored unit says so, and opening rewrites nothing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  for (const [name, qty] of [['Chicken Thigh', '3'], ['Ground Pork', '4']]) {
    await expect(chip(page, name).locator('.ib-qty')).toHaveValue(qty);
    await expect(chip(page, name).locator('.ib-unit')).toHaveText('no unit');
  }
  const stored = await lots(page);
  expect(stored.map(p => [p.quantity, p.unit])).toEqual([[500, 'g'], [3, undefined], [4, '']]);
});
