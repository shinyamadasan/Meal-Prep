// AP-MP-20261224-078: what was planned, saved or priced on a device while signed out must
// survive sign-in (mergeCachedHouseholdEdits). AP-MP-20261224-099 adds this week's planned
// batches (plannedBatches), for sign-in and for JSON import. This states CURRENT behaviour; TASK-122
// (T2, T5, T6b) may change these rules, and the expectations below should change with them.
const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

const UID = 'synthetic-merge-uid';
const recipe = (id, name) => ({ id, name, category: 'dinner', servings: 2, ingredients: [],
  instructions: 'Synthetic.', updatedAt: '2026-12-01T00:00:00.000Z' });
const week = (slots) => Object.fromEntries(
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day =>
    [day, Object.assign({ breakfast: null, lunch: null, dinner: null, snacks: [] }, slots[day])]));
const household = (fields) => Object.assign({
  recipes: [recipe('cloud-dinner', 'Cloud dinner'), recipe('device-dinner', 'Device dinner'),
    recipe('device-lunch', 'Device lunch')],
  pantry: [], cookedMeals: [], deletions: {}
}, fields);

const CLOUD = household({
  version: 5,
  weeklyPlan: week({ Monday: { dinner: 'cloud-dinner' } }),
  myStores: ['Cloud Mart'],
  ingredientPrices: { rice: { 'Cloud Mart': 60 } }
});
// Differs from the cloud only in the plan, stores and prices.
const DEVICE = household({
  weeklyPlan: week({ Monday: { dinner: 'device-dinner' }, Tuesday: { lunch: 'device-lunch' } }),
  myStores: ['Device Grocer'],
  ingredientPrices: { rice: { 'Device Grocer': 45 }, egg: { 'Device Grocer': 9 } }
});

const batch = (id, recipeId, servings) => ({ id, recipeId, servings, addedAt: '2026-12-01T00:00:00.000Z' });
// id + recipe + servings, sorted, so order does not matter but a lost or doubled batch does.
const batchRows = list => (list || []).map(b => `${b.id} ${b.recipeId} x${b.servings}`).sort();

async function openSignedIn(page, cloudDoc = CLOUD, deviceDoc = DEVICE) {
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await page.addInitScript(([uid, cloud, device]) => {
    localStorage.clear();
    for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(k, '1');
    localStorage.setItem('mealPrepAppData', JSON.stringify(device));
    const copy = v => JSON.parse(JSON.stringify(v));
    window.fakeCloud = cloud;
    const snap = () => ({ exists: () => true, data: () => copy(window.fakeCloud) });
    window.firebase = { auth: {}, db: {}, doc: () => ({}), collection: () => ({}),
      onAuthStateChanged: (_auth, cb) => setTimeout(() => cb({ uid }), 0),
      getDoc: async () => snap(), getDocs: async () => ({ forEach() {} }), setDoc: async () => {},
      onSnapshot: () => () => {},
      runTransaction: async (_db, cb) => cb({ get: async () => snap(), set: (_ref, data) => { window.fakeCloud = copy(data); } }) };
  }, [UID, cloudDoc, deviceDoc]);
  await page.goto('/index.html');
  // The sign-in read has been applied and the device cache merged into it (the merge is synchronous).
  await page.waitForFunction(() => typeof AppState !== 'undefined' && AppState.cloudReady === true);
}

test('sign-in keeps the plan, store and price the cloud lacks, and the cloud wins a clash', async ({ page }) => {
  await openSignedIn(page);
  // Sign-in itself does not save when only these three differ. The 30-second autosave does:
  // run it now instead of waiting for the timer.
  await page.evaluate(() => autosaveChangedHousehold());

  const copies = await page.evaluate(() => {
    const pick = d => ({ weeklyPlan: d.weeklyPlan, myStores: d.myStores, ingredientPrices: d.ingredientPrices });
    return JSON.parse(JSON.stringify({
      AppState: pick(AppState),
      localStorage: pick(JSON.parse(localStorage.getItem('mealPrepAppData'))),
      cloud: pick(window.fakeCloud)
    }));
  });

  for (const [where, data] of Object.entries(copies)) {
    expect.soft(data.weeklyPlan.Tuesday.lunch, `device-only planned meal in ${where}`).toBe('device-lunch');
    expect.soft(data.weeklyPlan.Monday.dinner, `filled cloud slot in ${where}`).toBe('cloud-dinner');
    expect.soft(data.myStores, `stores in ${where}`).toEqual(['Cloud Mart', 'Device Grocer']);
    expect.soft(data.ingredientPrices.egg, `device-only ingredient price in ${where}`).toEqual({ 'Device Grocer': 9 });
    expect.soft(data.ingredientPrices.rice, `cloud price for the same ingredient in ${where}`).toEqual({ 'Cloud Mart': 60 });
  }
});

test('sign-in keeps a device-only planned batch, and the cloud wins a clash', async ({ page }) => {
  await openSignedIn(page,
    Object.assign({}, CLOUD, { plannedBatches: [batch('pb-shared', 'cloud-dinner', 4), batch('pb-cloud', 'cloud-dinner', 2)] }),
    Object.assign({}, DEVICE, { plannedBatches: [batch('pb-shared', 'cloud-dinner', 7), batch('pb-device', 'device-lunch', 3)] }));
  await page.evaluate(() => autosaveChangedHousehold());

  const copies = await page.evaluate(() => JSON.parse(JSON.stringify({
    AppState: AppState.plannedBatches,
    localStorage: JSON.parse(localStorage.getItem('mealPrepAppData')).plannedBatches,
    cloud: window.fakeCloud.plannedBatches
  })));

  for (const [where, list] of Object.entries(copies)) {
    expect.soft(batchRows(list), `planned batches in ${where}`).toEqual(
      ['pb-cloud cloud-dinner x2', 'pb-device device-lunch x3', 'pb-shared cloud-dinner x4']);
  }
});

test('a JSON import adds the missing planned batch and leaves existing ones alone', async ({ page }) => {
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  const device = Object.assign({}, DEVICE, { plannedBatches: [batch('pb-shared', 'device-dinner', 3), batch('pb-device', 'device-lunch', 5)] });
  await page.addInitScript(data => {
    if (sessionStorage.getItem('seeded')) return; // the reload must read what the app saved
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(k, '1');
    localStorage.setItem('mealPrepAppData', JSON.stringify(data));
  }, device);
  await page.goto('/index.html');
  await waitForAppReady(page);

  await page.evaluate(() => showTab('recipes'));
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.recipe-io-btns button[onclick="importData()"]').click();
  await (await chooser).setFiles({ name: 'synthetic.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: '1.6',
      plannedBatches: [batch('pb-shared', 'device-dinner', 8), batch('pb-file', 'cloud-dinner', 2)] })) });
  // Inside the dialog: the page has its own Import button, which the dialog covers once it opens.
  await page.locator('.confirm-overlay').getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported and merged into your data.')).toBeVisible();

  const expected = ['pb-device device-lunch x5', 'pb-file cloud-dinner x2', 'pb-shared device-dinner x3'];
  expect(batchRows(await page.evaluate(() => AppState.plannedBatches))).toEqual(expected);
  await page.reload();
  await waitForAppReady(page);
  expect(batchRows(await page.evaluate(() => AppState.plannedBatches))).toEqual(expected);
});
