const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261225-120: a repeat visit to Shop keeps an unchanged #grocery-list, and any
// change to a row still shows on the next render. Synthetic household, local server only.
test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => route.request().url().startsWith(test.info().project.use.baseURL + '/')
    ? route.continue() : route.abort());
  await page.addInitScript(() => {
    ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone'].forEach(key => localStorage.setItem(key, '1'));
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.evaluate(() => {
    const row = (id, name, extra) => ({ id, name, category: 'Vegetable', quantity: 2, unit: 'pcs', checked: false, ...extra });
    AppState.pantry = [];
    AppState.groceryList = [
      row(1, 'Synthetic apple', { custom: true }),
      row(2, 'Synthetic banana', { custom: true }),
      row(3, 'Synthetic suggestion', { suggested: true })
    ];
    showTab('grocery');
  });
  await expect(rows(page)).toHaveCount(3);
});

const rows = page => page.locator('#grocery-list .grocery-item');
const row = (page, name) => page.locator(`#grocery-list .grocery-item[aria-label="${name}"]`);
const tab = (page, id) => page.evaluate(id => showTab(id), id);
const mark = page => page.evaluate(() => { window.__rows = [...document.querySelectorAll('#grocery-list .grocery-item')]; });
const kept = page => page.evaluate(() => {
  const now = [...document.querySelectorAll('#grocery-list .grocery-item')];
  return now.length === window.__rows.length && now.every((node, i) => node === window.__rows[i]);
});

// Change data while away from Shop, then come back through the tab button path.
async function revisitAfter(page, change) {
  await tab(page, 'dashboard');
  await page.evaluate(change);
  await tab(page, 'grocery');
}

test('a second visit with no data change keeps the same row nodes', async ({ page }) => {
  await mark(page);
  await revisitAfter(page, () => {});
  expect(await kept(page)).toBe(true);
  await revisitAfter(page, () => {});
  expect(await kept(page)).toBe(true);
});

test('check, uncheck and add show on the next render', async ({ page }) => {
  const box = () => row(page, 'Synthetic apple').locator('.grocery-checkbox');
  await row(page, 'Synthetic apple').click();
  await expect(box()).toBeChecked();
  await row(page, 'Synthetic apple').click();
  await expect(box()).not.toBeChecked();

  await revisitAfter(page, () => {
    AppState.groceryList.push({ id: 4, name: 'Synthetic cherry', category: 'Vegetable', quantity: 1, unit: 'pcs', checked: false });
  });
  await expect(row(page, 'Synthetic cherry')).toBeVisible();
  await revisitAfter(page, () => { AppState.groceryList.find(i => i.id === 2).checked = true; });
  await expect(row(page, 'Synthetic banana').locator('.grocery-checkbox')).toBeChecked();
});

test('dismissing a suggestion removes its row', async ({ page }) => {
  await row(page, 'Synthetic suggestion').locator('.grocery-dismiss-btn').click();
  await expect(rows(page)).toHaveCount(2);
  await revisitAfter(page, () => {});
  await expect(rows(page)).toHaveCount(2);
});

test('a pantry stock change flips In stock both ways', async ({ page }) => {
  const badge = () => row(page, 'Synthetic apple').locator('.pantry-badge');
  await expect(badge()).toHaveCount(0);
  await revisitAfter(page, () => { AppState.pantry = [{ id: 'p1', name: 'Synthetic apple', quantity: 5, unit: 'pcs', category: 'Vegetable' }]; });
  await expect(badge()).toHaveCount(1);
  await expect(page.locator('#grocery-list .grocery-stock-bar')).toContainText('1 already in your kitchen');
  await revisitAfter(page, () => { AppState.pantry = []; });
  await expect(badge()).toHaveCount(0);
});

test('a price change shows, and cost summary and budget update on each entry', async ({ page }) => {
  await page.evaluate(() => {
    window.__calls = 0;
    const budget = updateBudgetDisplay;
    window.updateBudgetDisplay = () => { window.__calls++; budget(); };
  });
  await mark(page);
  await revisitAfter(page, () => {});
  expect(await kept(page)).toBe(true);
  expect(await page.evaluate(() => window.__calls)).toBeGreaterThan(0);

  await revisitAfter(page, () => {
    AppState.customIngredients = [{ name: 'Synthetic apple', pricePerUnit: 37, unit: 'pcs' }];
  });
  await expect(row(page, 'Synthetic apple').locator('.ingredient-price')).toContainText('₱74');

  // The summary element is refreshed even when the list itself is kept.
  await mark(page);
  await revisitAfter(page, () => { document.getElementById('weekly-cost-summary').innerHTML = 'stale'; });
  expect(await kept(page)).toBe(true);
  await expect(page.locator('#weekly-cost-summary')).not.toContainText('stale');
});

test('a DOM-only checkbox change does not leave a stale row', async ({ page }) => {
  await revisitAfter(page, () => { document.querySelector('#grocery-list .grocery-checkbox').checked = true; });
  await expect(page.locator('#grocery-list .grocery-checkbox:checked')).toHaveCount(0);
});

test('Clear List shows the empty state, and new rows replace it', async ({ page }) => {
  await page.locator('#clear-grocery').click();
  await page.locator('.confirm-ok-btn').click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#grocery-list .empty-state')).toBeVisible();
  await revisitAfter(page, () => {});
  await expect(page.locator('#grocery-list .empty-state')).toBeVisible();
  await revisitAfter(page, () => { AppState.groceryList = [{ id: 1, name: 'Synthetic apple', category: 'Vegetable', quantity: 2, unit: 'pcs', checked: false }]; });
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('#grocery-list .empty-state')).toHaveCount(0);
});

test('the Price List round trip still shows the list, and switching tabs writes nothing', async ({ page }) => {
  await page.locator('#shop-subtab-prices').click();
  await expect(page.locator('#grocery-list')).toBeHidden();
  await revisitAfter(page, () => {});
  await expect(page.locator('#grocery-list')).toBeVisible();
  await expect(rows(page)).toHaveCount(3);

  await page.evaluate(() => {
    window.__writes = 0;
    const save = saveData, local = Storage.prototype.setItem;
    window.saveData = (...args) => { window.__writes++; return save(...args); };
    Storage.prototype.setItem = function (key, value) { if (key === STORAGE_KEY) window.__writes++; return local.call(this, key, value); };
  });
  for (let i = 0; i < 3; i++) await revisitAfter(page, () => {});
  expect(await page.evaluate(() => window.__writes)).toBe(0);
});
