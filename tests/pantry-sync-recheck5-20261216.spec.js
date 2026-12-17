// P0 2026-12-13 (D-106) independent re-check round 5 (2026-12-16) regressions: durable "Keep saved",
// stale snapshot replay, recreated cloud documents, listener-first cold starts, storage failure while
// parking, stale banners across tabs, and the offline (no SDK) fallback keeping the baseline.
const { test, expect } = require('@playwright/test');
const KIMCHI_ID = 1784006524102.678;
const UID = 'incident-uid';
const clone = v => JSON.parse(JSON.stringify(v));
const kimchi = { id: KIMCHI_ID, name: 'Kimchi', category: 'Produce', quantity: 1, unit: 'jar',
  storage: 'fridge', purchaseDate: '2026-11-01', shelfLifeDays: 30, updatedAt: '2026-12-10T12:00:00.000Z' };
const rice = { id: 'rice-lot', name: 'Rice', category: 'Grains', quantity: 2, unit: 'kg', storage: 'pantry',
  updatedAt: '2026-12-10T12:00:00.000Z' };
const baseCloud = () => ({ version: 39010, pantry: [clone(kimchi), clone(rice)], recipes: [], cookedMeals: [],
  mealConsumptions: [], deletions: {} });
const setKimchi = (cloud, fields, at) => { const n = clone(cloud); n.version++;
  n.pantry = n.pantry.map(r => String(r.id) === String(KIMCHI_ID) ? Object.assign({}, r, fields, { updatedAt: at }) : r); return n; };

async function mock(page, cloud) {
  await page.evaluate((cloud) => {
    const copy = v => JSON.parse(JSON.stringify(v));
    window.syncCloud = cloud; window.shownErrors = []; window.syncOffline = false;
    window.showErrorMessage = m => { window.shownErrors.push(m); };
    window.syncSnapshot = () => ({ exists: () => true, data: () => copy(window.syncCloud) });
    window.firebase = { db: {}, doc: () => ({}), collection: () => ({}),
      getDoc: async () => { if (window.syncOffline) throw new Error('offline'); return window.syncSnapshot(); },
      getDocs: async () => ({ forEach() {} }),
      onSnapshot: (_r, cb) => { window.syncReceive = cb; },
      runTransaction: async (_db, cb) => { if (window.syncOffline) throw new Error('offline'); return cb({ get: async () => window.syncSnapshot(),
        set: (_r, d) => { window.syncCloud = copy(d); } }); } };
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
// Real signed-in cold start: SDK present before boot, onAuthStateChanged(user) drives loadUserData.
async function openSignedIn(context, cloudAtRead, cloudNow, holdRead) {
  const page = await context.newPage();
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await page.addInitScript(([uid, readCloud, nowCloud, hold]) => {
    const copy = v => JSON.parse(JSON.stringify(v));
    window.syncCloud = nowCloud; window.wrote = 0;
    const snapOf = c => ({ exists: () => true, data: () => copy(c) });
    window.syncSnapshot = () => snapOf(window.syncCloud);
    window.firebase = { auth: {}, db: {}, doc: () => ({}), collection: () => ({}),
      onAuthStateChanged: (_a, cb) => { setTimeout(() => cb({ uid }), 0); },
      getDoc: () => hold ? new Promise(res => { window.releaseRead = () => res(snapOf(readCloud)); }) : Promise.resolve(snapOf(window.syncCloud)),
      getDocs: async () => ({ forEach() {} }),
      onSnapshot: (_r, cb) => { window.syncReceive = cb; },
      runTransaction: async (_db, cb) => cb({ get: async () => window.syncSnapshot(),
        set: (_r, d) => { window.syncCloud = copy(d); window.wrote++; } }) };
  }, [UID, cloudAtRead, cloudNow, holdRead]);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof saveData === 'function');
  await page.evaluate(() => { window.shownErrors = []; window.showErrorMessage = m => { window.shownErrors.push(m); }; });
  return page;
}
const signIn = (page) => page.evaluate(async (uid) => {
  AppState.currentUser = { uid }; AppState.cloudReady = false; AppState.isOnline = true;
  await loadUserData(); setupRealtimeListeners(); saveToLocalStorage();
}, UID);
const k = (page) => page.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); return r && r.quantity; }, KIMCHI_ID);
const cloudK = page => page.evaluate(id => window.syncCloud.pantry.find(x => String(x.id) === String(id)).quantity, KIMCHI_ID);
const cachedK = page => page.evaluate(id => JSON.parse(localStorage.getItem('mealPrepAppData')).pantry
  .find(x => String(x.id) === String(id)).quantity, KIMCHI_ID);
const parked = page => page.evaluate(() => loadPantryConflicts().map(e => [e.id, e.phone && e.phone.quantity]));
const settle = page => page.waitForTimeout(1200);

// Device holds an offline edit (3) against baseline 1, then closes.
async function offlineEditThenClose(context) {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.evaluate(id => { AppState.isOnline = false; const r = AppState.pantry.find(x => String(x.id) === String(id));
    r.quantity = 3; stampUpdated(r); return saveData(); }, KIMCHI_ID);
  await a.close();
}

test('finding 1: "Keep saved" after a cold-open park is durable; a later chat restock is never overwritten', async ({ context }) => {
  await offlineEditThenClose(context);
  const v1 = setKimchi(baseCloud(), { quantity: 0 }, '2026-12-16T09:00:00.000Z');
  const c = await openSignedIn(context, v1, v1, false);
  await settle(c);
  expect(await k(c)).toBe(0);
  expect(await parked(c)).toEqual([[String(KIMCHI_ID), 3]]);
  expect(await cachedK(c)).toBe(0); // the parked copy no longer sits in the cache as an "edit"
  await c.locator('#sync-conflict-banner button', { hasText: 'Keep saved' }).click();
  expect(await parked(c)).toEqual([]);
  await c.close();
  const v2 = setKimchi(v1, { quantity: 1 }, '2026-12-16T10:00:00.000Z');
  const d = await openSignedIn(context, v2, v2, false);
  await settle(d);
  expect(await k(d)).toBe(1);
  expect(await cloudK(d)).toBe(1);
  expect(await parked(d)).toEqual([]);
});

test('finding 1: without any choice, a chat restock after the park is still not overwritten on reopen', async ({ context }) => {
  await offlineEditThenClose(context);
  const v1 = setKimchi(baseCloud(), { quantity: 0 }, '2026-12-16T09:00:00.000Z');
  const c = await openSignedIn(context, v1, v1, false);
  await settle(c);
  await c.close();
  const v2 = setKimchi(v1, { quantity: 1 }, '2026-12-16T10:00:00.000Z');
  const d = await openSignedIn(context, v2, v2, false);
  await settle(d);
  expect(await cloudK(d)).toBe(1);
  expect(await parked(d)).toEqual([[String(KIMCHI_ID), 3]]); // still parked, still resolvable
});

test('finding 2: a stale snapshot replayed into the cache never reaches the cloud on the next cold open', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const b = await openLocal(context, baseCloud());
  await signIn(b);
  // One cloud: the chat changes are the next revisions after the newest either tab has confirmed.
  const latest = await b.evaluate(() => JSON.parse(JSON.stringify(window.syncCloud)));
  const v1 = setKimchi(latest, { quantity: 0 }, '2026-12-16T09:00:00.000Z');
  const v2 = setKimchi(v1, { quantity: 1 }, '2026-12-16T10:00:00.000Z');
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); saveToLocalStorage(); }, v2);
  await b.evaluate(() => saveToLocalStorage()); // B takes A's cached rows
  // Frozen tab B replays v1 and is closed before v2 arrives; its saves cannot reach the cloud.
  await b.evaluate(v1 => { window.firebase.runTransaction = async () => { throw new Error('network dropped'); };
    window.syncCloud = v1; window.syncReceive(window.syncSnapshot()); }, v1);
  const blob = await b.evaluate(id => { const x = JSON.parse(localStorage.getItem('mealPrepAppData'));
    const f = rows => rows.find(r => String(r.id) === String(id)).quantity;
    return [f(x.pantry), f(x.cloudBaseline.pantry)]; }, KIMCHI_ID);
  expect(blob).toEqual([0, 0]); // the replayed row is cached with the baseline row it came from
  await a.close(); await b.close();
  const c = await openSignedIn(context, v2, v2, false);
  await settle(c);
  expect(await cloudK(c)).toBe(1);
  expect(await k(c)).toBe(1);
  expect(await c.evaluate(() => window.wrote)).toBe(0);
});

test('finding 3: after a cloud document is recreated, a later saved change is never overwritten by the cached copy', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.close();
  const lower = baseCloud(); lower.version = 5; lower.pantry[0].quantity = 6; lower.pantry[0].updatedAt = '2026-12-16T11:00:00.000Z';
  const c = await openSignedIn(context, lower, lower, false);
  await settle(c);
  expect(await k(c)).toBe(6);
  await c.evaluate(() => saveData());
  const recreated = await c.evaluate(() => JSON.parse(JSON.stringify(window.syncCloud)));
  await c.close();
  const changed = setKimchi(recreated, { quantity: 1 }, '2026-12-16T12:00:00.000Z');
  const d = await openSignedIn(context, changed, changed, false);
  await settle(d);
  expect(await cloudK(d)).toBe(1);
  expect(await k(d)).toBe(1);
  expect(await parked(d)).toEqual([]);
});

test('finding 4: a realtime snapshot arriving before the cold-open read causes no conflict and blocks nothing', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.close();
  const v1 = setKimchi(baseCloud(), { quantity: 0 }, '2026-12-16T09:00:00.000Z');
  const c = await openSignedIn(context, v1, v1, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  expect(await k(c)).toBe(0);
  expect(await cachedK(c)).toBe(0);
  expect(await c.evaluate(() => window.shownErrors.filter(m => /conflict/i.test(m)))).toEqual([]);
  expect(await parked(c)).toEqual([]);
  await c.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 7; stampUpdated(r); return saveData(); });
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(7);
  expect(await cloudK(c)).toBe(0);
});

test('finding 5: when the parked copy cannot be stored, nothing is replaced and the device copy survives', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.evaluate(id => { AppState.isOnline = false; const r = AppState.pantry.find(x => String(x.id) === String(id));
    r.quantity = 3; stampUpdated(r); return saveData(); }, KIMCHI_ID);
  await a.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.restoreStorage = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function(key, value) {
      if (key === 'mealPrepPantryConflicts' || key === 'mealPrepSyncBackup') throw new DOMException('full', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  const v1 = setKimchi(baseCloud(), { quantity: 0 }, '2026-12-16T09:00:00.000Z');
  await a.evaluate(cloud => { window.syncCloud = cloud; AppState.isOnline = true; window.syncReceive(window.syncSnapshot()); }, v1);
  expect(await k(a)).toBe(3);
  expect(await cachedK(a)).toBe(3);
  expect(await parked(a)).toEqual([]);
  expect(await cloudK(a)).toBe(0);
  // Storage recovers: the next snapshot parks the device copy normally.
  await a.evaluate(() => { window.restoreStorage(); window.syncReceive(window.syncSnapshot()); });
  expect(await k(a)).toBe(0);
  expect(await parked(a)).toEqual([[String(KIMCHI_ID), 3]]);
});

test('finding 6: a stale banner never settles a newer copy parked by another tab', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const b = await openLocal(context, baseCloud());
  await signIn(b);
  const entry = (q, cq, rev) => ({ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev,
    at: '2026-12-16T09:00:00.000Z', phone: Object.assign({}, kimchi, { quantity: q }), cloud: Object.assign({}, kimchi, { quantity: cq }) });
  await a.evaluate(e => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); }, entry(3, 0, 'rev-a'));
  await b.evaluate(e => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); }, entry(7, 2, 'rev-b'));
  for (const label of ['Keep saved', 'Use this device']) {
    await a.evaluate(() => { syncConflictBannerHtml = ''; });
    await a.evaluate(() => { document.getElementById('sync-conflict-banner').innerHTML = document.getElementById('sync-conflict-banner').innerHTML.replace(/rev-b/g, 'rev-a'); });
    await a.locator('#sync-conflict-banner button', { hasText: label }).click();
    expect(await parked(a)).toEqual([[String(KIMCHI_ID), 7]]);
    expect(await a.evaluate(() => window.shownErrors.some(m => /newer copy of Kimchi/.test(m)))).toBe(true);
  }
  expect(await k(a)).toBe(1);
});

test('should-fix 7: an offline save with no SDK keeps the cached baseline for the signed-in recovery', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.close();
  const b = await openLocal(context, baseCloud());
  // No account and no cloud baseline in this tab (SDK unavailable): an unrelated offline edit.
  await b.evaluate(() => { AppState.currentUser = null; loadFromLocalStorage();
    const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 7; stampUpdated(r); saveToLocalStorage(); });
  expect(await b.evaluate(() => !!JSON.parse(localStorage.getItem('mealPrepAppData')).cloudBaseline)).toBe(true);
  await b.close();
  const v1 = setKimchi(baseCloud(), { quantity: 0 }, '2026-12-16T09:00:00.000Z');
  const c = await openSignedIn(context, v1, v1, false);
  await settle(c);
  expect(await k(c)).toBe(0);
  expect(await parked(c)).toEqual([]);
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(7);
});

// ── Re-check round 6 (2026-12-16) ───────────────────────────────────────────
const blockStorage = (page, keys) => page.evaluate(keys => {
  const original = window.originalSetItem || Storage.prototype.setItem;
  window.originalSetItem = original;
  window.restoreStorage = () => { Storage.prototype.setItem = original; };
  Storage.prototype.setItem = function(key, value) {
    if (keys.indexOf(key) >= 0) throw new DOMException('full', 'QuotaExceededError');
    return original.call(this, key, value);
  };
}, keys);

test('round 6 #1: a refused park during a save never replaces the device edit', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.evaluate(id => { window.syncCloud.version++; window.syncCloud.pantry.find(x => String(x.id) === String(id)).quantity = 0;
    window.syncCloud.pantry.find(x => String(x.id) === String(id)).updatedAt = '2026-12-16T09:00:00.000Z'; }, KIMCHI_ID);
  await a.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 3; stampUpdated(r); }, KIMCHI_ID);
  await blockStorage(a, ['mealPrepPantryConflicts', 'mealPrepSyncBackup']);
  await a.evaluate(() => saveData());
  await a.evaluate(() => saveData()); // a retry keeps it too
  expect(await k(a)).toBe(3);
  expect(await cachedK(a)).toBe(3);
  expect(await cloudK(a)).toBe(0);
  expect(await parked(a)).toEqual([]);
});

for (const [label, stamp] of [['equal timestamps', '2026-12-16T10:00:00.000Z'], ['no device timestamp', null],
  ['device clock 30 s ahead', '2026-12-16T10:00:30.000Z']]) {
  test(`round 6 #2: a stale pantry replay never reaches the cloud (${label})`, async ({ context }) => {
    const a = await openLocal(context, baseCloud(), true);
    await signIn(a);
    const b = await openLocal(context, baseCloud());
    await signIn(b);
    const latest = await b.evaluate(() => JSON.parse(JSON.stringify(window.syncCloud)));
    const v1 = setKimchi(latest, { quantity: 0 }, stamp || 'x');
    if (!stamp) v1.pantry.forEach(r => { if (String(r.id) === String(KIMCHI_ID)) delete r.updatedAt; });
    const v2 = setKimchi(v1, { quantity: 1 }, '2026-12-16T10:00:00.000Z');
    await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); saveToLocalStorage(); }, v2);
    await b.evaluate(() => saveToLocalStorage());
    await b.evaluate(v1 => { window.firebase.runTransaction = async () => { throw new Error('network dropped'); };
      window.syncCloud = v1; window.syncReceive(window.syncSnapshot()); }, v1);
    await a.close(); await b.close();
    const c = await openSignedIn(context, v2, v2, false);
    await settle(c);
    expect(await cloudK(c)).toBe(1);
    expect(await k(c)).toBe(1);
    expect(await c.evaluate(() => window.wrote)).toBe(0);
  });
}

test('round 6 #3: a stale cooked-meal replay never overwrites the newer saved meal', async ({ context }) => {
  const meal = { id: 'meal-1', recipeId: null, recipeName: 'Stew', cookedAt: '2026-12-15T18:00:00.000Z',
    initialPortions: 4, portionsRemaining: 4, storage: 'fridge', updatedAt: '2026-12-15T18:00:00.000Z' };
  const withMeal = () => Object.assign(baseCloud(), { cookedMeals: [clone(meal)] });
  const setMeal = (cloud, fields, at) => { const n = clone(cloud); n.version++;
    n.cookedMeals = n.cookedMeals.map(m => Object.assign({}, m, fields, { updatedAt: at })); return n; };
  const a = await openLocal(context, withMeal(), true);
  await signIn(a);
  const b = await openLocal(context, withMeal());
  await signIn(b);
  const latest = await b.evaluate(() => JSON.parse(JSON.stringify(window.syncCloud)));
  const v1 = setMeal(latest, { storage: 'freezer' }, '2026-12-16T09:00:00.000Z');
  const v2 = setMeal(v1, { storage: 'fridge' }, '2026-12-16T10:00:00.000Z');
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); saveToLocalStorage(); }, v2);
  await b.evaluate(() => saveToLocalStorage());
  await b.evaluate(v1 => { window.firebase.runTransaction = async () => { throw new Error('network dropped'); };
    window.syncCloud = v1; window.syncReceive(window.syncSnapshot()); }, v1);
  await a.close(); await b.close();
  const c = await openSignedIn(context, v2, v2, false);
  await settle(c);
  expect(await c.evaluate(() => window.syncCloud.cookedMeals[0].storage)).toBe('fridge');
  expect(await c.evaluate(() => AppState.cookedMeals[0].storage)).toBe('fridge');
  expect(await c.evaluate(() => window.wrote)).toBe(0);
});

test('round 6 #4: "Use this device" keeps the parked copy until the chosen row is stored', async ({ context }) => {
  await offlineEditThenClose(context);
  const v1 = setKimchi(baseCloud(), { quantity: 0 }, '2026-12-16T09:00:00.000Z');
  const c = await openSignedIn(context, v1, v1, false);
  await settle(c);
  expect(await parked(c)).toEqual([[String(KIMCHI_ID), 3]]);
  await blockStorage(c, ['mealPrepAppData']);
  await c.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  expect(await parked(c)).toEqual([[String(KIMCHI_ID), 3]]);
  expect(await k(c)).toBe(0);
  await c.evaluate(() => window.restoreStorage());
  await c.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await c.waitForTimeout(300);
  expect(await parked(c)).toEqual([]);
  expect(await k(c)).toBe(3);
  expect(await cloudK(c)).toBe(3);
});

test('round 6 #4: an explicit restore survives a cloud deletion stamped ahead of this device clock', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const future = new Date(Date.now() + 120000).toISOString();
  const deleted = clone(await a.evaluate(() => window.syncCloud)); deleted.version++;
  deleted.pantry = deleted.pantry.filter(r => String(r.id) !== String(KIMCHI_ID));
  deleted.deletions = { pantry: { [String(KIMCHI_ID)]: future } };
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, deleted);
  expect(await k(a)).toBe(undefined);
  await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
      phone: Object.assign({}, kimchi, { quantity: 3 }), cloud: null }]);
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await a.waitForTimeout(300);
  expect(await k(a)).toBe(3);
  expect(await cloudK(a)).toBe(3);
  expect(await parked(a)).toEqual([]);
  await a.evaluate(() => window.syncReceive(window.syncSnapshot())); // echo
  expect(await k(a)).toBe(3);
});

test('round 6 #5: when only the recovery backup cannot be stored, nothing is replaced', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.evaluate(id => { AppState.isOnline = false; const r = AppState.pantry.find(x => String(x.id) === String(id));
    r.quantity = 3; stampUpdated(r); return saveData(); }, KIMCHI_ID);
  await blockStorage(a, ['mealPrepSyncBackup']);
  const v1 = setKimchi(baseCloud(), { quantity: 0 }, '2026-12-16T09:00:00.000Z');
  await a.evaluate(cloud => { window.syncCloud = cloud; AppState.isOnline = true; window.syncReceive(window.syncSnapshot()); }, v1);
  expect(await k(a)).toBe(3);
  expect(await cachedK(a)).toBe(3);
  expect(await parked(a)).toEqual([]);
  expect(await a.evaluate(() => window.shownErrors.some(m => /storage is full/.test(m)))).toBe(true);
});
