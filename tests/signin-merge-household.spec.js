// AP-MP-20261224-078: what was planned, saved or priced on a device while signed out must
// survive sign-in (mergeCachedHouseholdEdits). This states CURRENT behaviour; TASK-122
// (T2, T5, T6b) may change these rules, and the expectations below should change with them.
const { test, expect } = require('@playwright/test');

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

async function openSignedIn(page) {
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
  }, [UID, CLOUD, DEVICE]);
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
