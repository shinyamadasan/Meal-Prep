// P0 2026-12-13 regression suite. A chat (MCP) inventory change made while the phone app
// was closed surfaced on the next open as "Pantry sync conflict for 1784006524102.678. Local
// and cloud copies retained." and the phone kept showing stale stock. Root cause: the
// "last copy agreed with the cloud" baseline lived only in memory, so every cold start
// compared cloud and cache with no baseline and treated any cloud-side change as a conflict,
// and one conflicting lot aborted the whole load. See docs/DECISIONS.md D-106.
const { test, expect } = require('@playwright/test');

const KIMCHI_ID = 1784006524102.678;
const kimchi = { id: KIMCHI_ID, name: 'Kimchi', category: 'Produce', quantity: 1, unit: 'jar',
  storage: 'fridge', purchaseDate: '2026-11-01', shelfLifeDays: 30, updatedAt: '2026-12-10T12:00:00.000Z' };
const rice = { id: 'rice-lot', name: 'Rice', category: 'Grains', quantity: 2, unit: 'kg', storage: 'pantry',
  updatedAt: '2026-12-10T12:00:00.000Z' };
const UID = 'incident-uid';
const clone = value => JSON.parse(JSON.stringify(value));

function baseCloud(extra) {
  return Object.assign({ version: 39010, pantry: [clone(kimchi), clone(rice)], recipes: [], cookedMeals: [],
    mealConsumptions: [], deletions: {} }, extra || {});
}

// One "device": a fresh page (a cold app start) with an optional saved device cache.
async function openDevice(context, cloud, cache) {
  const page = await context.newPage();
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.clock.setFixedTime(new Date('2026-12-13T12:00:00Z'));
  await page.addInitScript(([cache]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(key, '1');
    if (cache) for (const [k, v] of Object.entries(cache)) localStorage.setItem(k, v);
  }, [cache]);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof saveData === 'function');
  await page.evaluate(cloud => {
    const copy = value => JSON.parse(JSON.stringify(value));
    window.syncCloud = cloud; window.syncWrites = 0; window.shownErrors = [];
    window.showErrorMessage = message => { window.shownErrors.push(message); };
    window.syncSnapshot = () => ({ exists: () => true, data: () => copy(window.syncCloud) });
    window.firebase = { db: {}, doc: () => ({}), collection: () => ({}),
      getDoc: async () => window.syncSnapshot(), getDocs: async () => ({ forEach() {} }),
      onSnapshot: (_ref, cb) => { window.syncReceive = cb; },
      runTransaction: async (_db, cb) => cb({ get: async () => window.syncSnapshot(),
        set: (_ref, data) => { window.syncCloud = copy(data); window.syncWrites++; } }) };
  }, cloud);
  return page;
}

async function signIn(page) {
  return page.evaluate(async uid => {
    AppState.currentUser = { uid }; AppState.cloudReady = false; AppState.isOnline = true;
    await loadUserData();
    setupRealtimeListeners();
    saveToLocalStorage();
  }, UID);
}

const deviceCache = page => page.evaluate(() =>
  Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
const cloudOf = page => page.evaluate(() => JSON.parse(JSON.stringify(window.syncCloud)));
const state = page => page.evaluate(() => ({ pantry: AppState.pantry, cookedMeals: AppState.cookedMeals,
  errors: window.shownErrors, parked: loadPantryConflicts(), status: AppState.syncStatus, cloudReady: AppState.cloudReady,
  banner: document.getElementById('sync-conflict-banner').classList.contains('hidden') ? '' :
    document.getElementById('sync-conflict-banner').textContent }));
const row = (rows, id) => rows.find(r => String(r.id) === String(id));

// Another tab's localStorage write reaches this tab asynchronously. Call this BEFORE the other
// tab writes, then await the returned function: the storage event fires once the write is visible.
async function awaitParkedWriteFromOtherTab(page) {
  await page.evaluate(() => {
    window.parkedWrite = new Promise(done => window.addEventListener('storage', function seen(event) {
      if (event.key !== PANTRY_CONFLICTS_KEY) return;
      window.removeEventListener('storage', seen);
      done();
    }));
  });
  return () => page.evaluate(() => window.parkedWrite);
}

// Chat (MCP bridge) writes: same shape as workers/conversational-bridge markOutOfStock /
// add stock: the lot is stamped (updatedAt) or removed with a tombstone, version + 1.
function chatMarksKimchiOut(cloud, at = '2026-12-13T09:00:00.000Z') {
  const next = clone(cloud);
  next.version++;
  next.pantry = next.pantry.filter(r => String(r.id) !== String(KIMCHI_ID));
  next.deletions = Object.assign({}, next.deletions, { pantry: Object.assign({}, (next.deletions || {}).pantry, { [String(KIMCHI_ID)]: at }) });
  return next;
}
function chatChangesKimchi(cloud, fields, at = '2026-12-13T09:00:00.000Z') {
  const next = clone(cloud);
  next.version++;
  next.pantry = next.pantry.map(r => String(r.id) === String(KIMCHI_ID) ? Object.assign({}, r, fields, { updatedAt: at }) : r);
  return next;
}
function chatAddsStockAndMeal(cloud, at = '2026-12-13T09:05:00.000Z') {
  const next = clone(cloud);
  next.version++;
  next.pantry.push({ id: 'eggs-lot', name: 'Eggs', category: 'Protein', quantity: 12, unit: 'pieces', storage: 'fridge', updatedAt: at });
  next.cookedMeals = (next.cookedMeals || []).concat([{ id: 'meal-1213', name: 'Kimchi fried rice', cookedDate: '2026-12-13',
    storage: 'fridge', initialPortions: 4, portionsRemaining: 4, updatedAt: at }]);
  return next;
}

test.describe('P0 2026-12-13 pantry sync incident', () => {
  test('incident: chat change while the phone is closed reaches the phone on reopen, no conflict', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    const cache = await deviceCache(phone);
    await phone.close();
    // Chat: kimchi as a staple marked out (stockLevel), plus new stock and a cooked meal (revision 39011+).
    let cloud = chatChangesKimchi(baseCloud(), { staple: true, stockLevel: 'empty' });
    cloud = chatAddsStockAndMeal(cloud);
    const reopened = await openDevice(context, cloud, cache);
    await signIn(reopened);
    const s = await state(reopened);
    expect(s.errors).toEqual([]);
    expect(s.parked).toEqual([]);
    expect(row(s.pantry, KIMCHI_ID).stockLevel).toBe('empty');
    expect(row(s.pantry, 'eggs-lot').quantity).toBe(12);
    expect(row(s.cookedMeals, 'meal-1213').portionsRemaining).toBe(4);
    expect(s.cloudReady).toBe(true);
    expect(s.banner).toBe('');
  });

  test('incident variant: non-staple kimchi removed by chat (tombstone) stays removed on reopen', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    const cache = await deviceCache(phone);
    await phone.close();
    const reopened = await openDevice(context, chatMarksKimchiOut(baseCloud()), cache);
    await signIn(reopened);
    const s = await state(reopened);
    expect(s.errors).toEqual([]);
    expect(row(s.pantry, KIMCHI_ID)).toBeUndefined();
    await reopened.evaluate(() => saveData());
    expect(row((await cloudOf(reopened)).pantry, KIMCHI_ID)).toBeUndefined(); // never resurrected
  });

  test('MCP to mobile: chat change while the phone is open arrives through realtime', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    const result = await phone.evaluate(([id]) => {
      const next = JSON.parse(JSON.stringify(window.syncCloud));
      next.version++;
      next.pantry = next.pantry.map(r => String(r.id) === String(id) ? Object.assign({}, r, { quantity: 0, updatedAt: '2026-12-13T09:00:00.000Z' }) : r);
      window.syncCloud = next;
      window.syncReceive(window.syncSnapshot());
      return { pantry: AppState.pantry, errors: window.shownErrors };
    }, [KIMCHI_ID]);
    expect(result.errors).toEqual([]);
    expect(row(result.pantry, KIMCHI_ID).quantity).toBe(0);
  });

  test('mobile to MCP: a phone edit lands in the cloud stamped, and a later chat change on top of it syncs back', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    await phone.evaluate(() => {
      const lot = AppState.pantry.find(r => r.id === 'rice-lot');
      lot.quantity = 1.5; stampUpdated(lot);
      return saveData();
    });
    let cloud = await cloudOf(phone);
    expect(row(cloud.pantry, 'rice-lot').quantity).toBe(1.5);
    expect(row(cloud.pantry, 'rice-lot').updatedAt).toBe('2026-12-13T12:00:00.000Z');
    // Chat reads the app-written doc and updates the same lot (version + 1).
    const after = await phone.evaluate(() => {
      const next = JSON.parse(JSON.stringify(window.syncCloud));
      next.version++;
      next.pantry.find(r => r.id === 'rice-lot').quantity = 1;
      next.pantry.find(r => r.id === 'rice-lot').updatedAt = '2026-12-13T12:30:00.000Z';
      window.syncCloud = next;
      window.syncReceive(window.syncSnapshot());
      return { pantry: AppState.pantry, errors: window.shownErrors };
    });
    expect(after.errors).toEqual([]);
    expect(row(after.pantry, 'rice-lot').quantity).toBe(1);
  });

  test('two devices: edits on different lots from each device both survive', async ({ context }) => {
    const a = await openDevice(context, baseCloud(), null);
    await signIn(a);
    const b = await openDevice(await context.browser().newContext(), await cloudOf(a), null);
    await signIn(b);
    await a.evaluate(() => { const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 1; stampUpdated(r); return saveData(); });
    // Device B has not heard about A's save yet and edits kimchi, then saves against the newer cloud.
    await b.evaluate(cloud => { window.syncCloud = cloud; }, await cloudOf(a));
    await b.evaluate(([id]) => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 0.5; stampUpdated(r); return saveData(); }, [KIMCHI_ID]);
    const cloud = await cloudOf(b);
    expect(row(cloud.pantry, 'rice-lot').quantity).toBe(1);
    expect(row(cloud.pantry, KIMCHI_ID).quantity).toBe(0.5);
    // A receives B's result through realtime.
    const s = await a.evaluate(cloud => { window.syncCloud = cloud; window.syncReceive(window.syncSnapshot());
      return { pantry: AppState.pantry, errors: window.shownErrors }; }, cloud);
    expect(s.errors).toEqual([]);
    expect(row(s.pantry, KIMCHI_ID).quantity).toBe(0.5);
  });

  test('offline recovery: offline phone edit and a chat change on another lot both survive a cold reopen', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    await phone.evaluate(() => {
      AppState.isOnline = false;
      const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 0.25; stampUpdated(r);
      return saveData(); // local only
    });
    const cache = await deviceCache(phone);
    await phone.close();
    const reopened = await openDevice(context, chatAddsStockAndMeal(chatChangesKimchi(baseCloud(), { quantity: 0 })), cache);
    await signIn(reopened);
    await reopened.evaluate(() => saveData());
    const s = await state(reopened);
    const cloud = await cloudOf(reopened);
    expect(s.errors).toEqual([]);
    expect(s.parked).toEqual([]);
    expect(row(cloud.pantry, 'rice-lot').quantity).toBe(0.25);   // offline edit pushed
    expect(row(cloud.pantry, KIMCHI_ID).quantity).toBe(0);        // chat change kept
    expect(row(cloud.pantry, 'eggs-lot').quantity).toBe(12);
    expect(row(cloud.cookedMeals, 'meal-1213')).toBeTruthy();
  });

  test('genuine conflict: offline phone edit and chat edit of the same lot are both kept, nothing else is blocked', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    await phone.evaluate(([id]) => {
      AppState.isOnline = false;
      const k = AppState.pantry.find(x => String(x.id) === String(id)); k.quantity = 3; stampUpdated(k);
      const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 0.75; stampUpdated(r);
      return saveData();
    }, [KIMCHI_ID]);
    const cache = await deviceCache(phone);
    await phone.close();
    const cloudBefore = chatAddsStockAndMeal(chatChangesKimchi(baseCloud(), { quantity: 0 }));
    const reopened = await openDevice(context, cloudBefore, cache);
    await signIn(reopened);
    await reopened.evaluate(() => saveData());
    let s = await state(reopened);
    let cloud = await cloudOf(reopened);
    expect(s.errors).toEqual([]);
    expect(s.parked).toHaveLength(1);
    expect(s.parked[0]).toMatchObject({ id: String(KIMCHI_ID), kind: 'choose' });
    expect(s.parked[0].phone.quantity).toBe(3);
    expect(row(cloud.pantry, KIMCHI_ID).quantity).toBe(0);      // saved copy never overwritten silently
    expect(row(cloud.pantry, 'rice-lot').quantity).toBe(0.75);  // unrelated offline edit synced
    expect(row(cloud.cookedMeals, 'meal-1213')).toBeTruthy();   // cooked meals not blocked
    expect(s.banner).toContain('Kimchi');
    expect(s.banner).toContain('This device: 3 jar');
    expect(s.banner).toContain('In use: 0 jar');
    // The choice survives a reload, then resolving it with "Use this device" syncs it.
    const cache2 = await deviceCache(reopened);
    await reopened.close();
    const again = await openDevice(context, cloud, cache2);
    await signIn(again);
    expect((await state(again)).parked).toHaveLength(1);
    await again.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
    await again.evaluate(() => saveData());
    s = await state(again);
    cloud = await cloudOf(again);
    expect(s.parked).toEqual([]);
    expect(s.banner).toBe('');
    expect(row(cloud.pantry, KIMCHI_ID).quantity).toBe(3);
  });

  test('"Keep saved" discards only the parked device copy', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    await phone.evaluate(([id]) => { AppState.isOnline = false;
      const k = AppState.pantry.find(x => String(x.id) === String(id)); k.quantity = 3; stampUpdated(k); return saveData(); }, [KIMCHI_ID]);
    const cache = await deviceCache(phone);
    await phone.close();
    const reopened = await openDevice(context, chatChangesKimchi(baseCloud(), { quantity: 0 }), cache);
    await signIn(reopened);
    await reopened.locator('#sync-conflict-banner button', { hasText: 'Keep saved' }).click();
    await reopened.evaluate(() => saveData());
    const s = await state(reopened);
    expect(s.parked).toEqual([]);
    expect(row(s.pantry, KIMCHI_ID).quantity).toBe(0);
    expect(row((await cloudOf(reopened)).pantry, KIMCHI_ID).quantity).toBe(0);
  });

  test('bulk reconciliation: 40 lots, chat changes 20, phone offline changes 10 others, one overlap', async ({ context }) => {
    const lots = Array.from({ length: 40 }, (_, i) => ({ id: 'bulk-' + i, name: 'Item ' + i, quantity: 10, unit: 'g',
      storage: 'pantry', updatedAt: '2026-12-10T12:00:00.000Z' }));
    const phone = await openDevice(context, baseCloud({ pantry: lots }), null);
    await signIn(phone);
    await phone.evaluate(() => {
      AppState.isOnline = false;
      for (let i = 19; i < 29; i++) { const r = AppState.pantry.find(x => x.id === 'bulk-' + i); r.quantity = 100 + i; stampUpdated(r); }
      return saveData();
    });
    const cache = await deviceCache(phone);
    await phone.close();
    const cloud = baseCloud({ pantry: clone(lots), version: 39011 });
    for (let i = 0; i < 20; i++) Object.assign(cloud.pantry[i], { quantity: i, updatedAt: '2026-12-13T09:00:00.000Z' });
    const reopened = await openDevice(context, cloud, cache);
    await signIn(reopened);
    await reopened.evaluate(() => saveData());
    const s = await state(reopened);
    const after = await cloudOf(reopened);
    expect(s.errors).toEqual([]);
    expect(s.parked.map(p => p.id)).toEqual(['bulk-19']);   // the single genuine overlap
    for (let i = 0; i < 20; i++) expect(row(after.pantry, 'bulk-' + i).quantity).toBe(i);
    for (let i = 20; i < 29; i++) expect(row(after.pantry, 'bulk-' + i).quantity).toBe(100 + i);
    for (let i = 29; i < 40; i++) expect(row(after.pantry, 'bulk-' + i).quantity).toBe(10);
    expect(s.parked[0].phone.quantity).toBe(119);
  });

  test('upgrade path: a cache saved before this fix (no baseline) takes the newer chat copy and keeps the old one restorable', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    const cache = await deviceCache(phone);
    const blob = JSON.parse(cache.mealPrepAppData);
    delete blob.cloudBaseline; // what the owner's phone has today
    cache.mealPrepAppData = JSON.stringify(blob);
    await phone.close();
    const cloud = chatAddsStockAndMeal(chatChangesKimchi(baseCloud(), { staple: true, stockLevel: 'empty' }));
    const reopened = await openDevice(context, cloud, cache);
    await signIn(reopened);
    const s = await state(reopened);
    expect(s.errors).toEqual([]);
    expect(row(s.pantry, KIMCHI_ID).stockLevel).toBe('empty');
    expect(row(s.pantry, 'eggs-lot')).toBeTruthy();
    expect(row(s.cookedMeals, 'meal-1213')).toBeTruthy();
    expect(s.parked).toHaveLength(1);
    expect(s.parked[0]).toMatchObject({ id: String(KIMCHI_ID), kind: 'replaced' });
    const backup = await reopened.evaluate(() => JSON.parse(localStorage.getItem('mealPrepSyncBackup')));
    expect(backup).toHaveLength(1);
    expect(row(backup[0].device.pantry, KIMCHI_ID)).toBeTruthy();
    expect(backup[0].cloud.version).toBe(cloud.version);
    // After this first open the baseline is saved, so the next chat change is plain sync.
    const cache2 = await deviceCache(reopened);
    expect(JSON.parse(cache2.mealPrepAppData).cloudBaseline).toBeTruthy();
    await reopened.close();
    const next = await openDevice(context, chatChangesKimchi(cloud, { stockLevel: 'full' }), cache2);
    await signIn(next);
    const s2 = await state(next);
    expect(s2.errors).toEqual([]);
    expect(row(s2.pantry, KIMCHI_ID).stockLevel).toBe('full');
    expect(s2.parked.filter(p => p.kind === 'choose')).toEqual([]);
  });

  test('a saved baseline from another account is never used', async ({ context }) => {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    const cache = await deviceCache(phone);
    const blob = JSON.parse(cache.mealPrepAppData);
    blob.cloudBaseline.uid = 'someone-else';
    cache.mealPrepAppData = JSON.stringify(blob);
    await phone.close();
    const reopened = await openDevice(context, chatChangesKimchi(baseCloud(), { quantity: 0 }), cache);
    await signIn(reopened);
    const s = await state(reopened);
    expect(row(s.pantry, KIMCHI_ID).quantity).toBe(0);           // newer saved copy shown
    expect(s.parked[0]).toMatchObject({ kind: 'replaced' });      // old device copy kept, not trusted
  });
});

test.describe('P0 2026-12-13 review round 1', () => {
  async function parkedKimchi(context) {
    const phone = await openDevice(context, baseCloud(), null);
    await signIn(phone);
    await phone.evaluate(([id]) => { AppState.isOnline = false;
      const k = AppState.pantry.find(x => String(x.id) === String(id)); k.quantity = 3; stampUpdated(k); return saveData(); }, [KIMCHI_ID]);
    const cache = await deviceCache(phone);
    await phone.close();
    const reopened = await openDevice(context, chatChangesKimchi(baseCloud(), { quantity: 0 }), cache);
    await signIn(reopened);
    expect((await state(reopened)).parked).toHaveLength(1);
    return { reopened, cache: await deviceCache(reopened) };
  }

  test('"Saved" follows a newer chat change, and "Use this device" never overwrites it unseen', async ({ context }) => {
    const { reopened: phone } = await parkedKimchi(context);
    // Chat restocks the kimchi to 5 while the conflict is parked.
    await phone.evaluate(([id]) => {
      const next = JSON.parse(JSON.stringify(window.syncCloud));
      next.version++;
      next.pantry = next.pantry.map(r => String(r.id) === String(id) ? Object.assign({}, r, { quantity: 5, updatedAt: '2026-12-13T11:00:00.000Z' }) : r);
      window.syncCloud = next;
      window.syncReceive(window.syncSnapshot());
      refreshFreshnessAlerts();
    }, [KIMCHI_ID]);
    let s = await state(phone);
    expect(s.banner).toContain('In use: 5 jar');
    await phone.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
    s = await state(phone);
    expect(row((await cloudOf(phone)).pantry, KIMCHI_ID).quantity).toBe(5);   // newer restock kept
    expect(s.parked).toHaveLength(1);                                         // asked again
    expect(s.errors.join(' ')).toContain('changed again');
    // Second, informed choice applies.
    await phone.locator('#sync-conflict-banner button', { hasText: 'Use this device' }).click();
    await phone.evaluate(() => saveData());
    expect(row((await cloudOf(phone)).pantry, KIMCHI_ID).quantity).toBe(3);
    expect((await state(phone)).parked).toEqual([]);
  });

  test('two tabs never overwrite each other\'s parked copies', async ({ context }) => {
    const { reopened: tabA } = await parkedKimchi(context);
    const tabB = await context.newPage();
    await tabB.goto(tabA.url());
    await tabB.waitForFunction(() => typeof saveData === 'function');
    // Tab B (already open, same storage) parks another lot through its own sync.
    const tabAHearsB = await awaitParkedWriteFromOtherTab(tabA);
    await tabB.evaluate(uid => {
      AppState.currentUser = { uid };
      const parker = pantryConflictParker();
      parker.take('rice-lot', { id: 'rice-lot', name: 'Rice', quantity: 1 }, { id: 'rice-lot', name: 'Rice', quantity: 9 }, null);
      parker.commit();
    }, UID);
    await tabAHearsB();
    const ids = await tabA.evaluate(() => loadPantryConflicts().map(e => e.id).sort());
    expect(ids).toEqual([String(KIMCHI_ID), 'rice-lot']);
    // Tab A resolves kimchi; tab B's rice entry survives.
    const tabBHearsA = await awaitParkedWriteFromOtherTab(tabB);
    await tabA.locator('#sync-conflict-banner button', { hasText: 'Keep saved' }).first().click();
    await tabBHearsA();
    expect(await tabB.evaluate(() => loadPantryConflicts().map(e => e.id))).toEqual(['rice-lot']);
  });

  // Known defect (AP-MP-20261226-159), not fixed here. The store is a read-modify-write of
  // localStorage with no cross-tab lock, so two tabs parking at the same instant each write a
  // list without the other's entry and one parked copy is lost. Remove fixme with the app fix.
  test.fixme('two tabs parking at the same instant keep both parked copies', async ({ context }) => {
    const { reopened: tabA } = await parkedKimchi(context);
    const tabB = await context.newPage();
    await tabB.goto(tabA.url());
    await tabB.waitForFunction(() => typeof saveData === 'function');
    // Date is frozen in tabA, so both tabs start on the performance clock.
    const startAt = await tabA.evaluate(() => performance.timeOrigin + performance.now()) + 500;
    const park = (page, id) => page.evaluate(([uid, id, startAt]) => {
      AppState.currentUser = { uid };
      while (performance.timeOrigin + performance.now() < startAt) { /* start together */ }
      const parker = pantryConflictParker();
      parker.take(id, { id, name: id, quantity: 1 }, { id, name: id, quantity: 9 }, null);
      parker.commit();
    }, [UID, id, startAt]);
    await Promise.all([park(tabA, 'from-a'), park(tabB, 'from-b')]);
    await tabA.waitForTimeout(500); // let both writes reach both tabs
    expect(await tabA.evaluate(() => loadPantryConflicts().map(e => e.id).sort()))
      .toEqual([String(KIMCHI_ID), 'from-a', 'from-b']);
  });

  test('another tab still holding the device copy never clears the parked entry (re-check round 2)', async ({ context }) => {
    const { reopened: tabA } = await parkedKimchi(context);
    const tabB = await context.newPage();
    await tabB.goto(tabA.url());
    await tabB.waitForFunction(() => typeof saveData === 'function');
    const remaining = await tabB.evaluate(([uid, id]) => {
      AppState.currentUser = { uid };
      const k = AppState.pantry.find(x => String(x.id) === String(id));
      if (k) k.quantity = 3; else AppState.pantry.push({ id, name: 'Kimchi', quantity: 3, unit: 'jar' });
      refreshFreshnessAlerts(); refreshFreshnessAlerts(); // clock ticks / focus
      return loadPantryConflicts().map(e => [e.id, e.phone.quantity]);
    }, [UID, KIMCHI_ID]);
    expect(remaining).toEqual([[String(KIMCHI_ID), 3]]);
    expect(await tabA.evaluate(() => loadPantryConflicts().length)).toBe(1);
  });

  test('two devices editing the same lot: the second save parks its copy and keeps the first', async ({ context }) => {
    const a = await openDevice(context, baseCloud(), null);
    await signIn(a);
    const otherDevice = await context.browser().newContext(); // separate storage: a second device, not a tab
    const b = await openDevice(otherDevice, await cloudOf(a), null);
    await signIn(b);
    await a.evaluate(([id]) => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 2; stampUpdated(r); return saveData(); }, [KIMCHI_ID]);
    await b.evaluate(cloud => { window.syncCloud = cloud; }, await cloudOf(a));
    await b.evaluate(([id]) => { const r = AppState.pantry.find(x => String(x.id) === String(id)); r.quantity = 4; stampUpdated(r);
      const rice = AppState.pantry.find(x => x.id === 'rice-lot'); rice.quantity = 7; stampUpdated(rice); return saveData(); }, [KIMCHI_ID]);
    const cloud = await cloudOf(b);
    const s = await state(b);
    expect(row(cloud.pantry, KIMCHI_ID).quantity).toBe(2);   // device A's save not overwritten
    expect(row(cloud.pantry, 'rice-lot').quantity).toBe(7);  // B's unrelated edit synced
    expect(s.parked.map(p => [p.id, p.phone.quantity])).toEqual([[String(KIMCHI_ID), 4]]);
  });

  test('ready-food conflict (documented limit): pantry is not lost and syncs once ready food agrees', async ({ context }) => {
    const meal = { id: 'meal-x', name: 'Stew', cookedDate: '2026-12-12', storage: 'fridge', initialPortions: 4, portionsRemaining: 4 };
    const phone = await openDevice(context, baseCloud({ cookedMeals: [meal] }), null);
    await signIn(phone);
    await phone.evaluate(() => { AppState.isOnline = false;
      const r = AppState.pantry.find(x => x.id === 'rice-lot'); r.quantity = 0.5; stampUpdated(r); return saveData(); });
    const cache = await deviceCache(phone);
    await phone.close();
    const cloud = baseCloud({ version: 39011, cookedMeals: [meal] });
    const reopened = await openDevice(context, chatChangesKimchi(cloud, { quantity: 0 }), cache);
    await signIn(reopened);
    await reopened.evaluate(() => saveData());
    const after = await cloudOf(reopened);
    expect(row(after.pantry, 'rice-lot').quantity).toBe(0.5);
    expect(row(after.pantry, KIMCHI_ID).quantity).toBe(0);
  });
});
