const { test, expect } = require('@playwright/test');
const { importAcceptedBridge } = require('./support/accepted-bridge');

const lot = { id: 'sync-lot', name: 'Chicken Breast', category: 'Protein', quantity: 1, unit: 'kg',
  storage: 'freezer', purchaseDate: '2026-11-27', shelfLifeDays: 90, foodType: 'raw-poultry',
  fridgeDaysUsed: 0, frozenOn: '2026-11-27', updatedAt: '2026-11-27T12:00:00.000Z' };

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.clock.setFixedTime(new Date('2026-12-02T12:00:00Z'));
  await page.addInitScript(() => {
    for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(key, '1');
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof saveData === 'function');
  await page.evaluate(async lot => {
    const clone = value => JSON.parse(JSON.stringify(value));
    window.syncCloud = { version: 10, pantry: [lot], recipes: [], cookedMeals: [], mealConsumptions: [], deletions: {} };
    window.syncWrites = 0;
    window.syncReads = 0;
    window.syncSnapshot = () => ({ exists: () => true, data: () => clone(window.syncCloud) });
    window.firebase = { db: {}, doc: () => ({}), collection: () => ({}),
      getDoc: async () => { window.syncReads++; return window.syncSnapshot(); },
      getDocs: async () => ({ forEach() {} }),
      onSnapshot: (_ref, callback) => { window.syncReceive = callback; },
      runTransaction: async (_db, callback) => callback({ get: async () => window.syncSnapshot(),
        set: (_ref, data) => { window.syncCloud = clone(data); window.syncWrites++; } }) };
    AppState.currentUser = { uid: 'synthetic-pantry-sync' };
    AppState.cloudReady = false;
    if (await loadFromFirestore() !== 'loaded' || window.syncReads !== 1) throw new Error('cloud baseline not read');
    AppState.cloudReady = true;
    AppState.isOnline = true;
  }, lot);
});

test('remote stock/history and disjoint local metadata survive an unrelated save', async ({ page }) => {
  const result = await page.evaluate(async () => {
    window.syncCloud.version++;
    Object.assign(window.syncCloud.pantry[0], { quantity: 0.5, storage: 'fridge', fridgeDaysUsed: 1,
      fridgeSince: '2026-12-01', thawMethod: 'cold-water', historyAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' });
    AppState.pantry[0].notes = 'Use for dinner';
    stampUpdated(AppState.pantry[0]);
    const saved = await saveData();
    return { saved, cloud: window.syncCloud.pantry[0], local: AppState.pantry[0] };
  });
  expect(result.saved).toBe(true);
  for (const row of [result.cloud, result.local]) expect(row).toMatchObject({ quantity: 0.5, storage: 'fridge',
    fridgeDaysUsed: 1, thawMethod: 'cold-water', notes: 'Use for dinner' });
  expect(result.cloud.updatedAt).toBe(result.cloud.historyAt);
});

test('realtime preserves a pending local addition and metadata edit', async ({ page }) => {
  const result = await page.evaluate(() => {
    AppState.pantry[0].notes = 'Dinner';
    AppState.pantry.push({ id: 'offline-rice', name: 'Rice', quantity: 2 });
    setupRealtimeListeners();
    window.syncCloud.version++;
    window.syncCloud.pantry[0].quantity = 0.5;
    window.syncReceive(window.syncSnapshot());
    return AppState.pantry;
  });
  expect(result).toHaveLength(2);
  expect(result.find(row => row.id === 'sync-lot')).toMatchObject({ quantity: 0.5, notes: 'Dinner' });
  expect(result.find(row => row.id === 'offline-rice')).toMatchObject({ quantity: 2 });
});

test('sign-in with an unknown offline baseline retains both conflicting copies', async ({ page }) => {
  const result = await page.evaluate(async () => {
    AppState.currentUser = { uid: 'different-synthetic-account' };
    AppState.cloudReady = false;
    AppState.pantry[0].quantity = 2;
    AppState.pantry[0].updatedAt = '2026-12-02T12:00:00.000Z';
    saveToLocalStorage();
    window.syncCloud.pantry[0].quantity = 0.5;
    await loadUserData();
    return { shown: AppState.pantry.find(row => row.id === 'sync-lot'), cloud: window.syncCloud.pantry[0],
      parked: loadPantryConflicts() };
  });
  // P0 2026-12-13: both copies retained; the saved copy is shown, this device's is parked.
  expect(result.shown.quantity).toBe(0.5);
  expect(result.cloud.quantity).toBe(0.5);
  expect(result.parked).toHaveLength(1);
  expect(result.parked[0]).toMatchObject({ id: 'sync-lot', kind: 'choose' });
  expect(result.parked[0].phone.quantity).toBe(2);
});

test('transaction retries reread stock and preserve edits made while commit awaits', async ({ page }) => {
  const result = await page.evaluate(async () => {
    let attempt = 0, committed;
    window.firebase.runTransaction = async (_db, callback) => {
      for (attempt = 1; attempt <= 2; attempt++) {
        if (attempt === 2) window.syncCloud.pantry[0].quantity = 0.25; // same root version: retry still rereads
        await callback({ get: async () => window.syncSnapshot(), set: (_ref, payload) => { committed = payload; } });
      }
      AppState.pantry[0].notes = 'Edited during commit';
      window.syncCloud = JSON.parse(JSON.stringify(committed));
      window.syncWrites++;
    };
    const saved = await saveData();
    return { saved, attempts: attempt - 1, cloud: window.syncCloud.pantry[0], local: AppState.pantry[0] };
  });
  expect(result.saved).toBe(true);
  expect(result.attempts).toBe(2);
  expect(result.cloud.quantity).toBe(0.25);
  expect(result.local).toMatchObject({ quantity: 0.25, notes: 'Edited during commit' });
});

for (const timestamp of [null, '2026-11-27T12:00:00.000Z', '2099-01-01T00:00:00.000Z']) {
  test(`competing stock edits never overwrite either copy, regardless of local timestamp ${timestamp}`, async ({ page }) => {
    const result = await page.evaluate(async timestamp => {
      AppState.pantry[0].quantity = 2;
      if (timestamp) AppState.pantry[0].updatedAt = timestamp; else delete AppState.pantry[0].updatedAt;
      AppState.pantry.push({ id: 'unrelated-oats', name: 'Oats', quantity: 1, unit: 'kg' });
      window.syncCloud.pantry[0].quantity = 0.5;
      const saved = await saveData();
      const again = await saveData();
      return { saved, again, shown: AppState.pantry[0], cloud: window.syncCloud.pantry,
        parked: loadPantryConflicts(), banner: document.getElementById('sync-conflict-banner').textContent };
    }, timestamp);
    expect(result.saved).toBe(true); expect(result.again).toBe(true);
    expect(result.cloud.find(row => row.id === 'sync-lot').quantity).toBe(0.5);
    expect(result.cloud.find(row => row.id === 'unrelated-oats').quantity).toBe(1); // unrelated change not blocked
    expect(result.shown.quantity).toBe(0.5);
    expect(result.parked).toHaveLength(1); expect(result.parked[0].phone.quantity).toBe(2);
    expect(result.banner).toContain('Chicken Breast');
  });
}

test('a deletion during an awaited commit stays deleted locally and syncs on retry', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const transact = window.firebase.runTransaction;
    window.firebase.runTransaction = async (db, callback) => {
      await transact(db, callback);
      AppState.pantry = [];
    };
    const first = await saveData();
    const afterFirst = AppState.pantry.length;
    window.firebase.runTransaction = transact;
    const second = await saveData();
    return { first, afterFirst, second, cloud: window.syncCloud.pantry, local: AppState.pantry };
  });
  expect(result.first).toBe(true); expect(result.afterFirst).toBe(0);
  expect(result.second).toBe(true); expect(result.cloud).toEqual([]); expect(result.local).toEqual([]);
});

test('a delayed read cannot apply the previous account pantry after switching accounts', async ({ page }) => {
  const result = await page.evaluate(async () => {
    window.firebase.getDoc = async () => {
      AppState.currentUser = { uid: 'next-account' };
      window.syncCloud.pantry[0].quantity = 0.25;
      return window.syncSnapshot();
    };
    const loaded = await loadFromFirestore();
    return { loaded, quantity: AppState.pantry[0].quantity };
  });
  expect(result.loaded).toBe('error'); expect(result.quantity).toBe(1);
});

test('legacy timestamp-free rows permit genuine local stock edits and multiple additions', async ({ page }) => {
  const result = await page.evaluate(async () => {
    delete window.syncCloud.pantry[0].updatedAt;
    await loadFromFirestore();
    AppState.pantry[0].quantity = 2;
    stampUpdated(AppState.pantry[0]);
    AppState.pantry.push({ id: 'local-flour', name: 'Flour', quantity: 3 });
    window.syncCloud.pantry.push({ id: 'chat-rice', name: 'Rice', quantity: 4 });
    const saved = await saveData();
    return { saved, rows: window.syncCloud.pantry };
  });
  expect(result.saved).toBe(true);
  expect(result.rows).toHaveLength(3);
  expect(result.rows.find(row => row.id === 'sync-lot').quantity).toBe(2);
  expect(result.rows.find(row => row.id === 'local-flour').quantity).toBe(3);
  expect(result.rows.find(row => row.id === 'chat-rice').quantity).toBe(4);
});

test('remote notes and local stock edit merge in the opposite write order', async ({ page }) => {
  const result = await page.evaluate(async () => {
    AppState.pantry[0].quantity = 2;
    stampUpdated(AppState.pantry[0]);
    window.syncCloud.pantry[0].notes = 'Chat note';
    const saved = await saveData();
    return { saved, row: window.syncCloud.pantry[0] };
  });
  expect(result.saved).toBe(true); expect(result.row).toMatchObject({ quantity: 2, notes: 'Chat note' });
});

test('same-version remote tombstone deletes only pantry and explicit restore clears its observed marker', async ({ page }) => {
  const result = await page.evaluate(async lot => {
    window.syncCloud.pantry = [];
    window.syncCloud.deletions = { pantry: { 'sync-lot': '2026-12-01T12:00:00.000Z' }, recipes: { other: '2026-12-01T12:00:00.000Z' } };
    const removed = await saveData();
    const afterDelete = AppState.pantry.length;
    // Existing explicit import/restore intent clears a confirmed tombstone. Its
    // historical row timestamp need not be fabricated to outrank the marker.
    AppState.pantry = [lot];
    delete AppState.deletions.pantry['sync-lot'];
    const restored = await saveData();
    return { removed, afterDelete, restored, rows: window.syncCloud.pantry, deletions: window.syncCloud.deletions };
  }, lot);
  expect(result.removed).toBe(true); expect(result.afterDelete).toBe(0);
  expect(result.restored).toBe(true); expect(result.rows).toHaveLength(1);
  expect(result.deletions.pantry['sync-lot']).toBeUndefined();
});

test('remote undo stock snapshot and immutable consumption fact survive a stale save', async ({ page }) => {
  const result = await page.evaluate(async () => {
    window.syncCloud.pantry[0].quantity = 1.5; // server accepted undo is a normal new cloud version
    window.syncCloud.version++;
    window.syncCloud.mealConsumptions = [{ id: 'mc_sync', cookedMealId: 'cm_sync', recipeId: null,
      mealName: 'Dinner', portionsConsumed: 1, consumedAt: '2026-12-01T12:00:00.000Z' }];
    AppState.nutritionGoals.calories = 2101;
    const saved = await saveData();
    return { saved, quantity: window.syncCloud.pantry[0].quantity, facts: window.syncCloud.mealConsumptions,
      calories: window.syncCloud.nutritionGoals.calories };
  });
  expect(result.saved).toBe(true); expect(result.quantity).toBe(1.5);
  expect(result.facts).toHaveLength(1); expect(result.facts[0].portionsConsumed).toBe(1);
  expect(result.calories).toBe(2101);
});

test('unknown-baseline conflict can be resolved by comparing and editing the existing lot', async ({ page }) => {
  const result = await page.evaluate(async () => {
    AppState.currentUser = { uid: 'restart-account' };
    window.syncCloud.pantry[0].quantity = 0.5;
    AppState.pantry[0].quantity = 2;
    const first = await saveData();
    const keptSaved = window.syncCloud.pantry[0].quantity;
    // Explicit choice in the conflict banner: use this device's copy.
    document.querySelector('#sync-conflict-banner button[data-id="sync-lot"]').click();
    await new Promise(resolve => setTimeout(resolve, 50));
    await saveData();
    return { first, keptSaved, row: window.syncCloud.pantry[0], parked: loadPantryConflicts() };
  });
  expect(result.first).toBe(true); expect(result.keptSaved).toBe(0.5);
  expect(result.row.quantity).toBe(2); expect(result.parked).toHaveLength(0);
});

test('routine cached sign-in ignores timestamp-only differences and syncs a local addition', async ({ page }) => {
  const result = await page.evaluate(async () => {
    AppState.currentUser = { uid: 'pristine-restart-account' };
    AppState.cloudReady = false;
    AppState.pantry[0].updatedAt = '2099-01-01T00:00:00.000Z';
    AppState.pantry.push({ id: 'offline-addition', name: 'Flour', quantity: 2 });
    saveToLocalStorage();
    await loadUserData();
    return { ready: AppState.cloudReady, rows: window.syncCloud.pantry, writes: window.syncWrites };
  });
  expect(result.ready).toBe(true); expect(result.writes).toBeGreaterThan(0);
  expect(result.rows.find(row => row.id === 'sync-lot').quantity).toBe(1);
  expect(result.rows.find(row => row.id === 'offline-addition').quantity).toBe(2);
});

test('overlapping saves cannot regress the last accepted cloud version', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const transact = window.firebase.runTransaction;
    let releaseFirst, firstCommitted;
    const committed = new Promise(resolve => { firstCommitted = resolve; });
    const release = new Promise(resolve => { releaseFirst = resolve; });
    let calls = 0;
    window.firebase.runTransaction = async (db, callback) => {
      const call = ++calls;
      await transact(db, callback);
      if (call === 1) { firstCommitted(); await release; }
    };
    const first = saveData();
    await committed;
    AppState.pantry[0].notes = 'Second save';
    const second = await saveData();
    releaseFirst();
    const firstResult = await first;
    return { first: firstResult, second, version: AppState.dataVersion, cloudVersion: window.syncCloud.version,
      notes: AppState.pantry[0].notes };
  });
  expect(result.first).toBe(true); expect(result.second).toBe(true);
  expect(result.version).toBe(result.cloudVersion); expect(result.notes).toBe('Second save');
});

test('timestamp-only restore survives an older remote duplicate and retained tombstone', async ({ page }) => {
  const result = await page.evaluate(async () => {
    window.syncCloud.deletions = { pantry: { 'sync-lot': '2026-12-01T12:00:00.000Z' } };
    AppState.pantry[0].updatedAt = '2026-12-02T12:00:00.000Z';
    const saved = await saveData();
    return { saved, cloud: window.syncCloud.pantry, local: AppState.pantry };
  });
  expect(result.saved).toBe(true); expect(result.cloud).toHaveLength(1); expect(result.local).toHaveLength(1);
  expect(result.cloud[0].updatedAt).toBe('2026-12-02T12:00:00.000Z');
});

test('restore racing an older remote copy and its deletion keeps the newer restoration, cloud and device', async ({ page }) => {
  const result = await page.evaluate(async () => {
    window.syncCloud.pantry[0].quantity = 0.5;
    window.syncCloud.deletions = { pantry: { 'sync-lot': '2026-12-01T12:00:00.000Z' } };
    AppState.pantry[0].updatedAt = '2026-12-02T12:00:00.000Z';
    const saved = await saveData();
    return { saved, parked: loadPantryConflicts(), cloud: window.syncCloud.pantry, local: AppState.pantry };
  });
  // D-106: the restore (12-02) is newer than both the deletion (12-01) and the deleted copy (11-27).
  expect(result.saved).toBe(true);
  expect(result.parked).toEqual([]);
  expect(result.cloud).toHaveLength(1);
  expect(result.cloud[0]).toMatchObject({ quantity: 1, updatedAt: '2026-12-02T12:00:00.000Z' });
  expect(result.local[0]).toMatchObject({ quantity: 1, updatedAt: '2026-12-02T12:00:00.000Z' });
});

for (const [field, value] of [['stockLevel', 'empty'], ['staple', true], ['dateMode', 'expiry'],
  ['printedDateKind', 'best-before'], ['foodType', 'raw-meat'], ['unit', 'g'], ['historyPurchaseDate', '2026-11-26']]) {
  test(`concurrent ${field} and remote stock changes are one conflict group`, async ({ page }) => {
    const result = await page.evaluate(async ({ field, value }) => {
      AppState.pantry[0][field] = value;
      window.syncCloud.pantry[0].quantity = 0.5;
      await saveData();
      const parked = loadPantryConflicts();
      return { parkedValue: parked[0] && parked[0].phone[field], parked: parked.length,
        cloudValue: window.syncCloud.pantry[0][field], quantity: window.syncCloud.pantry[0].quantity };
    }, { field, value });
    expect(result.parked).toBe(1); expect(result.parkedValue).toBe(value);
    expect(result.cloudValue).not.toBe(value); expect(result.quantity).toBe(0.5);
  });
}

test('late local stock edit is retained for the next save instead of consumed by commit completion', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const transact = window.firebase.runTransaction;
    window.firebase.runTransaction = async (db, callback) => {
      await transact(db, callback);
      AppState.pantry[0].quantity = 2;
      stampUpdated(AppState.pantry[0]);
    };
    const first = await saveData();
    const pending = { local: AppState.pantry[0].quantity, cloud: window.syncCloud.pantry[0].quantity, status: AppState.syncStatus };
    window.firebase.runTransaction = transact;
    const second = await saveData();
    return { first, second, pending, cloud: window.syncCloud.pantry[0].quantity };
  });
  expect(result.first).toBe(true); expect(result.second).toBe(true);
  expect(result.pending).toEqual({ local: 2, cloud: 1, status: 'local' }); expect(result.cloud).toBe(2);
});

test('stale account realtime listener cannot apply its pantry to the new account', async ({ page }) => {
  const result = await page.evaluate(() => {
    setupRealtimeListeners();
    AppState.currentUser = { uid: 'another-account' };
    window.syncCloud.version++;
    window.syncCloud.pantry[0].quantity = 0.25;
    window.syncReceive(window.syncSnapshot());
    return AppState.pantry[0].quantity;
  });
  expect(result).toBe(1);
});

test('preserved history timestamp does not let bridge undo overwrite merged app metadata', async ({ page }) => {
  const { before, after, live } = await page.evaluate(async () => {
    const before = JSON.parse(JSON.stringify(window.syncCloud.pantry[0]));
    window.syncCloud.version++;
    Object.assign(window.syncCloud.pantry[0], { quantity: 0.5, historyAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' });
    const after = JSON.parse(JSON.stringify(window.syncCloud.pantry[0]));
    AppState.pantry[0].notes = 'App note'; stampUpdated(AppState.pantry[0]);
    if (!await saveData()) throw new Error('save failed');
    return { before, after, live: window.syncCloud.pantry[0] };
  });
  const { planUndo } = await importAcceptedBridge('requests');
  const snapshot = row => ({ pantry: [row], cookedMeals: [], mealConsumptions: [], deletions: {} });
  const record = { tool: 'consume_stock', expireAt: '2026-12-30T12:00:00.000Z', revisionBefore: 10, revisionAfter: 11,
    before: snapshot(before), after: snapshot(after), added: {} };
  expect(() => planUndo(record, snapshot(after), 'synthetic-request', Date.parse('2026-12-02T12:00:00Z'))).not.toThrow();
  expect(() => planUndo(record, snapshot(live), 'synthetic-request', Date.parse('2026-12-02T12:00:00Z'))).toThrow('changed after request');
});

test('a cache edit made during cloud read survives the next unrelated save', async ({ page }) => {
  const result = await page.evaluate(async () => {
    saveToLocalStorage();
    window.firebase.getDoc = async () => {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEY));
      cached.pantry[0].quantity = 2;
      cached.pantry[0].updatedAt = '2026-12-02T12:00:00.000Z';
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cached)); // another tab saves during getDoc
      return window.syncSnapshot();
    };
    await loadUserData();
    AppState.nutritionGoals.calories = 2101;
    const saved = await saveData();
    return { saved, memory: AppState.pantry[0].quantity, cache: JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry[0].quantity,
      cloud: window.syncCloud.pantry[0].quantity };
  });
  expect(result).toEqual({ saved: true, memory: 2, cache: 2, cloud: 2 });
});

test('an offline deletion stays deleted when reconnect loads cloud', async ({ page }) => {
  const result = await page.evaluate(async () => {
    snapshotIdBaseline();
    AppState.isOnline = false;
    AppState.pantry = [];
    await saveData();
    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY));
    await loadUserData();
    await saveData();
    return { memory: AppState.pantry, cache: persisted.pantry, tombstone: persisted.deletions.pantry['sync-lot'],
      cloud: window.syncCloud.pantry };
  });
  expect(result.memory).toEqual([]); expect(result.cache).toEqual([]); expect(result.cloud).toEqual([]);
  expect(result.tombstone).toBe('2026-12-02T12:00:00.000Z');
});

test('competing latest-cache and late-memory edits remain separate through load failure and retry', async ({ page }) => {
  const result = await page.evaluate(async () => {
    saveToLocalStorage();
    window.firebase.getDoc = async () => {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEY));
      cached.pantry[0].quantity = 2;
      cached.pantry[0].updatedAt = '2026-12-02T12:00:00.000Z';
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
      AppState.pantry[0].quantity = 3; // a separate user action while cloud read awaits
      return window.syncSnapshot();
    };
    await loadUserData();
    const saved = await saveData();
    return { saved, memory: AppState.pantry[0].quantity, cache: JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry[0].quantity,
      cloud: window.syncCloud.pantry[0].quantity, writes: window.syncWrites, text: document.body.textContent };
  });
  expect(result.saved).toBe(false); expect(result.memory).toBe(3); expect(result.cache).toBe(2);
  expect(result.cloud).toBe(1); expect(result.writes).toBe(0); expect(result.text).toContain('Pantry sync conflict');
});

test('offline deletion survives a browser restart before reconnection', async ({ page }) => {
  await page.evaluate(async () => {
    snapshotIdBaseline();
    AppState.isOnline = false;
    AppState.pantry = [];
    await saveData();
  });
  await page.reload();
  await page.waitForFunction(() => typeof loadUserData === 'function');
  const result = await page.evaluate(async lot => {
    let cloud = { version: 10, pantry: [lot], recipes: [], cookedMeals: [], mealConsumptions: [], deletions: {} };
    const snapshot = () => ({ exists: () => true, data: () => JSON.parse(JSON.stringify(cloud)) });
    window.firebase = { db: {}, doc: () => ({}), collection: () => ({}), getDoc: async () => snapshot(),
      getDocs: async () => ({ forEach() {} }), runTransaction: async (_db, callback) => callback({ get: async () => snapshot(),
        set: (_ref, payload) => { cloud = JSON.parse(JSON.stringify(payload)); } }) };
    AppState.currentUser = { uid: 'synthetic-pantry-sync' };
    AppState.cloudReady = false;
    await loadUserData();
    await saveData();
    return { memory: AppState.pantry, cache: JSON.parse(localStorage.getItem(STORAGE_KEY)), cloud };
  }, lot);
  expect(result.memory).toEqual([]); expect(result.cache.pantry).toEqual([]); expect(result.cloud.pantry).toEqual([]);
  expect(result.cache.deletions.pantry['sync-lot']).toBe('2026-12-02T12:00:00.000Z');
});

test('latest-cache stock and disjoint late-memory metadata survive the same cloud read', async ({ page }) => {
  const result = await page.evaluate(async () => {
    saveToLocalStorage();
    window.firebase.getDoc = async () => {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEY));
      cached.pantry[0].quantity = 2;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
      AppState.pantry[0].notes = 'Late in-memory note';
      return window.syncSnapshot();
    };
    await loadUserData();
    const saved = await saveData();
    return { saved, memory: AppState.pantry[0], cache: JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry[0], cloud: window.syncCloud.pantry[0] };
  });
  expect(result.saved).toBe(true);
  for (const row of [result.memory, result.cache, result.cloud]) expect(row).toMatchObject({ quantity: 2, notes: 'Late in-memory note' });
});

test('offline persistence keeps the aggregate mass-delete guard conservative', async ({ page }) => {
  const result = await page.evaluate(async () => {
    AppState.isOnline = false;
    for (let i = 0; i < 5; i++) AppState.pantry.push({ id: 'guard-' + i, name: 'Guard ' + i });
    await saveData();
    snapshotIdBaseline();
    AppState.pantry = [];
    await saveData();
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  });
  expect(result.pantry).toHaveLength(6); expect(result.deletions.pantry).toEqual({});
});

for (const outcome of ['empty', 'error']) {
  test(`${outcome} cloud read cannot replace conflicting late memory from latest cache`, async ({ page }) => {
    const result = await page.evaluate(async outcome => {
      saveToLocalStorage();
      AppState.cloudReady = false;
      let attempted, reads = 0;
      window.firebase.getDoc = async () => {
        if (++reads > 1) return { exists: () => false }; // profile reads do not repeat the racing user edits
        const cached = JSON.parse(localStorage.getItem(STORAGE_KEY));
        cached.pantry[0].quantity = 2;
        cached.pantry[0].updatedAt = '2026-12-02T12:00:00.000Z';
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
        AppState.pantry[0].quantity = 3;
        attempted = await saveData(); // local conflict is refused before the cloud read returns
        if (outcome === 'error') throw new Error('Synthetic read failure');
        return { exists: () => false };
      };
      await loadUserData();
      const retried = await saveData();
      return { attempted, retried, memory: AppState.pantry[0].quantity,
        cache: JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry[0].quantity,
        cloud: window.syncCloud.pantry[0].quantity, writes: window.syncWrites, ready: AppState.cloudReady,
        text: document.body.textContent };
    }, outcome);
    expect(result.attempted).toBe(false); expect(result.retried).toBe(false);
    expect(result.memory).toBe(3); expect(result.cache).toBe(2); expect(result.cloud).toBe(1);
    expect(result.writes).toBe(0); expect(result.ready).toBe(false); expect(result.text).toContain('Pantry sync conflict');
  });
}

test('outer delayed load cannot replace pantry or readiness after switching accounts', async ({ page }) => {
  const result = await page.evaluate(async () => {
    saveToLocalStorage();
    AppState.cloudReady = false;
    let reads = 0;
    window.firebase.getDoc = async () => {
      if (++reads > 1) return { exists: () => false };
      AppState.currentUser = { uid: 'new-pending-account' };
      AppState.cloudReady = false;
      AppState.dataVersion = 42;
      AppState.pantry = [{ id: 'new-account-lot', name: 'Rice', quantity: 7 }];
      return window.syncSnapshot();
    };
    await loadUserData();
    return { uid: AppState.currentUser.uid, pantry: AppState.pantry, ready: AppState.cloudReady,
      version: AppState.dataVersion, writes: window.syncWrites, cachedId: JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry[0].id };
  });
  expect(result.uid).toBe('new-pending-account'); expect(result.ready).toBe(false); expect(result.writes).toBe(0);
  expect(result.version).toBe(42);
  expect(result.pantry).toEqual([{ id: 'new-account-lot', name: 'Rice', quantity: 7 }]);
  expect(result.cachedId).toBe('sync-lot');
});

for (const outcome of ['empty', 'error']) {
  test(`${outcome} cloud outcome retains disjoint latest-cache stock and late-memory notes`, async ({ page }) => {
    const result = await page.evaluate(async outcome => {
      saveToLocalStorage();
      AppState.cloudReady = false;
      let reads = 0;
      window.firebase.getDoc = async () => {
        if (++reads > 1) return { exists: () => false };
        const cached = JSON.parse(localStorage.getItem(STORAGE_KEY));
        cached.pantry[0].quantity = 2;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
        AppState.pantry[0].notes = 'Late note';
        if (outcome === 'error') throw new Error('Synthetic read failure');
        window.syncCloud = { version: 0, pantry: [], recipes: [], cookedMeals: [], mealConsumptions: [], deletions: {} };
        return { exists: () => false };
      };
      await loadUserData();
      if (outcome === 'error') await saveData(); // retain late memory locally; read guard still forbids cloud writes
      return { memory: AppState.pantry[0], cache: JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry[0],
        cloud: window.syncCloud.pantry[0], writes: window.syncWrites, ready: AppState.cloudReady };
    }, outcome);
    expect(result.memory).toMatchObject({ quantity: 2, notes: 'Late note' });
    expect(result.cache).toMatchObject({ quantity: 2, notes: 'Late note' });
    if (outcome === 'empty') {
      expect(result.cloud).toMatchObject({ quantity: 2, notes: 'Late note' });
      expect(result.writes).toBe(1); expect(result.ready).toBe(true);
    } else {
      expect(result.cloud.quantity).toBe(1); expect(result.writes).toBe(0); expect(result.ready).toBe(false);
    }
  });
}

test('unavailable cloud SDK still accepts the newest cache before fallback and local save', async ({ page }) => {
  const result = await page.evaluate(async () => {
    saveToLocalStorage();
    const cached = JSON.parse(localStorage.getItem(STORAGE_KEY));
    cached.pantry[0].quantity = 2;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
    window.firebase = undefined;
    AppState.cloudReady = false;
    await loadUserData();
    await saveData();
    return { memory: AppState.pantry[0].quantity, cache: JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry[0].quantity,
      cloud: window.syncCloud.pantry[0].quantity, writes: window.syncWrites, ready: AppState.cloudReady };
  });
  expect(result).toEqual({ memory: 2, cache: 2, cloud: 1, writes: 0, ready: false });
});

test('a switch during the later photo await cannot enable the new account cloud writes', async ({ page }) => {
  const result = await page.evaluate(async () => {
    saveToLocalStorage();
    AppState.cloudReady = false;
    window.firebase.getDocs = async () => {
      AppState.currentUser = { uid: 'new-photo-await-account' };
      AppState.cloudReady = false;
      AppState.dataVersion = 42;
      AppState.pantry = [{ id: 'new-photo-account-lot', name: 'Rice', quantity: 7 }];
      return { forEach() {} };
    };
    await loadUserData();
    return { uid: AppState.currentUser.uid, pantry: AppState.pantry, version: AppState.dataVersion,
      ready: AppState.cloudReady, writes: window.syncWrites };
  });
  expect(result).toEqual({ uid: 'new-photo-await-account', pantry: [{ id: 'new-photo-account-lot', name: 'Rice', quantity: 7 }],
    version: 42, ready: false, writes: 0 });
});

for (const id of ['constructor', 'toString', '__proto__']) {
  test(`prototype-named pantry ID ${id} survives ordinary save and explicit delete/restore`, async ({ page }) => {
    const result = await page.evaluate(async ({ id, lot }) => {
      window.syncCloud.pantry = [{ ...lot, id }, { ...lot, id: 'ordinary-control' }];
      await loadFromFirestore();
      snapshotIdBaseline();
      const saved = await saveData();
      const initially = window.syncCloud.pantry.map(row => row.id);
      AppState.pantry = AppState.pantry.filter(row => row.id !== id);
      const deleted = await saveData();
      const afterDelete = window.syncCloud.pantry.map(row => row.id);
      const marker = Object.hasOwn(window.syncCloud.deletions.pantry, id) ? window.syncCloud.deletions.pantry[id] : null;
      AppState.pantry.push({ ...lot, id });
      clearTombstone('pantry', id); // existing explicit restore intent; retains historical row metadata
      const restored = await saveData();
      return { saved, initially, deleted, afterDelete, marker, restored, final: window.syncCloud.pantry.map(row => row.id) };
    }, { id, lot });
    expect(result.saved).toBe(true); expect(result.initially).toEqual([id, 'ordinary-control']);
    expect(result.deleted).toBe(true); expect(result.afterDelete).toEqual(['ordinary-control']);
    expect(result.marker).toBe('2026-12-02T12:00:00.000Z');
    expect(result.restored).toBe(true); expect(result.final).toEqual(['ordinary-control', id]);
  });
}

for (const oldOutcome of ['existing', 'empty']) {
  test(`obsolete ${oldOutcome} read cannot replace a newer accepted realtime baseline`, async ({ page }) => {
    const result = await page.evaluate(async oldOutcome => {
      saveToLocalStorage();
      setupRealtimeListeners();
      const old = JSON.parse(JSON.stringify(window.syncCloud));
      let releaseRead, reads = 0;
      const reply = new Promise(resolve => { releaseRead = resolve; });
      window.firebase.getDoc = async () => ++reads === 1 ? reply : { exists: () => false };
      const loading = loadUserData(); // actual pending getDoc began against accepted version 10
      window.syncCloud.version = 12;
      Object.assign(window.syncCloud.pantry[0], { quantity: 0.5, storage: 'fridge', fridgeDaysUsed: 1,
        fridgeSince: '2026-12-01', thawMethod: 'cold-water', historyAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-01T12:00:00.000Z' });
      window.syncReceive(window.syncSnapshot()); // actual listener accepts and persists version 12 first
      releaseRead(oldOutcome === 'empty' ? { exists: () => false } : { exists: () => true, data: () => old });
      await loading;
      const beforeSave = { version: AppState.dataVersion, row: JSON.parse(JSON.stringify(AppState.pantry[0])), writes: window.syncWrites };
      AppState.nutritionGoals.calories = 2101;
      const saved = await saveData();
      return { beforeSave, saved, row: window.syncCloud.pantry[0], version: AppState.dataVersion };
    }, oldOutcome);
    expect(result.beforeSave.version).toBe(12); expect(result.beforeSave.writes).toBe(0);
    for (const row of [result.beforeSave.row, result.row]) expect(row).toMatchObject({ quantity: 0.5,
      storage: 'fridge', fridgeDaysUsed: 1, thawMethod: 'cold-water' });
    expect(result.saved).toBe(true); expect(result.version).toBe(13);
  });
}

test('saveData and reconnect write nothing while the first cloud read is pending', async ({ page }) => {
  const pending = await page.evaluate(async () => {
    // A returning device: cached data exists, and another device added records since.
    saveToLocalStorage();
    window.syncCloud.version++;
    window.syncCloud.pantry.push({ id: 'cloud-only-rice', name: 'Rice', quantity: 4, unit: 'kg' });
    window.syncCloud.recipes = [{ id: 'cloud-only-recipe', name: 'Synthetic soup', ingredients: [] }];
    const before = JSON.stringify(window.syncCloud);

    let release;
    const held = new Promise(resolve => { release = resolve; });
    window.releaseRead = release;
    window.heldReads = 0;
    window.writeAttempts = { transaction: 0, setDoc: 0 };
    window.firebase.getDoc = async () => { window.heldReads++; await held; return window.syncSnapshot(); };
    const transact = window.firebase.runTransaction;
    window.firebase.runTransaction = (db, callback) => { window.writeAttempts.transaction++; return transact(db, callback); };
    window.firebase.setDoc = async () => { window.writeAttempts.setDoc++; };

    AppState.cloudReady = false;
    window.firstLoad = loadUserData(); // not awaited: the read stays unresolved
    AppState.pantry.push({ id: 'loading-flour', name: 'Flour', quantity: 3, unit: 'kg' });
    const saved = await saveData();
    const readsBeforeOnline = window.heldReads;
    window.dispatchEvent(new Event('online'));
    await new Promise(resolve => setTimeout(resolve, 50));
    return { saved, readsBeforeOnline, readsAfterOnline: window.heldReads, ready: AppState.cloudReady,
      attempts: window.writeAttempts, writes: window.syncWrites, cloudUnchanged: JSON.stringify(window.syncCloud) === before,
      cached: JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry.map(row => row.id) };
  });
  expect(pending.readsBeforeOnline).toBe(1);
  expect(pending.readsAfterOnline).toBeGreaterThan(1); // the reconnect handler ran and chose to read
  expect(pending.attempts).toEqual({ transaction: 0, setDoc: 0 });
  expect(pending.saved).toBe(false);
  expect(pending.ready).toBe(false);
  expect(pending.writes).toBe(0);
  expect(pending.cloudUnchanged).toBe(true);
  expect(pending.cached).toContain('loading-flour');

  await page.evaluate(async () => { window.releaseRead(); await window.firstLoad; });
  await expect.poll(() => page.evaluate(() => window.syncCloud.pantry.map(row => row.id).sort()))
    .toEqual(['cloud-only-rice', 'loading-flour', 'sync-lot']);
  const cloud = await page.evaluate(() => window.syncCloud);
  expect(cloud.recipes.map(row => row.id)).toEqual(['cloud-only-recipe']);
  expect(cloud.pantry.find(row => row.id === 'loading-flour').quantity).toBe(3);
  expect(cloud.pantry.find(row => row.id === 'cloud-only-rice').quantity).toBe(4);
});

// AP-MP-20261226-158: lists with no tombstones are merged against the last cloud copy seen.
async function loadSharedLists(page) {
  await page.evaluate(async () => {
    Object.assign(window.syncCloud, {
      plannedBatches: [{ id: 'old-batch', recipeId: 'r1', servings: 2, addedAt: null }],
      cookHistory: [{ recipeId: 'r1', recipeName: 'Old Cook', date: '2026-11-30T12:00:00.000Z', servings: 2 }],
      myStores: ['Old Store', 'Kept Store'],
      ingredientPrices: { Egg: { unit: 'pc', prices: { 'Old Store': 9 } } } });
    if (await loadFromFirestore() !== 'loaded') throw new Error('shared lists not read');
    window.addElsewhere = () => {
      const cloud = window.syncCloud;
      cloud.version++;
      cloud.plannedBatches.push({ id: 'b-batch', recipeId: 'r2', servings: 4, addedAt: null });
      cloud.cookHistory.unshift({ recipeId: 'r2', recipeName: 'b-cook', date: '2026-12-02T10:00:00.000Z', servings: 4 });
      cloud.myStores.push('Remote Store');
      cloud.ingredientPrices.Rice = { unit: 'kg', prices: { 'Remote Store': 60 } };
      cloud.ingredientPrices.Egg.prices['Remote Store'] = 10;
    };
    window.listState = source => ({ batches: source.plannedBatches.map(row => row.id).sort(),
      cooks: source.cookHistory.map(row => row.recipeName), stores: [...source.myStores].sort(),
      prices: source.ingredientPrices });
    window.bothListStates = () => [listState(window.syncCloud), listState(AppState)];
  });
}

test('stale save keeps batches, cook history, stores and prices added on another device', async ({ page }) => {
  await loadSharedLists(page);
  const result = await page.evaluate(async () => {
    window.addElsewhere();
    AppState.plannedBatches.push({ id: 'a-batch', recipeId: 'r3', servings: 1, addedAt: null });
    AppState.cookHistory.unshift({ recipeId: 'r3', recipeName: 'a-cook', date: '2026-12-02T11:00:00.000Z', servings: 1 });
    AppState.myStores.push('Local Store');
    AppState.ingredientPrices.Egg.prices['Old Store'] = 11;
    const saved = await saveData();
    return { saved, states: window.bothListStates() };
  });
  expect(result.saved).toBe(true);
  for (const state of result.states) expect(state).toEqual({ batches: ['a-batch', 'b-batch', 'old-batch'],
    cooks: ['a-cook', 'b-cook', 'Old Cook'], stores: ['Kept Store', 'Local Store', 'Old Store', 'Remote Store'],
    prices: { Egg: { unit: 'pc', prices: { 'Old Store': 11, 'Remote Store': 10 } }, Rice: { unit: 'kg', prices: { 'Remote Store': 60 } } } });
});

test('stale save does not resurrect a batch or store removed on the saving device', async ({ page }) => {
  await loadSharedLists(page);
  const result = await page.evaluate(async () => {
    window.addElsewhere();
    removePlannedBatch('old-batch');
    removeMyStore('Old Store'); // both save through saveData()
    await saveData();
    return window.bothListStates();
  });
  for (const state of result) expect(state).toMatchObject({ batches: ['b-batch'], stores: ['Kept Store', 'Remote Store'] });
});

test('stale save does not resurrect a batch or store removed on the other device', async ({ page }) => {
  await loadSharedLists(page);
  const result = await page.evaluate(async () => {
    window.syncCloud.version++;
    window.syncCloud.plannedBatches = [];
    window.syncCloud.myStores = ['Kept Store'];
    AppState.plannedBatches.push({ id: 'a-batch', recipeId: 'r3', servings: 1, addedAt: null });
    AppState.myStores.push('Local Store');
    await saveData();
    return window.bothListStates();
  });
  for (const state of result) expect(state).toMatchObject({ batches: ['a-batch'], stores: ['Kept Store', 'Local Store'] });
});

test('a removal made while this device\'s own save is in flight stays removed', async ({ page }) => {
  await loadSharedLists(page);
  const result = await page.evaluate(async () => {
    const transact = window.firebase.runTransaction;
    let queue = Promise.resolve();
    window.firebase.runTransaction = (db, callback) => (queue = queue.then(() => transact(db, callback)));
    AppState.plannedBatches.push({ id: 'quick-batch', recipeId: 'r3', servings: 1, addedAt: null });
    const first = saveData();
    AppState.plannedBatches = AppState.plannedBatches.filter(row => row.id !== 'quick-batch');
    const second = saveData();
    await Promise.all([first, second]);
    return window.bothListStates();
  });
  for (const state of result) expect(state.batches).toEqual(['old-batch']);
});

test('cook history and stores edited while a stale save is in flight keep the other device\'s entries', async ({ page }) => {
  await loadSharedLists(page);
  const result = await page.evaluate(async () => {
    const transact = window.firebase.runTransaction;
    let calls = 0;
    window.firebase.runTransaction = (db, callback) =>
      ++calls === 2 ? Promise.reject(new Error('synthetic network error')) : transact(db, callback);
    window.addElsewhere();
    const first = saveData();
    AppState.myStores.push('Late');
    AppState.cookHistory.unshift({ recipeId: 'r3', recipeName: 'late-cook', date: '2026-12-02T11:00:00.000Z', servings: 1 });
    const saved = [await saveData(), await first];
    const afterFirst = window.listState(AppState);
    saved.push(await saveData()); // the retry runs at an equal version and skips the merge
    return { saved, afterFirst, states: window.bothListStates() };
  });
  expect(result.saved).toEqual([false, true, true]);
  for (const state of [result.afterFirst, ...result.states]) expect(state).toMatchObject({
    batches: ['b-batch', 'old-batch'], cooks: ['late-cook', 'b-cook', 'Old Cook'],
    stores: ['Kept Store', 'Late', 'Old Store', 'Remote Store'] });
});

test('removing a default store does not bring it back when another device adds one', async ({ page }) => {
  const stores = await page.evaluate(async () => {
    window.syncCloud.myStores = [];
    await loadFromFirestore();
    window.syncCloud.version++;
    window.syncCloud.myStores = ['Wet Market / Palengke', 'SM Supermarket', 'Puregold', 'Remote Store'];
    AppState.myStores = ['SM Supermarket', 'Puregold'];
    await saveData();
    return window.syncCloud.myStores;
  });
  expect([...stores].sort()).toEqual(['Puregold', 'Remote Store', 'SM Supermarket']);
});

test('one cook imported on two devices under two recipe names stays one, and pushes no other cook out', async ({ page }) => {
  await loadSharedLists(page);
  const result = await page.evaluate(async () => {
    const day = n => new Date(Date.UTC(2026, 6, 1) + n * 864e5).toISOString();
    const old = Array.from({ length: 99 }, (_, n) => ({ recipeId: 'h' + n, recipeName: 'Cook ' + n, date: day(n), servings: 1 })).reverse();
    window.syncCloud.cookHistory = old;
    await loadFromFirestore();
    const same = recipeName => ({ recipeId: 'dup', recipeName, date: day(120), servings: 2 });
    window.syncCloud.version++;
    window.syncCloud.cookHistory = [same('Name on A'), ...old];
    AppState.cookHistory = mergeCookHistory(AppState.cookHistory, [same('Name on B')]);
    await saveData();
    return [window.syncCloud, AppState].map(s => ({ n: s.cookHistory.length,
      dup: s.cookHistory.filter(h => h.recipeId === 'dup').map(h => h.recipeName), oldest: s.cookHistory.some(h => h.recipeId === 'h0') }));
  });
  for (const state of result) expect(state).toEqual({ n: 100, dup: ['Name on B'], oldest: true });
});

test('two different entries with one recipe and date both survive another device adding a cook', async ({ page }) => {
  await loadSharedLists(page);
  const result = await page.evaluate(async () => {
    const soup = servings => ({ recipeId: 'r', recipeName: 'Soup', date: '2026-07-20T10:00:00.000Z', servings });
    window.syncCloud.cookHistory = [soup(3), soup(1)];
    await loadFromFirestore();
    window.syncCloud.version++;
    window.syncCloud.cookHistory = [{ recipeId: 'x', recipeName: 'Other', date: '2026-07-21T10:00:00.000Z', servings: 2 }, soup(3), soup(1)];
    AppState.myStores = [...getMyStores(), 'Unrelated edit'];
    await saveData();
    return [window.syncCloud, AppState].map(s => s.cookHistory.map(h => h.recipeId + h.servings));
  });
  for (const state of result) expect(state).toEqual(['x2', 'r3', 'r1']);
});

test('a cook removed on another device stays removed when this device holds it under a new name', async ({ page }) => {
  await loadSharedLists(page);
  const result = await page.evaluate(async () => {
    const cook = (recipeId, recipeName, day) => ({ recipeId, recipeName, date: `2026-07-${day}T10:00:00.000Z`, servings: 3 });
    window.syncCloud.cookHistory = [cook('r', 'Soup', 20), cook('old', 'Old', 10)];
    await loadFromFirestore();
    window.syncCloud.version++;
    window.syncCloud.cookHistory = [cook('new', 'New', 21), cook('old', 'Old', 10)];
    AppState.cookHistory = [cook('r', 'Stew', 20), cook('old', 'Old', 10)];
    await saveData();
    return [window.syncCloud, AppState].map(s => s.cookHistory.map(h => h.recipeId));
  });
  for (const state of result) expect(state).toEqual(['new', 'old']);
});
