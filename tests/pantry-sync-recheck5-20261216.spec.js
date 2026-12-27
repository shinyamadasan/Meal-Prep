// P0 2026-12-13 (D-106) independent re-check round 5 (2026-12-16) regressions: durable "Keep saved",
// stale snapshot replay, recreated cloud documents, listener-first cold starts, storage failure while
// parking, stale banners across tabs, and the offline (no SDK) fallback keeping the baseline.
// Owner Option A: skipped recipe/photo improvements are explicitly deferred in
// planning/P0-DEFERRED-RECIPE-PHOTO-ROUND24.md, with the original source preserved beside it.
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
  await trackDelayedSaves(page);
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
  await trackDelayedSaves(page);
  await page.addInitScript(([uid, readCloud, nowCloud, hold]) => {
    const copy = v => JSON.parse(JSON.stringify(v));
    window.syncCloud = nowCloud; window.wrote = 0;
    const snapOf = c => ({ exists: () => true, data: () => copy(c) });
    window.syncSnapshot = () => snapOf(window.syncCloud);
    window.firebase = { auth: {}, db: {}, doc: () => ({}), collection: () => ({}),
      onAuthStateChanged: (_a, cb) => { setTimeout(() => cb({ uid }), 0); },
      // Only the first read (the household sign-in read) is held; later reads (profile) answer at once.
      getDoc: () => hold && !window.readHeld ? (window.readHeld = true, new Promise(res => { window.releaseRead = () => res(Object.assign(snapOf(readCloud), window.readMeta ? { metadata: window.readMeta } : {})); }))
        : Promise.resolve(snapOf(window.syncCloud)),
      getDocs: async () => ({ forEach(cb) { (window.photoDocList || []).forEach(d => cb({ id: d.id, data: () => ({ data: d.data }) })); } }),
      onSnapshot: (_r, cb) => { window.syncReceive = cb; },
      runTransaction: async (_db, cb) => cb({ get: async () => window.syncSnapshot(),
        set: (_r, d) => { window.syncCloud = copy(d); window.wrote++; } }),
      setDoc: (_r, d) => window.photoWrite ? window.photoWrite(d) : Promise.reject(new Error('photo write refused')) };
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
// Condition waits (AP-MP-20261227-226). The fixed waitForTimeout calls left in this file are all inside
// test.skip bodies: they never run, so a replacement could not be verified.
// idle: the household has booted with an account, sign-in has merged, no held snapshot is left and no
// cloud save is in flight.
const idle = page => page.waitForFunction(() => householdBooted && !!AppState.currentUser &&
  !signInMergePending && !deferredSignInSnapshot && inFlightHouseholdSaves.size === 0);
// settle: idle, and the save the app schedules 800 ms after sign-in (photo migration / recipe patch)
// has run too. Negative assertions after it are therefore past the window of any such late write.
const settle = page => page.waitForFunction(() => window.delayedSaves === 0 && householdBooted &&
  !!AppState.currentUser && !signInMergePending && !deferredSignInSnapshot && inFlightHouseholdSaves.size === 0);
// Counts the app's pending setTimeout(saveToFirestore, ...) calls so settle can wait for them.
const trackDelayedSaves = page => page.addInitScript(() => {
  const real = window.setTimeout;
  window.delayedSaves = 0;
  window.setTimeout = function(fn, ms, ...args) {
    if (typeof fn !== 'function' || fn.name !== 'saveToFirestore') return real.call(window, fn, ms, ...args);
    window.delayedSaves++;
    return real.call(window, () => { window.delayedSaves--; fn(); }, ms);
  };
});
// Another tab's cached deletion reaches this tab's localStorage asynchronously.
const cachedDeletion = (page, id) => page.waitForFunction(id =>
  !!normalizeDeletions(JSON.parse(localStorage.getItem('mealPrepAppData')).deletions).pantry[String(id)], id);

test('Option A: pantry edits while the photo list is pending survive repeated saves and reopening', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.close();
  const c = await openSignedIn(context, baseCloud(), baseCloud(), true);
  await c.setViewportSize({ width: 390, height: 844 });
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => {
    window.firebase.getDocs = () => new Promise(resolve => { window.releasePhotos = () => resolve({ forEach() {} }); });
    window.releaseRead();
  });
  await c.waitForFunction(() => typeof window.releasePhotos === 'function');
  await c.evaluate(async id => {
    AppState.isOnline = false;
    AppState.pantry.find(r => String(r.id) === String(id)).quantity = 8;
    await saveData();
    await saveData();
  }, KIMCHI_ID);
  expect(await cachedK(c)).toBe(8);
  await c.close();
  const d = await openLocal(context, baseCloud(), false);
  expect(await k(d)).toBe(8);
});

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
    test.setTimeout(120000); // three full app loads in one test: ~3 s alone, over 30 s on a busy machine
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
  await idle(c);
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
  await idle(a);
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

// ── Re-check round 7 (2026-12-16) ───────────────────────────────────────────
const cloudOf = page => page.evaluate(() => JSON.parse(JSON.stringify(window.syncCloud)));
const goOffline = page => page.evaluate(() => { AppState.isOnline = false; });
const editRice = (page, q) => page.evaluate(q => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = q; stampUpdated(r); return saveData(); }, q);

test('round 7 #1: a confirmation that changes only the cached baseline is kept by other tabs', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const b = await openLocal(context, baseCloud());
  await signIn(b);
  await idle(a); await idle(b); // let both sign-in saves finish first (an in-flight save racing another tab is a separate case)
  await goOffline(a);
  await a.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 3; stampUpdated(r); return saveData(); }, KIMCHI_ID);
  await b.evaluate(() => saveToLocalStorage()); // B reads A's offline edit (baseline 1)
  await a.evaluate(() => { AppState.isOnline = true; return saveData(); }); // A commits 3: cache 3 / baseline 3
  expect(await cloudK(a)).toBe(3);
  await goOffline(b);
  await editRice(b, 7); // B: unrelated offline save; must keep baseline 3 for kimchi
  const chat = setKimchi(await cloudOf(a), { quantity: 1 }, new Date(Date.now() + 1000).toISOString());
  await a.close(); await b.close();
  const c = await openSignedIn(context, chat, chat, false);
  await settle(c);
  expect(await cloudK(c)).toBe(1);
  expect(await k(c)).toBe(1);
});

test('round 7 #2: a lot merged from field groups of two tabs keeps each group paired', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await goOffline(a);
  const v3 = setKimchi(baseCloud(), { quantity: 3 }, '2026-12-16T09:00:00.000Z');
  const b = await openSignedIn(context, v3, v3, false); // real boot: accepts 3, the cache still holds 1
  await settle(b);
  expect(await k(b)).toBe(3);
  await a.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.notes = 'Opened jar'; return saveData(); }, KIMCHI_ID);
  await goOffline(b);
  await editRice(b, 7);
  const cache = await b.evaluate(id => { const x = JSON.parse(localStorage.getItem('mealPrepAppData'));
    return [x.pantry.find(r => String(r.id) === String(id)).quantity, x.pantry.find(r => String(r.id) === String(id)).notes]; }, KIMCHI_ID);
  expect(cache).toEqual([3, 'Opened jar']);
  const back = setKimchi(v3, { quantity: 1 }, '2026-12-16T10:00:00.000Z');
  await a.close(); await b.close();
  const c = await openSignedIn(context, back, back, false);
  await settle(c);
  expect(await cloudK(c)).toBe(1);
  expect(await c.evaluate(id => window.syncCloud.pantry.find(x => String(x.id) === String(id)).notes, KIMCHI_ID)).toBe('Opened jar');
  expect(await parked(c)).toEqual([]);
});

const meal = { id: 'meal-1', name: 'Stew', cookedDate: '2026-12-15', storage: 'fridge', initialPortions: 4, portionsRemaining: 4 };
const fact = { id: 'eat-1', cookedMealId: 'meal-1', recipeId: null, mealName: 'Stew', portionsConsumed: 1, consumedAt: '2026-12-16T08:00:00.000Z' };
const mealCloud = () => Object.assign(baseCloud(), { cookedMeals: [clone(meal)] });

test('round 7 #3: a delayed older snapshot cannot restore an eaten serving after taking another tab\'s', async ({ context }) => {
  const a = await openLocal(context, mealCloud(), true);
  await signIn(a);
  const b = await openLocal(context, mealCloud());
  await signIn(b);
  const before = await cloudOf(b);
  await a.evaluate(f => { AppState.cookedMeals[0].portionsRemaining = 3; AppState.mealConsumptions = [f]; return saveData(); }, fact);
  const eaten = await cloudOf(a);
  await b.evaluate(() => saveToLocalStorage()); // B takes A's confirmed serving
  expect(await b.evaluate(() => AppState.cookedMeals[0].portionsRemaining)).toBe(3);
  const old = clone(before); old.version = (await b.evaluate(() => AppState.dataVersion)) + 1;
  const now = clone(eaten); now.version = old.version + 1;
  await b.evaluate(([old, now]) => { window.syncCloud = old; window.syncReceive(window.syncSnapshot());
    window.syncCloud = now; window.syncReceive(window.syncSnapshot()); }, [old, now]);
  expect(await b.evaluate(() => AppState.cookedMeals[0].portionsRemaining)).toBe(3);
  expect(await b.evaluate(() => window.shownErrors.filter(m => /conflict/i.test(m)))).toEqual([]);
  await b.close(); await a.close();
  const c = await openSignedIn(context, now, now, false);
  await settle(c);
  expect(await c.evaluate(() => [AppState.cloudReady, AppState.cookedMeals[0].portionsRemaining])).toEqual([true, 3]);
});

test('round 7 #4: another tab caching mid-read never makes the whole cloud reply look obsolete', async ({ context }) => {
  const a = await openLocal(context, mealCloud(), true);
  await signIn(a);
  const reply = mealCloud(); reply.version = 39020;
  reply.cookedMeals[0].portionsRemaining = 3; reply.mealConsumptions = [clone(fact)];
  reply.cookedMeals.push({ id: 'meal-2', name: 'Soup', cookedDate: '2026-12-16', storage: 'fridge', initialPortions: 2, portionsRemaining: 2 });
  reply.pantry.push({ id: 'new-lot', name: 'Eggs', category: 'Dairy', quantity: 12, unit: 'pc', storage: 'fridge', updatedAt: '2026-12-16T09:00:00.000Z' });
  const c = await openSignedIn(context, reply, reply, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.firebase.runTransaction = async () => { throw new Error('network dropped'); }; });
  await a.evaluate(f => { AppState.cookedMeals[0].portionsRemaining = 3; AppState.mealConsumptions = [f]; return saveData(); }, fact);
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  const res = await c.evaluate(() => ({ ready: AppState.cloudReady, version: AppState.dataVersion, meals: AppState.cookedMeals.length,
    lot: AppState.pantry.some(r => r.id === 'new-lot') }));
  expect(res).toEqual({ ready: true, version: 39020, meals: 2, lot: true });
});

async function parkedDeletedLot(context, deletedAt) {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const deleted = await cloudOf(a); deleted.version++;
  deleted.pantry = deleted.pantry.filter(r => String(r.id) !== String(KIMCHI_ID));
  deleted.deletions = { pantry: { [String(KIMCHI_ID)]: deletedAt } };
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, deleted);
  await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
      phone: Object.assign({}, kimchi, { quantity: 3 }), cloud: null }]);
  return a;
}
const tomb = page => page.evaluate(id => [normalizeDeletions(AppState.deletions).pantry[String(id)] || null,
  (normalizeDeletions(JSON.parse(localStorage.getItem('mealPrepAppData')).deletions).pantry[String(id)]) || null,
  (normalizeDeletions(window.syncCloud.deletions).pantry[String(id)]) || null], KIMCHI_ID);

test('round 7 #5: a refused "Use this device" puts the deletion back too', async ({ context }) => {
  const at = new Date(Date.now() - 60000).toISOString();
  const a = await parkedDeletedLot(context, at);
  await blockStorage(a, ['mealPrepAppData']);
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  expect(await parked(a)).toEqual([[String(KIMCHI_ID), 3]]);
  expect(await k(a)).toBe(undefined);
  await a.evaluate(() => window.restoreStorage());
  await a.locator('#sync-conflict-banner button', { hasText: 'Keep saved' }).click();
  await a.evaluate(() => saveData());
  expect(await tomb(a)).toEqual([at, at, at]);
});

test('round 7 #6: a deletion after a restore stamped ahead of this clock still deletes', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const ahead = new Date(Date.now() + 300000).toISOString();
  const future = setKimchi(await cloudOf(a), { quantity: 0 }, ahead);
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, future);
  const live = await a.evaluate(id => AppState.pantry.find(x => String(x.id) === String(id)), KIMCHI_ID);
  await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
      phone: Object.assign({}, kimchi, { quantity: 3 }), cloud: live }]);
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await idle(a);
  expect(await cloudK(a)).toBe(3);
  await a.evaluate(async id => { AppState.pantry = AppState.pantry.filter(x => String(x.id) !== String(id)); await saveData(); }, KIMCHI_ID);
  expect(await k(a)).toBe(undefined);
  expect(await a.evaluate(id => window.syncCloud.pantry.some(x => String(x.id) === String(id)), KIMCHI_ID)).toBe(false);
  expect(await a.evaluate(id => JSON.parse(localStorage.getItem('mealPrepAppData')).pantry.some(x => String(x.id) === String(id)), KIMCHI_ID)).toBe(false);
});

test('round 7 should-fix: a recreated document read while another tab saved an old-baseline edit parks it', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await goOffline(a);
  const recreated = baseCloud(); recreated.version = 1; recreated.pantry[0].quantity = 9; recreated.pantry[0].updatedAt = '2026-12-16T09:00:00.000Z';
  const c = await openSignedIn(context, recreated, recreated, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await a.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 3; stampUpdated(r); return saveData(); }, KIMCHI_ID);
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  await c.evaluate(() => saveData());
  expect(await cloudK(c)).toBe(9);
  expect(await parked(c)).toEqual([[String(KIMCHI_ID), 3]]);
});

// ── Re-check round 8 (2026-12-17) ───────────────────────────────────────────
test('round 8 #1: after a restore stamped ahead of this clock, a deletion after reopening the app still deletes', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const ahead = new Date(Date.now() + 300000).toISOString();
  const future = setKimchi(await cloudOf(a), { quantity: 0 }, ahead);
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, future);
  const live = await a.evaluate(id => AppState.pantry.find(x => String(x.id) === String(id)), KIMCHI_ID);
  await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
      phone: Object.assign({}, kimchi, { quantity: 3 }), cloud: live }]);
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await idle(a);
  expect(await cloudK(a)).toBe(3);
  const restored = await cloudOf(a);
  await a.close();
  const c = await openSignedIn(context, restored, restored, false);
  await settle(c);
  expect(await k(c)).toBe(3);
  await c.evaluate(async id => { AppState.pantry = AppState.pantry.filter(x => String(x.id) !== String(id)); await saveData(); }, KIMCHI_ID);
  expect(await k(c)).toBe(undefined);
  expect(await c.evaluate(id => window.syncCloud.pantry.some(x => String(x.id) === String(id)), KIMCHI_ID)).toBe(false);
  expect(await c.evaluate(id => JSON.parse(localStorage.getItem('mealPrepAppData')).pantry.some(x => String(x.id) === String(id)), KIMCHI_ID)).toBe(false);
});

test('round 8 #2: a delayed cooked-meal read never turns confirmed fields into edits over a newer cloud change', async ({ context }) => {
  const a = await openLocal(context, mealCloud(), true);
  await signIn(a);
  await settle(a);
  const stale = await cloudOf(a);
  await a.evaluate(f => { AppState.cookedMeals[0].portionsRemaining = 3; AppState.cookedMeals[0].storage = 'freezer';
    AppState.mealConsumptions = [f]; return saveData(); }, fact);
  const confirmed = await cloudOf(a);
  const newer = clone(confirmed); newer.version++; newer.cookedMeals[0].storage = 'fridge';
  newer.cookedMeals[0].updatedAt = new Date(Date.now() + 1000).toISOString();
  const c = await openSignedIn(context, stale, newer, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  await c.evaluate(() => saveData());
  expect(await c.evaluate(() => window.syncCloud.cookedMeals[0].storage)).toBe('fridge');
  expect(await c.evaluate(() => window.syncCloud.cookedMeals[0].portionsRemaining)).toBe(3);
  expect(await c.evaluate(() => window.syncCloud.mealConsumptions.length)).toBe(1);
});

// ── Re-check round 9 (2026-12-17) ───────────────────────────────────────────
test('round 9 #1: a delayed reply older than a snapshot already applied never rolls the pantry back', async ({ context }) => {
  const a = await openLocal(context, mealCloud(), true);
  await signIn(a);
  await settle(a);
  const stale = await cloudOf(a);
  await a.close();
  const newer = clone(stale); newer.version++;
  newer.pantry.find(r => String(r.id) === String(KIMCHI_ID)).quantity = 9;
  newer.cookedMeals[0].portionsRemaining = 3; newer.mealConsumptions = [clone(fact)];
  const c = await openSignedIn(context, stale, newer, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  expect(await k(c)).toBe(9);
  expect(await cloudK(c)).toBe(9);
  expect(await c.evaluate(() => AppState.cookedMeals[0].portionsRemaining)).toBe(3);
});

test('round 9 #2: a restore stamped ahead of this clock is refused when its stamp cannot be stored', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const future = setKimchi(await cloudOf(a), { quantity: 0 }, new Date(Date.now() + 300000).toISOString());
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, future);
  const live = await a.evaluate(id => AppState.pantry.find(x => String(x.id) === String(id)), KIMCHI_ID);
  await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
      phone: Object.assign({}, kimchi, { quantity: 3 }), cloud: live }]);
  await blockStorage(a, ['mealPrepExplicitStamps']);
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await idle(a);
  expect(await parked(a)).toEqual([[String(KIMCHI_ID), 3]]);
  expect(await k(a)).toBe(0);
  expect(await cloudK(a)).toBe(0);
  expect(await a.evaluate(() => window.shownErrors.some(m => /storage is full/.test(m)))).toBe(true);
});

test('round 9 #3: restore stamps belong to one account', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  const res = await a.evaluate(() => {
    const ahead = new Date(Date.now() + 300000).toISOString();
    AppState.currentUser = { uid: 'account-a' }; afterKnownStamps('pantry', 'shared-lot', [ahead]);
    AppState.currentUser = { uid: 'account-b' }; writeTombstone('pantry', 'shared-lot');
    return { ahead, b: AppState.deletions.pantry['shared-lot'] };
  });
  expect(res.b < res.ahead).toBe(true);
});

for (const [width, name] of [[360, 'Champignoncremesuppe mit Pilzen und Kräutern'], [320, 'Kimchi (napa cabbage, homemade)']]) {
  test(`round 9 #4: the conflict banner fits ${width} px at 200% text`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 740 }, serviceWorkers: 'block' });
    const page = await openLocal(context, baseCloud(), true);
    await signIn(page);
    const overflow = await page.evaluate(([n, id]) => {
      document.documentElement.style.fontSize = '200%';
      updatePantryConflictStore(() => [{ id: String(id), uid: 'incident-uid', name: n, kind: 'choose', rev: 'r', at: 'x',
        phone: { quantity: 3, unit: 'jar', storage: 'fridge' }, cloud: null }]);
      renderSyncConflictBanner();
      showTab('pantry');
      const banner = document.getElementById('sync-conflict-banner');
      const buttons = [...banner.querySelectorAll('button')].map(b => b.getBoundingClientRect());
      return { page: document.documentElement.scrollWidth > window.innerWidth,
        button: buttons.some(r => r.right > window.innerWidth + 0.5 || r.left < -0.5) };
    }, [name, KIMCHI_ID]);
    expect(overflow).toEqual({ page: false, button: false });
    await context.close();
  });
}

test('round 9 #5: copies that differ only in notes show both notes', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.evaluate(id => { AppState.pantry.find(x => String(x.id) === String(id)).notes = 'Saved note'; }, KIMCHI_ID);
  const text = await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner();
    return document.getElementById('sync-conflict-banner').textContent; },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: 'x',
      phone: Object.assign({}, kimchi, { notes: 'Device note' }), cloud: null }]);
  expect(text).toContain('notes: Device note');
  expect(text).toContain('notes: Saved note');
});

// ── Re-check round 10 (2026-12-17) ──────────────────────────────────────────
const hasKimchi = page => page.evaluate(id => window.syncCloud.pantry.some(x => String(x.id) === String(id)), KIMCHI_ID);
async function restoreAhead(a, quantity) { // a "Use this device" restore stamped 5 min ahead of this clock
  const future = setKimchi(await cloudOf(a), { quantity: 0 }, new Date(Date.now() + 300000).toISOString());
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, future);
  const live = await a.evaluate(id => AppState.pantry.find(x => String(x.id) === String(id)), KIMCHI_ID);
  await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
      phone: Object.assign({}, kimchi, { quantity }), cloud: live }]);
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await idle(a);
}

for (const offset of [-10000, 30000]) {
  test(`round 10 #1: a deletion the banner never showed keeps the device copy parked (deletion ${offset > 0 ? 'ahead of' : 'behind'} this clock)`, async ({ context }) => {
    const a = await openLocal(context, baseCloud(), true);
    await signIn(a);
    const chat = setKimchi(await cloudOf(a), { quantity: 0 }, '2026-12-13T09:00:00.000Z');
    await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, chat);
    const live = await a.evaluate(id => AppState.pantry.find(x => String(x.id) === String(id)), KIMCHI_ID);
    await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
      [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
        phone: Object.assign({}, kimchi, { quantity: 3 }), cloud: live }]);
    // Another device deletes the lot; this phone has not received that snapshot.
    await a.evaluate(([id, at]) => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
      n.pantry = n.pantry.filter(x => String(x.id) !== String(id));
      n.deletions = { pantry: { [String(id)]: at } }; window.syncCloud = n; },
      [KIMCHI_ID, new Date(Date.now() + offset).toISOString()]);
    await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
    await idle(a);
    expect(await hasKimchi(a)).toBe(false); // not resurrected unseen
    expect(await parked(a)).toEqual([[String(KIMCHI_ID), 3]]); // not lost either
    expect(await k(a)).toBe(undefined);
    expect(await a.evaluate(() => document.getElementById('sync-conflict-banner').textContent)).toContain('removed');
    expect(await a.evaluate(() => AppState.pantry.some(x => x.id === 'rice-lot'))).toBe(true);
    // Choosing again, now that the deletion is shown, restores it.
    await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
    await idle(a);
    expect(await cloudK(a)).toBe(3);
    expect(await parked(a)).toEqual([]);
  });
}

test('round 10 #1b: an offline edit of a lot deleted elsewhere is parked, not settled by clock', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await goOffline(a);
  await a.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 4; stampUpdated(r); return saveData(); }, KIMCHI_ID);
  await a.evaluate(id => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    n.pantry = n.pantry.filter(x => String(x.id) !== String(id));
    n.deletions = { pantry: { [String(id)]: new Date(Date.now() - 60000).toISOString() } }; window.syncCloud = n; }, KIMCHI_ID);
  await a.evaluate(async () => { AppState.isOnline = true; window.syncReceive(window.syncSnapshot()); await saveData(); });
  expect(await hasKimchi(a)).toBe(false);
  expect(await parked(a)).toEqual([[String(KIMCHI_ID), 4]]);
});

test('round 10 #2: after a restore stamped ahead, a deletion after an offline restart without the SDK still deletes', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await restoreAhead(a, 3);
  expect(await cloudK(a)).toBe(3);
  const restored = await cloudOf(a);
  await a.close();
  const c = await openLocal(context, restored, false); // SDK unavailable, signed out
  expect(await k(c)).toBe(3);
  await c.evaluate(() => saveData());
  await c.evaluate(async id => { AppState.pantry = AppState.pantry.filter(x => String(x.id) !== String(id)); await saveData(); }, KIMCHI_ID);
  expect(await k(c)).toBe(undefined);
  await signIn(c);
  await c.evaluate(() => saveData());
  expect(await k(c)).toBe(undefined);
  expect(await hasKimchi(c)).toBe(false);
});

test('round 10 #3: a refused second restore keeps the earlier restore stamp', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await restoreAhead(a, 3);
  expect(await cloudK(a)).toBe(3);
  const live = await a.evaluate(id => AppState.pantry.find(x => String(x.id) === String(id)), KIMCHI_ID);
  await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r2', at: '2026-12-16T10:00:00.000Z',
      phone: Object.assign({}, kimchi, { quantity: 5 }), cloud: live }]);
  await blockStorage(a, ['mealPrepAppData']);
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await a.evaluate(() => window.restoreStorage());
  expect(await k(a)).toBe(3);
  expect(await a.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mealPrepExplicitStamps') || '{}')).length)).toBe(1);
  await a.evaluate(() => updatePantryConflictStore(() => []));
  await a.evaluate(async id => { AppState.pantry = AppState.pantry.filter(x => String(x.id) !== String(id)); await saveData(); }, KIMCHI_ID);
  expect(await k(a)).toBe(undefined);
  expect(await hasKimchi(a)).toBe(false);
});

test('round 10 #4: the first deletion after an offline start without the SDK is recorded', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.close();
  const c = await openLocal(context, baseCloud(), false);
  expect(await k(c)).toBe(1);
  await c.evaluate(async id => { AppState.pantry = AppState.pantry.filter(x => String(x.id) !== String(id)); await saveData(); }, KIMCHI_ID);
  expect(await k(c)).toBe(undefined);
  expect(await c.evaluate(id => !!readTombstone('pantry', id), KIMCHI_ID)).toBe(true);
});

test('round 10 #5: a delayed same-version reply never rolls back a newer pantry snapshot', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await settle(a);
  const stale = await cloudOf(a);
  await a.close();
  const newer = clone(stale);
  newer.pantry.find(r => String(r.id) === String(KIMCHI_ID)).quantity = 9;
  const c = await openSignedIn(context, stale, newer, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
  expect(await k(c)).toBe(9);
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  expect(await k(c)).toBe(9);
  expect(await cloudK(c)).toBe(9);
});

// ── Re-check round 11 (2026-12-17) ──────────────────────────────────────────
const deleteKimchi = (cloud, at) => { const n = clone(cloud); n.version++;
  n.pantry = n.pantry.filter(x => String(x.id) !== String(KIMCHI_ID));
  n.deletions = { pantry: { [String(KIMCHI_ID)]: at } }; return n; };
const backupHasK = (page, quantity) => page.evaluate(([id, q]) => (JSON.parse(localStorage.getItem('mealPrepSyncBackup') || '[]'))
  .some(b => b.device && b.device.pantry.some(x => String(x.id) === String(id) && x.quantity === q)), [KIMCHI_ID, quantity]);

for (const offset of [-60000, 60000]) {
  test(`round 11 #1: a deletion another tab cached is shown before "Use this device" applies (deletion ${offset > 0 ? 'ahead' : 'behind'})`, async ({ context }) => {
    const a = await openLocal(context, baseCloud(), true);
    await signIn(a);
    const chat = setKimchi(await cloudOf(a), { quantity: 0 }, '2026-12-13T09:00:00.000Z');
    await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, chat);
    const b = await openLocal(context, chat, false);
    await signIn(b);
    const live = await a.evaluate(id => AppState.pantry.find(x => String(x.id) === String(id)), KIMCHI_ID);
    await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
      [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
        phone: Object.assign({}, kimchi, { quantity: 3 }), cloud: live }]);
    const gone = deleteKimchi(chat, new Date(Date.now() + offset).toISOString());
    await b.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, gone);
    await settle(b);
    await cachedDeletion(a, KIMCHI_ID);
    await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
    await idle(a);
    expect(await parked(a)).toEqual([[String(KIMCHI_ID), 3]]);
    expect(await a.evaluate(() => window.shownErrors.some(m => /changed again/.test(m)))).toBe(true);
    expect(await a.evaluate(() => document.getElementById('sync-conflict-banner').textContent)).toContain('removed');
    expect(await a.evaluate(id => (window.syncCloud.pantry.find(x => String(x.id) === String(id)) || {}).quantity, KIMCHI_ID)).not.toBe(3);
  });
}

for (const offset of [-60000, 60000]) {
  test(`round 11 #2: an edit made while a save commits is parked against a deletion it never saw (deletion ${offset > 0 ? 'ahead' : 'behind'})`, async ({ context }) => {
    const a = await openLocal(context, baseCloud(), true);
    await signIn(a);
    await a.evaluate(cloud => { window.syncCloud = cloud; }, deleteKimchi(await cloudOf(a), new Date(Date.now() + offset).toISOString()));
    await a.evaluate(async id => {
      const transact = window.firebase.runTransaction;
      window.firebase.runTransaction = async (db, cb) => { const out = await transact(db, cb);
        const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 4; stampUpdated(r); saveToLocalStorage(); return out; };
      await saveData();
      window.firebase.runTransaction = transact;
      await saveData();
    }, KIMCHI_ID);
    expect(await hasKimchi(a)).toBe(false);
    expect(await parked(a)).toEqual([[String(KIMCHI_ID), 4]]);
    expect(await k(a)).toBe(undefined);
  });
}

test('round 11 #3: a newer cold-open reply after an older snapshot is applied', async ({ context }) => {
  const older = baseCloud();
  const newer = setKimchi(older, { quantity: 9 }, '2026-12-16T09:00:00.000Z');
  const c = await openSignedIn(context, newer, older, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  expect(await k(c)).toBe(9);
  expect(await c.evaluate(() => AppState.dataVersion)).toBe(39011);
});

for (const [label, at] of [['older', '2026-12-12T00:00:00.000Z'], ['newer', null]]) {
  test(`round 11 #4: an upgraded cache without a baseline keeps an offline edit of a lot deleted elsewhere (${label} deletion)`, async ({ context }) => {
    const a = await openLocal(context, baseCloud(), true);
    await signIn(a);
    await goOffline(a);
    await a.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 4; stampUpdated(r); return saveData(); }, KIMCHI_ID);
    await a.evaluate(() => { const c = JSON.parse(localStorage.getItem('mealPrepAppData')); delete c.cloudBaseline;
      localStorage.setItem('mealPrepAppData', JSON.stringify(c)); });
    const gone = deleteKimchi(await cloudOf(a), at || new Date(Date.now() + 60000).toISOString());
    await a.close();
    const c = await openSignedIn(context, gone, gone, false);
    await settle(c);
    await c.evaluate(() => saveData());
    expect(await hasKimchi(c)).toBe(false); // never restored automatically
    if (label === 'older') expect(await parked(c)).toEqual([[String(KIMCHI_ID), 4]]);
    else { expect(await k(c)).toBe(undefined); expect(await backupHasK(c, 4)).toBe(true); }
  });
}

test('round 11 #5: the first deletion after a signed-out start with the SDK present is recorded', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.close();
  const c = await context.newPage();
  await c.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await c.addInitScript(() => {
    window.firebase = { auth: {}, db: {}, doc: () => ({}), collection: () => ({}),
      onAuthStateChanged: (_a, cb) => { setTimeout(() => cb(null), 0); }, getDoc: async () => { throw new Error('signed out'); },
      getDocs: async () => ({ forEach() {} }), onSnapshot: () => {}, runTransaction: async () => { throw new Error('signed out'); } };
  });
  await c.goto('/index.html');
  await c.waitForFunction(() => typeof saveData === 'function' && householdBooted);
  expect(await k(c)).toBe(1);
  await c.evaluate(async id => { AppState.pantry = AppState.pantry.filter(x => String(x.id) !== String(id)); await saveData(); }, KIMCHI_ID);
  expect(await k(c)).toBe(undefined);
  expect(await c.evaluate(id => !!readTombstone('pantry', id), KIMCHI_ID)).toBe(true);
});

// ── Re-check round 12 (2026-12-17) ──────────────────────────────────────────
const parkKimchi3 = async (a) => {
  const live = await a.evaluate(id => AppState.pantry.find(x => String(x.id) === String(id)), KIMCHI_ID);
  await a.evaluate(([e]) => { updatePantryConflictStore(() => [e]); renderSyncConflictBanner(); },
    [{ id: String(KIMCHI_ID), uid: UID, name: 'Kimchi', kind: 'choose', rev: 'r1', at: '2026-12-16T09:00:00.000Z',
      phone: Object.assign({}, kimchi, { quantity: 3 }), cloud: live }]);
};

test('round 12 #1: resolving one conflict never re-stamps a deletion another tab cached for an unrelated lot', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const chat = setKimchi(await cloudOf(a), { quantity: 0 }, '2026-12-13T09:00:00.000Z');
  await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, chat);
  const b = await openLocal(context, chat, false);
  await signIn(b);
  await parkKimchi3(a);
  const riceGone = clone(chat); riceGone.version++; riceGone.pantry = riceGone.pantry.filter(x => x.id !== 'rice-lot');
  riceGone.deletions = { pantry: { 'rice-lot': new Date(Date.now() - 60000).toISOString() } };
  await b.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, riceGone);
  await settle(b);
  await cachedDeletion(a, 'rice-lot');
  const riceBack = clone(riceGone); riceBack.version++;
  riceBack.pantry.push(Object.assign({}, rice, { quantity: 8, updatedAt: new Date(Date.now() - 30000).toISOString() }));
  await a.evaluate(cloud => { window.syncCloud = cloud; }, riceBack); // tab A has not received this snapshot
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await idle(a);
  expect(await cloudK(a)).toBe(3);
  expect(await a.evaluate(() => (window.syncCloud.pantry.find(x => x.id === 'rice-lot') || {}).quantity)).toBe(8);
});

test('round 12 #2: a newer cold-open reply with cooked-meal changes is applied after an older snapshot', async ({ context }) => {
  const a = await openLocal(context, mealCloud(), true);
  await signIn(a);
  await settle(a);
  const older = await cloudOf(a);
  await a.close();
  const newer = clone(older); newer.version++;
  newer.pantry.find(r => String(r.id) === String(KIMCHI_ID)).quantity = 9;
  newer.cookedMeals[0].portionsRemaining = 3; newer.mealConsumptions = [clone(fact)];
  const c = await openSignedIn(context, newer, older, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  expect(await k(c)).toBe(9);
  expect(await c.evaluate(() => AppState.cookedMeals[0].portionsRemaining)).toBe(3);
  expect(await c.evaluate(() => AppState.mealConsumptions.length)).toBe(1);
  expect(await c.evaluate(() => AppState.dataVersion)).toBe(newer.version);
});

test('round 12 #3: a lot dropped from an upgraded cache stays gone after an offline restart', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.evaluate(() => { const c = JSON.parse(localStorage.getItem('mealPrepAppData')); delete c.cloudBaseline;
    localStorage.setItem('mealPrepAppData', JSON.stringify(c)); });
  const gone = deleteKimchi(await cloudOf(a), new Date(Date.now() + 60000).toISOString());
  await a.close();
  const c = await openSignedIn(context, gone, gone, false);
  await settle(c);
  expect(await k(c)).toBe(undefined);
  await c.close();
  const d = await openLocal(context, gone, false); // offline: SDK unavailable
  expect(await k(d)).toBe(undefined);
});

test('round 12 #4: an unreadable cache aborts "Use this device" with a message', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await parkKimchi3(a);
  const errors = []; a.on('pageerror', e => errors.push(e.message));
  await a.evaluate(() => localStorage.setItem('mealPrepAppData', '{not json'));
  await a.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
  await idle(a);
  expect(errors).toEqual([]);
  expect(await a.evaluate(() => window.shownErrors.some(m => /Could not read/.test(m)))).toBe(true);
  expect(await parked(a)).toEqual([[String(KIMCHI_ID), 3]]);
});

// ── Re-check round 13 (2026-12-17) ──────────────────────────────────────────
test('round 13 #1: an offline edit another tab cached is kept when a newer deletion arrives', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const b = await openLocal(context, await cloudOf(a), false);
  await signIn(b);
  await goOffline(a);
  await a.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 7; stampUpdated(r); return saveData(); }, KIMCHI_ID);
  expect(await cachedK(a)).toBe(7);
  await a.close();
  const gone = deleteKimchi(await cloudOf(b), new Date(Date.now() + 60000).toISOString());
  await b.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, gone);
  await settle(b);
  expect(await hasKimchi(b)).toBe(false);
  expect(await parked(b)).toEqual([[String(KIMCHI_ID), 7]]);
});

test('round 13 #2: signing in never re-stamps deletions the cloud load applied', async ({ context }) => {
  const a = await openLocal(context, mealCloud(), true);
  await signIn(a);
  await settle(a);
  await goOffline(a);
  await a.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 9; stampUpdated(r); return saveData(); });
  const T = new Date(Date.now() - 60000).toISOString();
  const gone = deleteKimchi(await cloudOf(a), T);
  gone.cookedMeals = []; gone.deletions.cookedMeals = { 'meal-1': T };
  await a.close();
  const c = await openLocal(context, gone, false); // reopened signed out
  await signIn(c);
  await settle(c);
  await c.evaluate(() => saveData());
  const dels = await c.evaluate(() => [normalizeDeletions(AppState.deletions), normalizeDeletions(window.syncCloud.deletions)]);
  for (const d of dels) { expect(d.pantry[String(KIMCHI_ID)]).toBe(T); expect(d.cookedMeals['meal-1']).toBe(T); }
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(9);
});

test('round 13 #3: the first deletion of a lot another tab added is recorded', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const b = await openLocal(context, await cloudOf(a), false);
  await signIn(b);
  await goOffline(a); await goOffline(b);
  await a.evaluate(() => { AppState.pantry.push({ id: 'new-lot', name: 'Oats', quantity: 1, unit: 'kg', updatedAt: new Date().toISOString() }); return saveData(); });
  await b.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); return saveData(); });
  expect(await b.evaluate(() => AppState.pantry.some(x => x.id === 'new-lot'))).toBe(true);
  await b.evaluate(() => { AppState.pantry = AppState.pantry.filter(x => x.id !== 'new-lot'); return saveData(); });
  expect(await b.evaluate(() => !!readTombstone('pantry', 'new-lot'))).toBe(true);
  expect(await b.evaluate(() => AppState.pantry.some(x => x.id === 'new-lot'))).toBe(false);
});

// ── Re-check round 14 (2026-12-17) ──────────────────────────────────────────
const recipe = (id, name) => ({ id, name, servings: 2, ingredients: [], instructions: '', updatedAt: '2026-12-10T12:00:00.000Z' });
async function listenerFirstSignIn(context, cloud) {
  const c = await openSignedIn(context, cloud, cloud, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => window.syncReceive(window.syncSnapshot())); // snapshot before the read returns
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  await c.evaluate(() => saveData());
  return c;
}

test('round 14 #1: a listener-first sign-in keeps an offline recipe added alongside a pantry conflict', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await goOffline(a);
  await a.evaluate(([id, r]) => { const k = AppState.pantry.find(x => String(x.id) === String(id)); k.quantity = 3; stampUpdated(k);
    AppState.recipes.push(r); return saveData(); }, [KIMCHI_ID, recipe('r-offline', 'Offline soup')]);
  const chat = setKimchi(await cloudOf(a), { quantity: 0 }, new Date(Date.now() + 1000).toISOString());
  await a.close();
  const c = await listenerFirstSignIn(context, chat);
  expect(await c.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-offline'))).toBe(true);
  expect(await c.evaluate(() => AppState.recipes.some(r => r.id === 'r-offline'))).toBe(true);
  expect(await cloudK(c)).toBe(0);
  expect(await parked(c)).toEqual([[String(KIMCHI_ID), 3]]);
});

test('round 14 #2: a listener-first sign-in keeps an offline recipe deletion alongside a pantry conflict', async ({ context }) => {
  const start = baseCloud(); start.recipes = [recipe('r-old', 'Old stew')];
  const a = await openLocal(context, start, true);
  await signIn(a);
  await goOffline(a);
  await a.evaluate(id => { const k = AppState.pantry.find(x => String(x.id) === String(id)); k.quantity = 3; stampUpdated(k);
    AppState.recipes = AppState.recipes.filter(r => r.id !== 'r-old'); return saveData(); }, KIMCHI_ID);
  const chat = setKimchi(await cloudOf(a), { quantity: 0 }, new Date(Date.now() + 1000).toISOString());
  await a.close();
  const c = await listenerFirstSignIn(context, chat);
  expect(await c.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-old'))).toBe(false);
  expect(await c.evaluate(() => !!normalizeDeletions(window.syncCloud.deletions).recipes['r-old'])).toBe(true);
  expect(await c.evaluate(() => AppState.recipes.some(r => r.id === 'r-old'))).toBe(false);
  expect(await parked(c)).toEqual([[String(KIMCHI_ID), 3]]);
});

test('round 14 should-fix: a refused cache park during a realtime update shows the device as unsynced', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const b = await openLocal(context, await cloudOf(a), false);
  await signIn(b);
  await goOffline(a);
  await a.evaluate(id => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 7; stampUpdated(r); return saveData(); }, KIMCHI_ID);
  await a.close();
  await blockStorage(b, ['mealPrepSyncBackup']);
  const gone = deleteKimchi(await cloudOf(b), new Date(Date.now() + 60000).toISOString());
  await b.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot()); }, gone);
  expect(await b.evaluate(() => [AppState.syncStatus, AppState.lastLocalSaveSucceeded])).toEqual(['local', false]);
  expect(await cachedK(b)).toBe(7); // the cached edit is still there
  await b.evaluate(() => window.restoreStorage());
  await b.evaluate(() => saveData());
  expect(await parked(b)).toEqual([[String(KIMCHI_ID), 7]]);
});

// ── Re-check round 15 (2026-12-17) ──────────────────────────────────────────
async function offlineKimchi3WithRecipe(context) {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await goOffline(a);
  await a.evaluate(([id, r]) => { const k = AppState.pantry.find(x => String(x.id) === String(id)); k.quantity = 3; stampUpdated(k);
    AppState.recipes.push(r); return saveData(); }, [KIMCHI_ID, recipe('r-offline', 'Offline soup')]);
  const chat = setKimchi(await cloudOf(a), { quantity: 0 }, new Date(Date.now() + 1000).toISOString());
  await a.close();
  return chat;
}

for (const interrupted of [false, true]) {
  test(`round 15 #1: a parked device copy never overwrites a later chat restock after reopening (${interrupted ? 'sign-in interrupted' : 'sign-in completed'})`, async ({ context }) => {
    const chat = await offlineKimchi3WithRecipe(context);
    let cloud;
    if (interrupted) {
      const c = await openSignedIn(context, chat, chat, true);
      await c.waitForFunction(() => typeof window.syncReceive === 'function');
      await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
      await idle(c);
      cloud = await cloudOf(c);
      await c.close(); // closed before the sign-in read returned
    } else {
      const c = await openSignedIn(context, chat, chat, true);
      await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
      await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
      await c.evaluate(() => window.releaseRead());
      await settle(c);
      cloud = await cloudOf(c);
      await c.close(); // no further save before closing
    }
    const restock = setKimchi(cloud, { quantity: 1 }, new Date(Date.now() + 5000).toISOString());
    const d = await openSignedIn(context, restock, restock, false);
    await settle(d);
    await d.evaluate(() => saveData());
    expect(await cloudK(d)).toBe(1);
    expect(await d.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-offline'))).toBe(true);
  });
}

for (const button of ['Keep saved', 'Use this device']) {
  test(`round 15 #2: "${button}" during a slow sign-in keeps an unrelated offline recipe`, async ({ context }) => {
    const chat = await offlineKimchi3WithRecipe(context);
    const c = await openSignedIn(context, chat, chat, true);
    await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
    await c.evaluate(() => window.syncReceive(window.syncSnapshot()));
    await c.locator('#sync-conflict-banner button', { hasText: button }).click();
    await idle(c);
    expect(await c.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.some(r => r.id === 'r-offline'))).toBe(true);
    await c.evaluate(() => window.releaseRead());
    await settle(c);
    await c.evaluate(() => saveData());
    expect(await c.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-offline'))).toBe(true);
    expect(await cloudK(c)).toBe(button === 'Keep saved' ? 0 : 3);
  });
}

// ── Re-check round 16 (2026-12-17) ──────────────────────────────────────────
for (const keepSaved of [false, true]) {
  test(`round 16 #1: an offline recipe survives a listener-first sign-in whose read never returns, then a later chat change${keepSaved ? ' (after "Keep saved")' : ''}`, async ({ context }) => {
    const chat = await offlineKimchi3WithRecipe(context);
    const c = await openSignedIn(context, chat, chat, true);
    await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
    await c.evaluate(() => window.syncReceive(window.syncSnapshot())); // the read is never released
    await settle(c);
    if (keepSaved) {
      await c.locator('#sync-conflict-banner button', { hasText: 'Keep saved' }).click();
      await idle(c);
    }
    await c.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
      n.pantry.find(x => x.id === 'rice-lot').quantity = 6; n.pantry.find(x => x.id === 'rice-lot').updatedAt = new Date().toISOString();
      window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
    await settle(c);
    await c.evaluate(() => saveData());
    expect(await c.evaluate(() => AppState.recipes.some(r => r.id === 'r-offline'))).toBe(true);
    expect(await c.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-offline'))).toBe(true);
    expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(6);
    expect(await cloudK(c)).toBe(0);
  });
}

// ── Re-check round 17 (2026-12-17) ──────────────────────────────────────────
test.skip('round 17 #1: a newer snapshot after a failed upload never replaces an unsynced offline recipe', async ({ context }) => {
  const chat = await offlineKimchi3WithRecipe(context);
  const c = await openSignedIn(context, chat, chat, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => { window.realTx = window.firebase.runTransaction;
    window.firebase.runTransaction = async () => { throw new Error('network'); }; });
  await c.evaluate(() => window.syncReceive(window.syncSnapshot())); // the read is never released
  await settle(c);
  expect(await c.evaluate(() => AppState.syncStatus)).toBe('local');
  await c.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.pantry.find(x => x.id === 'rice-lot'); r.quantity = 6; r.updatedAt = new Date().toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(c);
  expect(await c.evaluate(() => AppState.recipes.some(r => r.id === 'r-offline'))).toBe(true);
  expect(await c.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.some(r => r.id === 'r-offline'))).toBe(true);
  await c.evaluate(() => { window.firebase.runTransaction = window.realTx; return saveData(); });
  expect(await c.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-offline'))).toBe(true);
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(6);
  expect(await cloudK(c)).toBe(0);
});

test('round 17 #2: saving while the sign-in loader awaits photos never drops or deletes an offline recipe', async ({ context }) => {
  const chat = await offlineKimchi3WithRecipe(context);
  const c = await openSignedIn(context, chat, chat, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.firebase.getDocs = () => new Promise(res => { window.releasePhotos = () => res({ forEach() {} }); }); });
  await c.evaluate(() => window.releaseRead());
  await c.waitForFunction(() => typeof window.releasePhotos === 'function');
  await c.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); if (r) { r.quantity = 5; stampUpdated(r); }
    autosaveChangedHousehold(); return saveData(); });
  expect(await c.evaluate(() => !!readTombstone('recipes', 'r-offline'))).toBe(false);
  await c.evaluate(() => window.releasePhotos());
  await settle(c);
  await c.evaluate(() => saveData());
  expect(await c.evaluate(() => !!readTombstone('recipes', 'r-offline'))).toBe(false);
  expect(await c.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-offline'))).toBe(true);
});

test('round 17 #3: a snapshot from the SDK cache never stands in for the sign-in read', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.evaluate(() => saveData());
  await goOffline(a);
  await a.evaluate(id => { const k = AppState.pantry.find(x => String(x.id) === String(id)); k.quantity = 3; stampUpdated(k); return saveData(); }, KIMCHI_ID);
  const old = await cloudOf(a);
  await a.close();
  const rid = old.recipes[0].id;
  const renamed = clone(old); renamed.version++;
  renamed.recipes[0].name = 'New name'; renamed.recipes[0].updatedAt = new Date(Date.now() + 1000).toISOString();
  const c = await openSignedIn(context, renamed, renamed, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(o => window.syncReceive({ exists: () => true, data: () => JSON.parse(JSON.stringify(o)), metadata: { fromCache: true } }), old);
  await c.evaluate(() => window.releaseRead());
  await settle(c);
  await c.evaluate(() => saveData());
  expect(await c.evaluate(id => window.syncCloud.recipes.find(r => String(r.id) === String(id)).name, rid)).toBe('New name');
  expect(await cloudK(c)).toBe(3);
});

test.skip('round 18 #1: a newer snapshot after a failed upload keeps both sides: edits from the other device and the offline recipe', async ({ context }) => {
  const start = Object.assign(baseCloud(), { recipes: [recipe('r-sin', 'Sinangag')],
    nutritionGoals: { calories: 2000, protein: 150, carbs: 250, fat: 67, fiber: 25, sodium: 2300 } });
  const a = await openLocal(context, start, true);
  await signIn(a);
  await a.evaluate(r => { window.syncOffline = true; AppState.recipes.push(r); return saveData(); }, recipe('r-offline', 'Offline soup'));
  expect(await a.evaluate(() => AppState.syncStatus)).toBe('local');
  await a.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.recipes.find(x => x.id === 'r-sin'); r.name = 'Garlic rice'; r.updatedAt = new Date().toISOString();
    n.nutritionGoals = Object.assign({}, n.nutritionGoals, { calories: 2101 });
    window.syncOffline = false; window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(a);
  const cloud = await cloudOf(a);
  expect(cloud.recipes.find(r => r.id === 'r-sin').name).toBe('Garlic rice');
  expect(cloud.nutritionGoals.calories).toBe(2101);
  expect(cloud.recipes.some(r => r.id === 'r-offline')).toBe(true);
  expect(await a.evaluate(() => [AppState.recipes.find(r => r.id === 'r-sin').name, AppState.nutritionGoals.calories]))
    .toEqual(['Garlic rice', 2101]);
});

test('round 18 #2: an edit saved while sign-in photos are still loading survives closing the app', async ({ context }) => {
  const chat = await offlineKimchi3WithRecipe(context);
  const c = await openSignedIn(context, chat, chat, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.firebase.getDocs = () => new Promise(res => { window.releasePhotos = () => res({ forEach() {} }); }); });
  await c.evaluate(() => window.releaseRead());
  await c.waitForFunction(() => typeof window.releasePhotos === 'function');
  expect(await c.evaluate(() => (async () => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); await saveData(); return AppState.lastLocalSaveSucceeded !== false; })())).toBe(true);
  await idle(c);
  const cached = await c.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')));
  expect(cached.pantry.find(r => r.id === 'rice-lot').quantity).toBe(5);
  expect(cached.recipes.some(r => r.id === 'r-offline')).toBe(true);
  const cloud = await cloudOf(c);
  await c.close();
  const d = await openSignedIn(context, cloud, cloud, false);
  await settle(d);
  expect(await d.evaluate(() => AppState.pantry.find(r => r.id === 'rice-lot').quantity)).toBe(5);
  expect(await d.evaluate(() => window.syncCloud.pantry.find(r => r.id === 'rice-lot').quantity)).toBe(5);
  expect(await d.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-offline'))).toBe(true);
});

test('round 18 #3: a sign-in read served from the SDK cache never opens cloud writes', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  await a.evaluate(r => { AppState.recipes.push(r); return saveData(); }, recipe('r-common', 'Old name'));
  await goOffline(a);
  await a.evaluate(id => { const k = AppState.pantry.find(x => String(x.id) === String(id)); k.quantity = 3; stampUpdated(k); return saveData(); }, KIMCHI_ID);
  const old = await cloudOf(a);
  await a.close();
  const renamed = clone(old); renamed.version++;
  renamed.recipes.find(r => r.id === 'r-common').name = 'New name';
  renamed.recipes.find(r => r.id === 'r-common').updatedAt = new Date(Date.now() + 1000).toISOString();
  const c = await openSignedIn(context, old, renamed, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.readMeta = { fromCache: true }; window.realTx = window.firebase.runTransaction;
    window.firebase.runTransaction = async () => { throw new Error('offline'); }; window.releaseRead(); });
  await settle(c);
  expect(await c.evaluate(() => AppState.cloudReady)).toBe(false);
  expect(await c.evaluate(() => window.syncCloud.recipes.find(r => r.id === 'r-common').name)).toBe('New name');
  await c.evaluate(() => { window.firebase.runTransaction = window.realTx; window.dispatchEvent(new Event('online')); });
  await settle(c);
  await c.evaluate(() => saveData());
  expect(await c.evaluate(() => window.syncCloud.recipes.find(r => r.id === 'r-common').name)).toBe('New name');
  expect(await cloudK(c)).toBe(3);
});

test.skip('round 18 #4: a realtime update in another tab never erases an offline recipe this device cached', async ({ context }) => {
  const a = await openLocal(context, baseCloud(), true);
  await signIn(a);
  const b = await openLocal(context, baseCloud());
  await signIn(b);
  await a.evaluate(r => { window.syncOffline = true; AppState.recipes.push(r); return saveData(); }, recipe('r-offline', 'Offline soup'));
  expect(await a.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.some(r => r.id === 'r-offline'))).toBe(true);
  await a.close();
  await b.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.pantry.find(x => x.id === 'rice-lot'); r.quantity = 6; r.updatedAt = new Date().toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(b);
  expect(await b.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.some(r => r.id === 'r-offline'))).toBe(true);
  const cloud = await cloudOf(b);
  await b.close();
  const d = await openSignedIn(context, cloud, cloud, false);
  await settle(d);
  expect(await d.evaluate(() => AppState.recipes.some(r => r.id === 'r-offline'))).toBe(true);
  expect(await d.evaluate(() => window.syncCloud.recipes.some(r => r.id === 'r-offline'))).toBe(true);
});

const sinCloud = () => Object.assign(baseCloud(), { recipes: [recipe('r-sin', 'Sinangag')],
  nutritionGoals: { calories: 2000, protein: 150, carbs: 250, fat: 67, fiber: 25, sodium: 2300 } });
const cloudRenames = (page, name, calories) => page.evaluate(([name, calories]) => {
  const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
  const r = n.recipes.find(x => x.id === 'r-sin'); r.name = name; r.updatedAt = new Date(Date.now() + 1000).toISOString();
  if (calories) n.nutritionGoals = Object.assign({}, n.nutritionGoals, { calories });
  window.syncCloud = n; }, [name, calories]);
const cloudRecipe = (page, id) => page.evaluate(id => { const r = window.syncCloud.recipes.find(x => x.id === id); return r ? r.name : null; }, id);

for (const reconnectFirst of [false, true]) {
  test(`round 19 #1: an older offline removal never erases a newer edit made elsewhere (${reconnectFirst ? 'reconnect first' : 'snapshot first'})`, async ({ context }) => {
    const a = await openLocal(context, sinCloud(), true);
    await signIn(a);
    await a.evaluate(() => { window.syncOffline = true; AppState.recipes = AppState.recipes.filter(r => r.id !== 'r-sin'); return saveData(); });
    await cloudRenames(a, 'Garlic rice');
    await a.evaluate(first => { window.syncOffline = false;
      if (first) window.dispatchEvent(new Event('online')); else window.syncReceive(window.syncSnapshot()); }, reconnectFirst);
    await settle(a);
    expect(await cloudRecipe(a, 'r-sin')).toBe('Garlic rice');
    expect(await a.evaluate(() => AppState.recipes.some(r => r.id === 'r-sin'))).toBe(true);
  });

  (reconnectFirst ? test.skip : test)(`round 19 #2: an older offline rename never overwrites a newer rename made elsewhere (${reconnectFirst ? 'reconnect first' : 'snapshot first'})`, async ({ context }) => {
    const a = await openLocal(context, sinCloud(), true);
    await signIn(a);
    await a.evaluate(() => { window.syncOffline = true; const r = AppState.recipes.find(x => x.id === 'r-sin');
      r.name = 'Old rename'; r.updatedAt = new Date().toISOString(); return saveData(); });
    await cloudRenames(a, 'Garlic rice');
    await a.evaluate(first => { window.syncOffline = false;
      if (first) window.dispatchEvent(new Event('online')); else window.syncReceive(window.syncSnapshot()); }, reconnectFirst);
    await settle(a);
    expect(await cloudRecipe(a, 'r-sin')).toBe('Garlic rice');
  });
}

test.skip('round 19 #3: a save while sign-in photos load keeps a legacy inline photo in the cloud', async ({ context }) => {
  const cloud = Object.assign(baseCloud(), { recipes: [Object.assign(recipe('r-photo', 'Adobo'), { photo: 'data:image/png;base64,AAAA' })] });
  const c = await openSignedIn(context, cloud, cloud, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.firebase.getDocs = () => new Promise(res => { window.releasePhotos = () => res({ forEach() {} }); }); });
  await c.evaluate(() => window.releaseRead());
  await c.waitForFunction(() => typeof window.releasePhotos === 'function');
  await c.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); return saveData(); });
  await c.waitForTimeout(300);
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(5);
  expect(await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo)).toBe('data:image/png;base64,AAAA');
});

test.skip('round 19 #4: records another tab cached survive several later snapshots, and its removals stay removed', async ({ context }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  const b = await openLocal(context, sinCloud());
  await signIn(b);
  await a.evaluate(r => { window.syncOffline = true; AppState.recipes.push(r);
    AppState.recipes = AppState.recipes.filter(x => x.id !== 'r-sin'); return saveData(); }, recipe('r-offline', 'Offline soup'));
  await a.close();
  for (const q of [6, 7]) {
    await b.evaluate(q => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
      const r = n.pantry.find(x => x.id === 'rice-lot'); r.quantity = q; r.updatedAt = new Date().toISOString();
      window.syncCloud = n; window.syncReceive(window.syncSnapshot()); }, q);
    await settle(b);
  }
  expect(await b.evaluate(() => AppState.recipes.filter(r => r.id === 'r-offline' || r.id === 'r-sin').map(r => r.id))).toEqual(['r-offline']);
  expect(await b.evaluate(() => window.syncCloud.recipes.filter(r => r.id === 'r-offline' || r.id === 'r-sin').map(r => r.id))).toEqual(['r-offline']);
  expect(await b.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(7);
});

test.skip('round 19 #5: reconnecting before the realtime update keeps edits made elsewhere and the offline recipe', async ({ context }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  await a.evaluate(r => { window.syncOffline = true; AppState.recipes.push(r); return saveData(); }, recipe('r-offline', 'Offline soup'));
  await cloudRenames(a, 'Garlic rice', 2101);
  await a.evaluate(() => { window.syncOffline = false; window.dispatchEvent(new Event('online')); });
  await settle(a);
  expect(await cloudRecipe(a, 'r-sin')).toBe('Garlic rice');
  expect(await cloudRecipe(a, 'r-offline')).toBe('Offline soup');
  expect(await a.evaluate(() => window.syncCloud.nutritionGoals.calories)).toBe(2101);
});

// The real recipe form: open (edit an id, or add), set the name, keep one valid ingredient row, submit.
const formSaveRecipe = (page, id, name, photo) => page.evaluate(([id, name, photo]) => {
  if (id) openEditRecipeModal(id); else openAddRecipeModal();
  if (photo) currentRecipePhoto = photo;
  document.getElementById('recipe-name').value = name;
  let row = document.querySelector('.ingredient-item');
  if (!row && typeof addIngredientField === 'function') { addIngredientField(); row = document.querySelector('.ingredient-item'); }
  const inputs = row.querySelectorAll('input, select');
  if (!inputs[0].value) inputs[0].value = 'Rice';
  if (!parseFloat(inputs[1].value)) inputs[1].value = '1';
  [2, 3].forEach(i => { if (!inputs[i].value) inputs[i].value = inputs[i].tagName === 'SELECT' ? inputs[i].options[inputs[i].options.length - 1].value : 'cup'; });
  const form = document.getElementById('recipe-form');
  saveRecipe({ preventDefault() {}, target: form }); // the form's own submit handler (skips browser-only field validation)
  const r = AppState.recipes.find(x => x.name === name);
  return r ? String(r.id) : null;
}, [id, name, photo || null]);

// Device B is another phone: its own browser context (own storage), its cloud copied to A by the test.
async function otherDevice(browser, cloud) {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const b = await openLocal(ctx, cloud, true);
  await signIn(b);
  return b;
}
for (const reconnectFirst of [false, true]) {
  for (const removal of [false, true]) {
    (reconnectFirst && !removal ? test.skip : test)(`round 20 #1: a rename saved in the recipe form on another device beats an older offline ${removal ? 'removal' : 'rename'} (${reconnectFirst ? 'reconnect first' : 'snapshot first'})`, async ({ context, browser }) => {
      const a = await openLocal(context, sinCloud(), true);
      await signIn(a);
      const b = await otherDevice(browser, await cloudOf(a));
      await a.evaluate(() => { window.syncOffline = true; });
      if (removal) await a.evaluate(() => { AppState.recipes = AppState.recipes.filter(r => r.id !== 'r-sin'); return saveData(); });
      else await formSaveRecipe(a, 'r-sin', 'Old offline name');
      await a.waitForTimeout(50);
      await formSaveRecipe(b, 'r-sin', 'Garlic rice');
      await settle(b);
      expect(await cloudRecipe(b, 'r-sin')).toBe('Garlic rice');
      await a.evaluate(([cloud, first]) => { window.syncOffline = false; window.syncCloud = cloud;
        if (first) window.dispatchEvent(new Event('online')); else window.syncReceive(window.syncSnapshot()); },
        [await cloudOf(b), reconnectFirst]);
      await settle(a);
      expect(await cloudRecipe(a, 'r-sin')).toBe('Garlic rice');
      expect(await a.evaluate(() => (AppState.recipes.find(r => r.id === 'r-sin') || {}).name)).toBe('Garlic rice');
    });
  }
}

test.skip('round 20 #2: a recipe another tab added offline during this tab\'s save in flight still reaches the cloud', async ({ context }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  const b = await openLocal(context, sinCloud());
  await signIn(b);
  await b.evaluate(() => { const real = window.firebase.runTransaction;
    window.firebase.runTransaction = (db, cb) => new Promise((res, rej) => { window.releaseTx = () => real(db, cb).then(res, rej); });
    window.realTx = real;
    AppState.nutritionGoals = Object.assign({}, AppState.nutritionGoals, { calories: 2101 }); window.bSave = saveData(); });
  await b.waitForFunction(() => typeof window.releaseTx === 'function');
  await a.evaluate(() => { window.syncOffline = true; });
  const newId = await formSaveRecipe(a, null, 'Offline stew');
  expect(newId).not.toBeNull();
  expect(await a.evaluate(id => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.some(r => String(r.id) === id), newId)).toBe(true);
  await a.close();
  await b.evaluate(async () => { window.firebase.runTransaction = window.realTx; window.releaseTx(); await window.bSave; });
  await b.waitForTimeout(50);
  await b.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.pantry.find(x => x.id === 'rice-lot'); r.quantity = 6; r.updatedAt = new Date().toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(b);
  expect(await b.evaluate(id => window.syncCloud.recipes.some(r => String(r.id) === id), newId)).toBe(true);
  expect(await b.evaluate(id => AppState.recipes.some(r => String(r.id) === id), newId)).toBe(true);
  expect(await b.evaluate(() => window.syncCloud.nutritionGoals.calories)).toBe(2101);
});

test.skip('round 20 #3: a refused photo migration keeps the legacy inline photo in the cloud', async ({ context }) => {
  const cloud = Object.assign(baseCloud(), { recipes: [Object.assign(recipe('r-photo', 'Adobo'), { photo: 'data:image/png;base64,AAAA' })] });
  const c = await openSignedIn(context, cloud, cloud, false);
  await c.waitForTimeout(2000);
  await c.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); return saveData(); });
  await c.waitForTimeout(300);
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(5);
  expect(await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo)).toBe('data:image/png;base64,AAAA');
});

test('round 20 #3b: a confirmed photo migration takes the inline photo out of the household doc', async ({ context }) => {
  const cloud = Object.assign(baseCloud(), { recipes: [Object.assign(recipe('r-photo', 'Adobo'), { photo: 'data:image/png;base64,AAAA' })] });
  const c = await openSignedIn(context, cloud, cloud, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.photoDocs = {}; window.photoWrite = d => { window.photoDocs.last = d.data; return Promise.resolve(); }; window.releaseRead(); });
  await c.waitForTimeout(2000);
  expect(await c.evaluate(() => window.photoDocs.last)).toBe('data:image/png;base64,AAAA');
  expect(await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo)).toBeUndefined();
});

for (const reconnectFirst of [false, true]) {
  test(`round 21 #1: a newer removal on another device beats an older offline rename (${reconnectFirst ? 'reconnect first' : 'snapshot first'})`, async ({ context, browser }) => {
    const a = await openLocal(context, sinCloud(), true);
    await signIn(a);
    const b = await otherDevice(browser, await cloudOf(a));
    await a.evaluate(() => { window.syncOffline = true; });
    await formSaveRecipe(a, 'r-sin', 'Old offline name');
    await b.waitForFunction(t => new Date().toISOString() > t, await a.evaluate(() => new Date().toISOString()));
    await b.evaluate(() => { AppState.recipes = AppState.recipes.filter(r => r.id !== 'r-sin'); return saveData(); });
    await settle(b);
    expect(await cloudRecipe(b, 'r-sin')).toBeNull();
    await a.evaluate(([cloud, first]) => { window.syncOffline = false; window.syncCloud = cloud;
      if (first) window.dispatchEvent(new Event('online')); else window.syncReceive(window.syncSnapshot()); },
      [await cloudOf(b), reconnectFirst]);
    await settle(a);
    await a.evaluate(() => saveData());
    expect(await cloudRecipe(a, 'r-sin')).toBeNull();
    expect(await a.evaluate(() => !!(window.syncCloud.deletions.recipes || {})['r-sin'])).toBe(true);
    expect(await a.evaluate(() => AppState.recipes.some(r => r.id === 'r-sin'))).toBe(false);
  });
}

const photoCloud = () => Object.assign(baseCloud(), { recipes: [Object.assign(recipe('r-photo', 'Adobo'), { photo: 'data:image/png;base64,AAAA' })] });
test('round 21 #2: a photo another device removed stays removed while this device\'s migration is pending', async ({ context }) => {
  const c = await openSignedIn(context, photoCloud(), photoCloud(), false);
  await settle(c);
  await c.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.recipes.find(x => x.id === 'r-photo'); delete r.photo; r.updatedAt = new Date(Date.now() + 1000).toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(c);
  await c.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); return saveData(); });
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(5);
  expect(await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo)).toBeUndefined();
});

test.skip('round 21 #3: renaming a recipe in the form while its photo migration is refused keeps the cloud photo', async ({ context }) => {
  const c = await openSignedIn(context, photoCloud(), photoCloud(), false);
  await c.waitForTimeout(2000);
  await formSaveRecipe(c, 'r-photo', 'Adobo 2');
  await settle(c);
  expect(await cloudRecipe(c, 'r-photo')).toBe('Adobo 2');
  expect(await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo)).toBe('data:image/png;base64,AAAA');
});

test.skip('round 21 #4: a favorite set offline in another tab during this tab\'s save in flight reaches the cloud', async ({ context }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  const b = await openLocal(context, sinCloud());
  await signIn(b);
  await b.evaluate(() => { const real = window.firebase.runTransaction;
    window.firebase.runTransaction = (db, cb) => new Promise((res, rej) => { window.releaseTx = () => real(db, cb).then(res, rej); });
    window.realTx = real;
    AppState.nutritionGoals = Object.assign({}, AppState.nutritionGoals, { calories: 2101 }); window.bSave = saveData(); });
  await b.waitForFunction(() => typeof window.releaseTx === 'function');
  await a.evaluate(() => { window.syncOffline = true; toggleFavorite('r-sin'); });
  expect(await a.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.find(r => r.id === 'r-sin').favorite)).toBe(true);
  await a.close();
  await b.evaluate(async () => { window.firebase.runTransaction = window.realTx; window.releaseTx(); await window.bSave; });
  await b.waitForTimeout(50);
  await b.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.pantry.find(x => x.id === 'rice-lot'); r.quantity = 6; r.updatedAt = new Date().toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(b);
  expect(await b.evaluate(() => window.syncCloud.recipes.find(r => r.id === 'r-sin').favorite)).toBe(true);
  expect(await b.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.find(r => r.id === 'r-sin').favorite)).toBe(true);
});

for (const reconnectFirst of [false, true]) {
  test.skip(`round 22 #1: an offline favorite never takes back a rename made on another device (${reconnectFirst ? 'reconnect first' : 'snapshot first'})`, async ({ context, browser }) => {
    const a = await openLocal(context, sinCloud(), true);
    await signIn(a);
    const b = await otherDevice(browser, await cloudOf(a));
    await a.evaluate(() => { window.syncOffline = true; });
    await formSaveRecipe(b, 'r-sin', 'Garlic rice');
    await settle(b);
    await a.waitForTimeout(50);
    await a.evaluate(() => toggleFavorite('r-sin'));
    await a.evaluate(([cloud, first]) => { window.syncOffline = false; window.syncCloud = cloud;
      if (first) window.dispatchEvent(new Event('online')); else window.syncReceive(window.syncSnapshot()); },
      [await cloudOf(b), reconnectFirst]);
    await settle(a);
    await a.evaluate(() => saveData());
    const r = await a.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-sin'));
    expect([r.name, r.favorite]).toEqual(['Garlic rice', true]);
  });
}

test.skip('round 22 #2: a favorite set on another device never strips the only cloud copy of a pending photo', async ({ context }) => {
  const c = await openSignedIn(context, photoCloud(), photoCloud(), false);
  await c.waitForTimeout(2000);
  await c.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.recipes.find(x => x.id === 'r-photo'); r.favorite = true; r.updatedAt = new Date(Date.now() + 1000).toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(c);
  await c.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); return saveData(); });
  const r = await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo'));
  expect([r.favorite, r.photo]).toEqual([true, 'data:image/png;base64,AAAA']);
});

test.skip('round 22 #3: a photo removed elsewhere while the photo list loads is never written back', async ({ context }) => {
  const c = await openSignedIn(context, photoCloud(), photoCloud(), true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.photoWrites = []; window.photoWrite = d => { window.photoWrites.push(d.data); return Promise.resolve(); };
    window.firebase.getDocs = () => new Promise(res => { window.releasePhotos = () => res({ forEach() {} }); }); window.releaseRead(); });
  await c.waitForFunction(() => typeof window.releasePhotos === 'function');
  await c.evaluate(() => { window.firebase.getDocs = async () => ({ forEach() {} });
    const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.recipes.find(x => x.id === 'r-photo'); delete r.photo; r.updatedAt = new Date(Date.now() + 1000).toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(c);
  await c.evaluate(() => window.releasePhotos());
  await settle(c);
  await formSaveRecipe(c, 'r-photo', 'Adobo 2');
  await settle(c);
  expect(await c.evaluate(() => window.photoWrites)).toEqual([]);
  expect(await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo || null)).toBeNull();
});

test.skip('round 22 #4: replacing a photo while photo writes are refused keeps a photo in the cloud', async ({ context }) => {
  const c = await openSignedIn(context, photoCloud(), photoCloud(), false);
  await c.waitForTimeout(2000);
  await formSaveRecipe(c, 'r-photo', 'Adobo', 'data:image/png;base64,BBBB');
  await settle(c);
  expect(await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo)).toBe('data:image/png;base64,BBBB');
  await c.evaluate(() => { window.photoWrite = () => Promise.resolve(); });
  await formSaveRecipe(c, 'r-photo', 'Adobo', 'data:image/png;base64,CCCC');
  await c.waitForTimeout(1500);
  expect(await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo)).toBeUndefined(); // confirmed: stripped
});

const cloudPhotoOf = page => page.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-photo').photo || null);
const ricePantrySave = page => page.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); return saveData(); });

test.skip('round 23 #1: an offline favorite never takes back a rename made elsewhere after reopening', async ({ context, browser }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  const b = await otherDevice(browser, await cloudOf(a));
  await a.evaluate(() => { window.syncOffline = true; AppState.isOnline = false; });
  await formSaveRecipe(b, 'r-sin', 'Garlic rice');
  await settle(b);
  await a.waitForTimeout(50);
  await a.evaluate(() => toggleFavorite('r-sin'));
  await a.close();
  const cloud = await cloudOf(b);
  const c = await openSignedIn(context, cloud, cloud, false);
  await settle(c);
  await c.evaluate(() => saveData());
  const r = await c.evaluate(() => window.syncCloud.recipes.find(x => x.id === 'r-sin'));
  expect([r.name, r.favorite]).toEqual(['Garlic rice', true]);
});

test('round 23 #2: a save that finds a photo removal in the cloud never writes the photo back', async ({ context }) => {
  const c = await openSignedIn(context, photoCloud(), photoCloud(), false);
  await settle(c);
  await c.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.recipes.find(x => x.id === 'r-photo'); delete r.photo; r.updatedAt = new Date(Date.now() + 1000).toISOString();
    window.syncCloud = n; }); // not delivered yet
  await ricePantrySave(c);
  await settle(c);
  expect(await cloudPhotoOf(c)).toBeNull();
  await c.evaluate(() => saveData());
  expect(await cloudPhotoOf(c)).toBeNull();
});

test.skip('round 23 #3: a replacement photo another device holds inline is never stripped here', async ({ context }) => {
  const c = await openSignedIn(context, photoCloud(), photoCloud(), false);
  await c.waitForTimeout(2000);
  await c.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.recipes.find(x => x.id === 'r-photo'); r.photo = 'data:image/png;base64,BBBB'; r.updatedAt = new Date(Date.now() + 1000).toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(c);
  await ricePantrySave(c);
  await settle(c);
  expect(await cloudPhotoOf(c)).toBe('data:image/png;base64,BBBB');
});

test.skip('round 23 #4: a photo list read before a removal never restores the removed image', async ({ context }) => {
  const c = await openSignedIn(context, photoCloud(), photoCloud(), true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.photoWrites = []; window.photoWrite = d => { window.photoWrites.push(d.data); return Promise.reject(new Error('refused')); };
    window.firebase.getDocs = () => new Promise(res => { window.releasePhotos = () => res({ forEach(cb) {
      cb({ id: 'r-photo', data: () => ({ data: 'data:image/png;base64,AAAA' }) }); } }); });
    window.releaseRead(); });
  await c.waitForFunction(() => typeof window.releasePhotos === 'function');
  await c.evaluate(() => { window.firebase.getDocs = async () => ({ forEach() {} });
    const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.recipes.find(x => x.id === 'r-photo'); delete r.photo; r.updatedAt = new Date(Date.now() + 1000).toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(c);
  await c.evaluate(() => { window.photoWrites = []; window.releasePhotos(); });
  await settle(c);
  await formSaveRecipe(c, 'r-photo', 'Adobo 2');
  await settle(c);
  expect(await c.evaluate(() => window.photoWrites)).toEqual([]);
  expect(await cloudPhotoOf(c)).toBeNull();
});

test.skip('round 23 #5: an older photo doc never replaces a newer inline photo awaiting its upload', async ({ context }) => {
  await context.addInitScript(() => { window.photoDocList = [{ id: 'r-photo', data: 'data:image/png;base64,ZZZZ' }]; });
  const c = await openSignedIn(context, photoCloud(), photoCloud(), false);
  await c.waitForTimeout(2000);
  await ricePantrySave(c);
  await settle(c);
  expect(await cloudPhotoOf(c)).toBe('data:image/png;base64,AAAA');
  expect(await c.evaluate(() => AppState.recipes.find(x => x.id === 'r-photo').photo)).toBe('data:image/png;base64,AAAA');
});


// Pantry assertions split from deferred recipe/photo expectations; original scenarios retained.
test('Option A pantry round 17 #1: newer stock survives failed upload and retry', async ({ context }) => {
  const chat = await offlineKimchi3WithRecipe(context);
  const c = await openSignedIn(context, chat, chat, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function' && typeof window.syncReceive === 'function');
  await c.evaluate(() => { window.realTx = window.firebase.runTransaction;
    window.firebase.runTransaction = async () => { throw new Error('network'); }; });
  await c.evaluate(() => window.syncReceive(window.syncSnapshot())); // the read is never released
  await settle(c);
  expect(await c.evaluate(() => AppState.syncStatus)).toBe('local');
  await c.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.pantry.find(x => x.id === 'rice-lot'); r.quantity = 6; r.updatedAt = new Date().toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(c);
  await c.evaluate(() => { window.firebase.runTransaction = window.realTx; return saveData(); });
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(6);
  expect(await cloudK(c)).toBe(0);
});

test('Option A pantry round 19 #3: stock saves while the photo list hangs', async ({ context }) => {
  const cloud = Object.assign(baseCloud(), { recipes: [Object.assign(recipe('r-photo', 'Adobo'), { photo: 'data:image/png;base64,AAAA' })] });
  const c = await openSignedIn(context, cloud, cloud, true);
  await c.waitForFunction(() => typeof window.releaseRead === 'function');
  await c.evaluate(() => { window.firebase.getDocs = () => new Promise(res => { window.releasePhotos = () => res({ forEach() {} }); }); });
  await c.evaluate(() => window.releaseRead());
  await c.waitForFunction(() => typeof window.releasePhotos === 'function');
  await c.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); return saveData(); });
  await idle(c);
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(5);
});

test('Option A pantry round 19 #4: successive snapshots after another tab closes retain current stock', async ({ context }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  const b = await openLocal(context, sinCloud());
  await signIn(b);
  await a.evaluate(r => { window.syncOffline = true; AppState.recipes.push(r);
    AppState.recipes = AppState.recipes.filter(x => x.id !== 'r-sin'); return saveData(); }, recipe('r-offline', 'Offline soup'));
  await a.close();
  for (const q of [6, 7]) {
    await b.evaluate(q => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
      const r = n.pantry.find(x => x.id === 'rice-lot'); r.quantity = q; r.updatedAt = new Date().toISOString();
      window.syncCloud = n; window.syncReceive(window.syncSnapshot()); }, q);
    await settle(b);
  }
  expect(await b.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(7);
});

test('Option A pantry round 20 #3: refused photo migration does not block stock save', async ({ context }) => {
  const cloud = Object.assign(baseCloud(), { recipes: [Object.assign(recipe('r-photo', 'Adobo'), { photo: 'data:image/png;base64,AAAA' })] });
  const c = await openSignedIn(context, cloud, cloud, false);
  await settle(c);
  await c.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 5; stampUpdated(r); return saveData(); });
  await idle(c);
  expect(await c.evaluate(() => window.syncCloud.pantry.find(x => x.id === 'rice-lot').quantity)).toBe(5);
});


// Shared goal assertions remain active independently of deferred recipe expectations.
test('Option A shared round 18 #1: newer goal survives failed upload and snapshot', async ({ context }) => {
  const start = Object.assign(baseCloud(), { recipes: [recipe('r-sin', 'Sinangag')],
    nutritionGoals: { calories: 2000, protein: 150, carbs: 250, fat: 67, fiber: 25, sodium: 2300 } });
  const a = await openLocal(context, start, true);
  await signIn(a);
  await a.evaluate(r => { window.syncOffline = true; AppState.recipes.push(r); return saveData(); }, recipe('r-offline', 'Offline soup'));
  expect(await a.evaluate(() => AppState.syncStatus)).toBe('local');
  await a.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.recipes.find(x => x.id === 'r-sin'); r.name = 'Garlic rice'; r.updatedAt = new Date().toISOString();
    n.nutritionGoals = Object.assign({}, n.nutritionGoals, { calories: 2101 });
    window.syncOffline = false; window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(a);
  const cloud = await cloudOf(a);
  expect(cloud.nutritionGoals.calories).toBe(2101);
  expect(await a.evaluate(() => AppState.nutritionGoals.calories)).toBe(2101);
});

// Owner2026-12-18 explicitly defers existing nutrition-goal loss; exact failing evidence archived.
test.skip('Option A shared round 19 #5: reconnect preserves the newer nutrition goal', async ({ context }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  await a.evaluate(r => { window.syncOffline = true; AppState.recipes.push(r); return saveData(); }, recipe('r-offline', 'Offline soup'));
  await cloudRenames(a, 'Garlic rice', 2101);
  await a.evaluate(() => { window.syncOffline = false; window.dispatchEvent(new Event('online')); });
  await settle(a);
  expect(await a.evaluate(() => window.syncCloud.nutritionGoals.calories)).toBe(2101);
});

test('Option A shared round 20 #2: an in-flight goal save survives another tab', async ({ context }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  const b = await openLocal(context, sinCloud());
  await signIn(b);
  await b.evaluate(() => { const real = window.firebase.runTransaction;
    window.firebase.runTransaction = (db, cb) => new Promise((res, rej) => { window.releaseTx = () => real(db, cb).then(res, rej); });
    window.realTx = real;
    AppState.nutritionGoals = Object.assign({}, AppState.nutritionGoals, { calories: 2101 }); window.bSave = saveData(); });
  await b.waitForFunction(() => typeof window.releaseTx === 'function');
  await a.evaluate(() => { window.syncOffline = true; });
  const newId = await formSaveRecipe(a, null, 'Offline stew');
  expect(newId).not.toBeNull();
  await a.close();
  await b.evaluate(async () => { window.firebase.runTransaction = window.realTx; window.releaseTx(); await window.bSave; });
  await idle(b);
  await b.evaluate(() => { const n = JSON.parse(JSON.stringify(window.syncCloud)); n.version++;
    const r = n.pantry.find(x => x.id === 'rice-lot'); r.quantity = 6; r.updatedAt = new Date().toISOString();
    window.syncCloud = n; window.syncReceive(window.syncSnapshot()); });
  await settle(b);
  expect(await b.evaluate(() => window.syncCloud.nutritionGoals.calories)).toBe(2101);
});
