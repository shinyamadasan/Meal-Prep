const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// Synthetic household: a manual row, a plan-generated row and a checked (bought) row
// whose purchase is already in the pantry.
async function load(page) {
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
      row(1, 'Synthetic manual item', { custom: true }),
      row(2, 'Synthetic planned item', { sources: ['Synthetic recipe (2 servings)'] }),
      row(3, 'Synthetic bought item', { custom: true })
    ];
    toggleGroceryItem(3); // saves, and moves the purchase into the pantry
    showTab('grocery');
  });
  await expect(page.locator('#grocery-list .grocery-item')).toHaveCount(3);
}

const names = page => page.evaluate(() => AppState.groceryList.map(i => i.name).sort());
const storedNames = page => page.evaluate(() => JSON.parse(localStorage.getItem(STORAGE_KEY)).groceryList.map(i => i.name).sort());
const pantry = page => page.evaluate(() => JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry);
const ALL = ['Synthetic bought item', 'Synthetic manual item', 'Synthetic planned item'];

async function clearList(page, button) {
  await page.locator('#clear-grocery').click();
  await page.locator(button).click();
  await expect(page.locator('.confirm-overlay')).toHaveCount(0);
}

async function reload(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForRestored(page, () => AppState.pantry.some(p => p.name === 'Synthetic bought item'));
}

test('a confirmed clear survives a reload and leaves bought stock in the pantry', async ({ page }) => {
  await load(page);
  const stock = await pantry(page);
  expect(stock.map(p => p.name)).toEqual(['Synthetic bought item']);

  await clearList(page, '.confirm-ok-btn');
  await expect(page.locator('#grocery-list .grocery-item')).toHaveCount(0);
  expect(await pantry(page)).toEqual(stock);

  await reload(page);
  expect(await names(page)).toEqual([]);
  expect(await storedNames(page)).toEqual([]);
  expect(await page.evaluate(() => AppState.pantry.map(p => [p.name, p.quantity]))).toEqual([['Synthetic bought item', 2]]);
});

test('cancelling leaves the list and storage unchanged', async ({ page }) => {
  await load(page);
  const stored = await page.evaluate(() => localStorage.getItem(STORAGE_KEY));

  await clearList(page, '.confirm-cancel-btn');
  expect(await names(page)).toEqual(ALL);
  expect(await page.evaluate(() => localStorage.getItem(STORAGE_KEY))).toBe(stored);

  await reload(page);
  expect(await names(page)).toEqual(ALL);
});

test('signed in, the clear reaches the cloud document and a later snapshot keeps it', async ({ page }) => {
  await load(page);
  await page.evaluate(async () => {
    const clone = value => JSON.parse(JSON.stringify(value));
    window.__cloud = { ...clone(buildFirestorePayload()), version: 1, lastSaved: new Date().toISOString() };
    const snapshot = () => ({ exists: () => true, data: () => clone(window.__cloud) });
    window.firebase = { db: {}, doc: () => ({}), collection: () => ({}),
      getDocs: async () => ({ forEach() {} }),
      getDoc: async () => snapshot(),
      onSnapshot: (_ref, cb) => { window.__push = () => cb(snapshot()); return () => {}; },
      runTransaction: async (_db, action) => {
        let pending;
        await action({ get: async () => snapshot(), set: (_ref, payload) => { pending = clone(payload); } });
        if (pending) window.__cloud = pending;
      }
    };
    AppState.currentUser = { uid: 'synthetic-clear' };
    AppState.cloudReady = false;
    await loadUserData(); // cloudReady only after the mocked cloud read
    setupRealtimeListeners();
  });
  await expect.poll(() => page.evaluate(() => AppState.cloudReady)).toBe(true);
  expect(await page.evaluate(() => window.__cloud.groceryList.length)).toBe(3);

  await clearList(page, '.confirm-ok-btn');
  await expect.poll(() => page.evaluate(() => window.__cloud.groceryList)).toEqual([]);

  // The echo of the save, then another device's later write on top of the cleared document.
  await page.evaluate(() => window.__push());
  expect(await names(page)).toEqual([]);
  await page.evaluate(() => {
    window.__cloud.version += 1;
    window.__cloud.nutritionGoals = { ...window.__cloud.nutritionGoals, calories: 1234 };
    window.__push();
  });
  await expect.poll(() => page.evaluate(() => AppState.nutritionGoals.calories)).toBe(1234);
  expect(await names(page)).toEqual([]);
  expect(await storedNames(page)).toEqual([]);
});
