// OWN-MP-261227-RENAME: a recipe renamed offline keeps its new name after the app closes before syncing
// and reopens online. Synthetic data, local server, mocked Firestore.
const { test, expect } = require('@playwright/test');

const UID = 'rename-uid';
const cloud = () => ({ version: 1, pantry: [], cookedMeals: [], recipes: [{ id: 'r-sin', name: 'Sinangag',
  servings: 2, ingredients: [], instructions: '', updatedAt: '2026-12-10T12:00:00.000Z' }] });

// Fake SDK on window.syncCloud; window.syncOffline makes every read and write fail.
function fakeFirestore([initial, uid]) {
  const copy = v => JSON.parse(JSON.stringify(v));
  window.syncCloud = initial;
  const snap = () => ({ exists: () => true, data: () => copy(window.syncCloud) });
  const check = () => { if (window.syncOffline) throw new Error('offline'); };
  window.firebase = { db: {}, doc: () => ({}), collection: () => ({}),
    getDoc: async () => { check(); return snap(); },
    getDocs: async () => ({ forEach() {} }),
    onSnapshot: () => {},
    runTransaction: async (_db, cb) => { check(); return cb({ get: async () => snap(),
      set: (_r, d) => { window.syncCloud = copy(d); } }); } };
  // Signed-in cold start: onAuthStateChanged drives the app's own sign-in load.
  if (uid) Object.assign(window.firebase, { auth: {},
    onAuthStateChanged: (_a, cb) => { setTimeout(() => cb({ uid }), 0); } });
}

async function newPage(context) {
  const page = await context.newPage();
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  return page;
}

test('a recipe renamed offline keeps its new name after the app closes and reopens online', async ({ context }) => {
  const a = await newPage(context);
  await a.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1'); localStorage.clear();
    for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(k, '1');
  });
  await a.goto('/index.html');
  await a.waitForFunction(() => typeof saveData === 'function');
  await a.evaluate(fakeFirestore, [cloud(), null]);
  await a.evaluate(async uid => {
    AppState.currentUser = { uid }; AppState.cloudReady = false; AppState.isOnline = true;
    await loadUserData(); saveToLocalStorage(); await saveData();
  }, UID);
  const synced = await a.evaluate(() => window.syncCloud);

  // Offline: rename through the real recipe form, then close before anything reaches the cloud.
  await a.evaluate(() => {
    window.syncOffline = true; AppState.isOnline = false;
    openEditRecipeModal('r-sin');
    document.getElementById('recipe-name').value = 'Garlic rice';
    if (!document.querySelector('.ingredient-item')) addIngredientField();
    const inputs = document.querySelector('.ingredient-item').querySelectorAll('input, select');
    inputs[0].value = 'Rice'; inputs[1].value = '1';
    [2, 3].forEach(i => { inputs[i].value = inputs[i].options ? inputs[i].options[inputs[i].options.length - 1].value : 'cup'; });
    saveRecipe({ preventDefault() {}, target: document.getElementById('recipe-form') });
  });
  expect(await a.evaluate(() => window.syncCloud.recipes[0].name)).toBe('Sinangag');
  expect(await a.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.find(r => r.id === 'r-sin').name)).toBe('Garlic rice');
  await a.close();

  const b = await newPage(context);
  await b.addInitScript(fakeFirestore, [synced, UID]);
  await b.goto('/index.html');
  // No save is called here: sign-in itself has to send the newer device copy up.
  await expect.poll(() => b.evaluate(() => window.syncCloud.recipes.find(r => r.id === 'r-sin').name)).toBe('Garlic rice');
  expect(await b.evaluate(() => AppState.recipes.find(r => r.id === 'r-sin').name)).toBe('Garlic rice');
  expect(await b.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.find(r => r.id === 'r-sin').name)).toBe('Garlic rice');
});
