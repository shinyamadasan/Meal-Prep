// P0 2026-12-13 (D-106) real signed-in cold opens (SDK present at boot; onAuthStateChanged drives
// loadUserData), from independent re-check round 4. Non-pantry fields must never be overwritten with
// defaults, a late older read must not revert a newer chat restock, and a legitimately lower cloud
// version (recreated doc) must still be applied.
const { test, expect } = require('@playwright/test');
const KIMCHI_ID = 1784006524102.678;
const UID = 'incident-uid';
const clone = v => JSON.parse(JSON.stringify(v));
const kimchi = { id: KIMCHI_ID, name: 'Kimchi', category: 'Produce', quantity: 1, unit: 'jar',
  storage: 'fridge', purchaseDate: '2026-11-01', shelfLifeDays: 30, updatedAt: '2026-12-10T12:00:00.000Z' };
const rice = { id: 'rice-lot', name: 'Rice', category: 'Grains', quantity: 2, unit: 'kg', storage: 'pantry',
  updatedAt: '2026-12-10T12:00:00.000Z' };
const baseCloud = () => ({ version: 39010, pantry: [clone(kimchi), clone(rice)], recipes: [], cookedMeals: [],
  mealConsumptions: [], deletions: {},
  nutritionGoals: { calories: 1500, protein: 99, carbs: 100, fat: 50, fiber: 30, sodium: 1500 },
  cookHistory: [{ recipeId: 'r1', recipeName: 'Stew', date: '2026-12-01', servings: 4 }],
  inventoryVerifiedAt: '2026-12-12T08:00:00.000Z' });
const setKimchi = (cloud, fields, at) => { const n = clone(cloud); n.version++;
  n.pantry = n.pantry.map(r => String(r.id) === String(KIMCHI_ID) ? Object.assign({}, r, fields, { updatedAt: at }) : r); return n; };

async function mock(page, cloud) {
  await page.evaluate((cloud) => {
    const copy = v => JSON.parse(JSON.stringify(v));
    window.syncCloud = cloud; window.shownErrors = [];
    window.showErrorMessage = m => { window.shownErrors.push(m); };
    window.syncSnapshot = () => ({ exists: () => true, data: () => copy(window.syncCloud) });
    window.firebase = { db: {}, doc: () => ({}), collection: () => ({}),
      getDoc: async () => window.syncSnapshot(), getDocs: async () => ({ forEach() {} }),
      onSnapshot: (_r, cb) => { window.syncReceive = cb; },
      runTransaction: async (_db, cb) => cb({ get: async () => window.syncSnapshot(), set: (_r, d) => { window.syncCloud = copy(d); } }) };
  }, cloud);
}
async function openLocal(context, cloud, clear) {
  const page = await context.newPage();
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  if (clear) await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.clear();
    for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(k, '1');
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof saveData === 'function');
  await mock(page, cloud);
  return page;
}
// Real signed-in cold start: SDK present before app boot, onAuthStateChanged(user) drives loadUserData.
async function openSignedIn(context, cloudAtRead, cloudNow, holdRead) {
  const page = await context.newPage();
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await page.addInitScript(([uid, readCloud, nowCloud, hold]) => {
    const copy = v => JSON.parse(JSON.stringify(v));
    window.syncCloud = nowCloud; window.shownErrors = [];
    const snapOf = c => ({ exists: () => true, data: () => copy(c) });
    window.syncSnapshot = () => snapOf(window.syncCloud);
    window.firebase = { auth: {}, db: {}, doc: () => ({}), collection: () => ({}),
      onAuthStateChanged: (_a, cb) => { window.authCb = cb; setTimeout(() => cb({ uid }), 0); },
      getDoc: () => hold ? new Promise(res => { window.releaseRead = () => res(snapOf(readCloud)); }) : Promise.resolve(snapOf(window.syncCloud)),
      getDocs: async () => ({ forEach() {} }),
      onSnapshot: (_r, cb) => { window.syncReceive = cb; },
      runTransaction: async (_db, cb) => cb({ get: async () => window.syncSnapshot(), set: (_r, d) => { window.syncCloud = copy(d); window.wrote = (window.wrote || 0) + 1; } }) };
  }, [UID, cloudAtRead, cloudNow, holdRead]);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof saveData === 'function');
  return page;
}
const signIn = (page) => page.evaluate(async (uid) => {
  AppState.currentUser = { uid }; AppState.cloudReady = false; AppState.isOnline = true;
  await loadUserData(); setupRealtimeListeners(); saveToLocalStorage();
}, UID);
const k = (page) => page.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); return r && r.quantity; }, KIMCHI_ID);

test('cold open whose read arrives after another tab cached a newer chat change: no field reverted or defaulted', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const v1 = setKimchi(await a.evaluate(() => JSON.parse(JSON.stringify(window.syncCloud))), { quantity: 0 }, '2026-12-13T09:00:00.000Z');
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); saveToLocalStorage(); }, v1);
  const v2 = setKimchi(v1, { quantity: 1 }, '2026-12-13T10:00:00.000Z');
  // C cold-opens signed in; its read is answered at v1 but held.
  const c = await openSignedIn(context, v1, v2, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); saveToLocalStorage(); }, v2);
  await c.evaluate(() => window.releaseRead());
  await c.waitForTimeout(1500);
  const res = await c.evaluate(() => ({ wrote: window.wrote || 0, cloudReady: AppState.cloudReady, dataVersion: AppState.dataVersion,
    cloudVersion: window.syncCloud.version, goals: window.syncCloud.nutritionGoals && window.syncCloud.nutritionGoals.calories,
    cookHistory: (window.syncCloud.cookHistory || []).length, verified: window.syncCloud.inventoryVerifiedAt,
    memGoals: AppState.nutritionGoals.calories, memCook: AppState.cookHistory.length, errors: window.shownErrors }));
  expect(res.goals).toBe(1500);
  expect(res.cookHistory).toBe(1);
  expect(res.verified).toBe('2026-12-12T08:00:00.000Z');
  expect(res.memGoals).toBe(1500);
  // The late reply (v1) may be shown until the current snapshot arrives; it never reaches the cloud.
  expect(await c.evaluate(id => window.syncCloud.pantry.find(x => String(x.id) === String(id)).quantity, KIMCHI_ID)).toBe(1);
  await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
  expect(await k(c)).toBe(1);
  expect(await c.evaluate(id => window.syncCloud.pantry.find(x => String(x.id) === String(id)).quantity, KIMCHI_ID)).toBe(1);
});

test('phone cold open after a chat restock while closed shows the restock', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const v1 = setKimchi(await a.evaluate(() => JSON.parse(JSON.stringify(window.syncCloud))), { quantity: 0 }, '2026-12-13T09:00:00.000Z');
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); saveToLocalStorage(); }, v1);
  await a.close();
  // Chat restocks while the phone is closed (v2); phone cold-opens.
  const v2 = setKimchi(v1, { quantity: 4 }, '2026-12-13T10:00:00.000Z');
  const c = await openSignedIn(context, v2, v2, false);
  await c.waitForTimeout(1500);
  const res = await c.evaluate(() => ({ wrote: window.wrote || 0, cloudReady: AppState.cloudReady, dataVersion: AppState.dataVersion,
    goals: AppState.nutritionGoals.calories, cloudVersion: window.syncCloud.version }));
  expect(await k(c)).toBe(4);
  expect(res.goals).toBe(1500);
});

test('a recreated cloud doc with a lower version is still applied, and later snapshots too', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.close();
  const lower = baseCloud(); lower.version = 5; lower.pantry[0].quantity = 6; lower.pantry[0].updatedAt = '2026-12-13T11:00:00.000Z';
  const c = await openSignedIn(context, lower, lower, false);
  await c.waitForTimeout(1500);
  const res = await c.evaluate(() => ({ dataVersion: AppState.dataVersion, cloudReady: AppState.cloudReady }));
  // follow-up snapshot v6 from another device
  const next = clone(lower); next.version = 6; next.pantry[0].quantity = 2; next.pantry[0].updatedAt = '2026-12-13T12:00:00.000Z';
  await c.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, next);
  expect(await k(c)).toBe(2);
});

test('a first snapshot arriving before the cold-open read, cloud version lower than the cache, is applied', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.close();
  const lower = baseCloud(); lower.version = 5; lower.pantry[0].quantity = 6; lower.pantry[0].updatedAt = '2026-12-13T11:00:00.000Z';
  const c = await openSignedIn(context, lower, lower, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
  await c.evaluate(() => window.releaseRead());
  await c.waitForTimeout(1000);
  expect(await k(c)).toBe(6);
});
