// TASK-121 safe release candidate: regressions for the performance work and the review
// rounds' fixes that were ported without the withdrawn P4 device-cache layout. The
// synthetic Firebase below drives the unchanged 0679ca8 auth callback, so the device
// copy stays the single untagged `mealPrepAppData` key throughout.
const { test, expect } = require('@playwright/test');

const A = 'account-a';
const B = 'account-b';

function installSyntheticFirebase() {
  for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) {
    localStorage.setItem(key, '1');
  }
  const snap = (data, fromCache = false) => ({
    exists: () => data != null,
    data: () => structuredClone(data),
    metadata: { fromCache, hasPendingWrites: false }
  });
  const control = window.household = {
    cloud: {}, reads: {}, writes: [], listeners: {}, snap, photos: async () => ({ forEach() {} }),
    receive(uid) { return this.listeners[uid].callback(snap(this.cloud[uid])); },
    // The 0679ca8 auth callback starts loadUserData() without awaiting it. Settle the
    // sign-in (read, union, any seed write) before a test continues.
    async auth(uid) {
      control.authCallback(uid && { uid, email: uid + '@example.invalid' });
      if (!uid) return;
      for (let i = 0; i < 400; i++) {
        await new Promise(resolve => setTimeout(resolve, 5));
        if (AppState.cloudReady && AppState.syncStatus !== 'saving' && control.listeners[uid]) break;
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };
  if (localStorage.getItem('blockFirebase')) return;
  window.firebase = {
    auth: {}, db: {}, doc: (_db, ...path) => path.join('/'), collection: () => ({}),
    onAuthStateChanged: (_auth, callback) => { control.authCallback = callback; },
    signOut: async () => control.auth(null),
    onSnapshot: (ref, options, callback) => {
      const uid = ref.split('/')[1];
      control.listeners[uid] = { callback: typeof options === 'function' ? options : callback };
      return () => { delete control.listeners[uid]; };
    },
    getDoc: ref => {
      const [collection, uid] = ref.split('/');
      return collection === 'users' && control.reads[uid] ? control.reads[uid]() : Promise.resolve(snap(control.cloud[uid]));
    },
    getDocs: () => control.photos(),
    runTransaction: async (_db, body) => {
      if (control.failNextWrite) {
        control.failNextWrite = false;
        throw new Error('Synthetic transient transaction failure');
      }
      let writtenUid;
      await body({
        get: async ref => snap(control.cloud[ref.split('/')[1]]),
        set: (ref, data) => {
          writtenUid = ref.split('/')[1];
          control.cloud[writtenUid] = structuredClone(data);
          control.writes.push({ uid: writtenUid, data: structuredClone(data) });
        }
      });
      await control.afterWrite?.(writtenUid);
    }
  };
}

async function openSyntheticApp(page) {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.addInitScript(installSyntheticFirebase);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof household.authCallback === 'function' || typeof householdBooted !== 'undefined' && householdBooted);
}

test.beforeEach(({ page }) => openSyntheticApp(page));

test('expiry date formatting follows a live time zone change', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Phoenix' });
  await page.reload();
  expect(await page.evaluate(() => formatShortDate('2026-12-07'))).toMatch(/Dec 7/);
  await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Tokyo' });
  expect(await page.evaluate(() => formatShortDate('2026-12-07'))).toMatch(/Dec 7/);
  await cdp.detach();
});

test('R1/F1 retry before a listener echo retains a transaction-merged recipe after a pantry conflict', async ({ page }) => {
  const outcome = await page.evaluate(async uid => {
    const lot = { id: 'lot', name: 'Carrot', category: 'Produce', storage: 'fridge', quantity: 1, updatedAt: '2026-12-06T00:00:00Z' };
    const h = window.household;
    h.cloud[uid] = { ...buildFirestorePayload(), version: 3, pantry: [lot] };
    await h.auth(uid);
    h.cloud[uid] = { ...h.cloud[uid], version: 4, pantry: [{ ...lot, quantity: 2 }],
      recipes: normalizeRecipes([{ id: 'remote', name: 'Remote soup' }]) };
    h.afterWrite = () => { AppState.pantry.find(row => row.id === 'lot').quantity = 3; };
    AppState.nutritionGoals.calories = 2111;
    const first = await saveData();
    const versionAfterConflict = AppState.dataVersion;
    const firstRecipes = h.cloud[uid].recipes.map(recipe => recipe.id);
    delete h.afterWrite;
    AppState.pantry.find(row => row.id === 'lot').quantity = 2; // resolve against the committed cloud lot
    const retry = await saveData();
    return { first, versionAfterConflict, firstRecipes, retry,
      finalRecipes: h.cloud[uid].recipes.map(recipe => recipe.id),
      liveRecipes: AppState.recipes.map(recipe => recipe.id),
      parked: loadPantryConflicts().map(entry => entry.phone.quantity) };
  }, A);
  // D-106: the conflicting lot is parked (device copy 3 kept), the rest of the save commits.
  expect(outcome).toEqual({ first: true, versionAfterConflict: 5, firstRecipes: ['remote'],
    retry: true, finalRecipes: ['remote'], liveRecipes: ['remote'], parked: [3] });
});

test('R1/F5 the first idle tick keeps a committed remote recipe and a late local edit across an early echo', async ({ page }) => {
  const result = await page.evaluate(async uid => {
    const h = window.household;
    h.cloud[uid] = { ...buildFirestorePayload(), version: 3 };
    await h.auth(uid);
    let lateEdit = true;
    h.afterWrite = written => {
      if (!lateEdit) return;
      lateEdit = false;
      AppState.nutritionGoals.protein = 172;
      h.receive(written); // confirmed echo before runTransaction() resolves
    };
    h.cloud[uid] = { ...h.cloud[uid], version: 4, recipes: normalizeRecipes([{ id: 'remote-recipe', name: 'Remote recipe' }]) };
    AppState.nutritionGoals.calories = 2111;
    await saveData();
    h.receive(uid);
    await autosaveChangedHousehold();
    const cloud = h.cloud[uid];
    const afterIdle = { ids: cloud.recipes.map(recipe => recipe.id), protein: cloud.nutritionGoals.protein,
      calories: cloud.nutritionGoals.calories, writes: h.writes.length };
    h.cloud[uid] = { ...cloud, recipes: normalizeRecipes([...cloud.recipes, { id: 'equal-version', name: 'Equal version' }]) };
    h.receive(uid);
    return { afterIdle, local: AppState.recipes.map(recipe => recipe.id) };
  }, A);
  expect(result).toEqual({ afterIdle: { ids: ['remote-recipe'], protein: 172, calories: 2111, writes: 2 },
    local: ['remote-recipe', 'equal-version'] });
});

test('F5 a transaction food merge refreshes freshness UI even when the early echo is deferred', async ({ page }) => {
  await page.evaluate(async uid => {
    const h = window.household;
    const lot = { id: 'freshness-lot', name: 'Carrot', category: 'Produce', storage: 'fridge',
      dateMode: 'expiry', expiryDate: todayISO(), updatedAt: '2026-12-06T00:00:00Z' };
    h.cloud[uid] = { ...buildFirestorePayload(), version: 1, pantry: [lot] };
    await h.auth(uid);
  }, A);
  const banner = page.locator('#freshness-alert-banner');
  await expect(banner).toContainText('1 expiring soon');
  await page.evaluate(async uid => {
    const h = window.household;
    h.cloud[uid] = { ...h.cloud[uid], version: 2, pantry: [{ ...h.cloud[uid].pantry[0], expiryDate: '2000-01-01' }] };
    h.afterWrite = written => h.receive(written);
    AppState.nutritionGoals.calories = 2101;
    await saveData();
  }, A);
  await expect(banner).toContainText('1 expired', { timeout: 1000 });
  await expect(page.locator('[data-tab="fridge"] .tab-badge')).toHaveClass(/tab-badge--expired/);
});

test('G5 a same-version confirmed pantry change refreshes expiry and is retained by the next save', async ({ page }) => {
  await page.evaluate(async uid => {
    const h = household;
    h.cloud[uid] = { ...buildFirestorePayload(), version: 3, pantry: [{
      id: 'lot', name: 'Carrot', category: 'Produce', storage: 'fridge', dateMode: 'expiry', expiryDate: todayISO()
    }] };
    await h.auth(uid);
  }, A);
  const banner = page.locator('#freshness-alert-banner');
  await expect(banner).toContainText('1 expiring soon');
  await page.evaluate(uid => {
    household.cloud[uid].pantry[0].expiryDate = '2000-01-01';
    return household.receive(uid);
  }, A);
  await expect(banner).toContainText('1 expired', { timeout: 1000 });
  await page.evaluate(async () => { AppState.nutritionGoals.protein++; await saveData(); });
  expect(await page.evaluate(uid => household.cloud[uid].pantry[0].expiryDate, A)).toBe('2000-01-01');
});

test('H6 a conflicting pantry save refreshes unrelated committed expiry at mobile width', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(async uid => {
    household.cloud[uid] = { ...buildFirestorePayload(), version: 1, pantry: [
      { id: 'conflicting', name: 'Carrot', category: 'Produce', storage: 'fridge', quantity: 1,
        dateMode: 'expiry', expiryDate: '2099-01-01' },
      { id: 'unrelated', name: 'Kale', category: 'Produce', storage: 'fridge',
        dateMode: 'expiry', expiryDate: todayISO() }
    ] };
    await household.auth(uid);
  }, A);
  const banner = page.locator('#freshness-alert-banner');
  await expect(banner).toContainText('1 expiring soon');
  expect(await page.evaluate(async uid => {
    const cloud = household.cloud[uid];
    cloud.version++;
    cloud.pantry[0].quantity = 2;
    cloud.pantry[1].expiryDate = '2000-01-01';
    AppState.pantry.find(row => row.id === 'conflicting').quantity = 3;
    const saved = await saveData();
    return { saved, shown: AppState.pantry.find(row => row.id === 'conflicting').quantity,
      committed: household.cloud[uid].pantry[0].quantity, parked: loadPantryConflicts().map(entry => entry.phone.quantity) };
  }, A)).toEqual({ saved: true, shown: 2, committed: 2, parked: [3] }); // D-106: device copy parked, not lost
  await expect(banner).toContainText('1 expired', { timeout: 1000 });
  await expect(page.locator('[data-tab="fridge"] .tab-badge')).toHaveClass(/tab-badge--expired/);
});

test('H6b a lot another device adds is shown while this device has a pantry conflict', async ({ page }) => {
  await page.evaluate(async uid => {
    household.cloud[uid] = { ...buildFirestorePayload(), version: 1, pantry: [
      { id: 'conflicting', name: 'Carrot', category: 'Produce', storage: 'fridge', quantity: 1,
        dateMode: 'expiry', expiryDate: '2099-01-01' }] };
    await household.auth(uid);
  }, A);
  const result = await page.evaluate(async uid => {
    const cloud = household.cloud[uid];
    cloud.version++;
    cloud.pantry[0].quantity = 2;
    cloud.pantry.push({ id: 'newcomer', name: 'Chicken', category: 'Meat', storage: 'fridge', quantity: 1,
      dateMode: 'expiry', expiryDate: '2000-01-01', updatedAt: new Date().toISOString() });
    AppState.pantry.find(row => row.id === 'conflicting').quantity = 3;
    const saved = await saveData();
    await household.receive(uid); // the realtime listener then delivers the committed doc too
    return { saved, lots: AppState.pantry.map(row => row.id).filter(id => id === 'conflicting' || id === 'newcomer'),
      shown: AppState.pantry.find(row => row.id === 'conflicting').quantity,
      parked: loadPantryConflicts().map(entry => entry.phone.quantity),
      expired: collectAttentionItems().expired.length };
  }, A);
  // D-106: saved copy shown, device copy parked for a choice, the newcomer still arrives.
  expect(result).toEqual({ saved: true, lots: ['conflicting', 'newcomer'], shown: 2, parked: [3], expired: 1 });
  await expect(page.locator('#freshness-alert-banner')).toContainText('1 expired', { timeout: 1000 });
});

test('F3 an auth switch dismisses Cook confirmations and invalidates their detached callbacks', async ({ page }) => {
  const outcome = await page.evaluate(async ([a, b]) => {
    const h = window.household;
    h.cloud[a] = { ...buildFirestorePayload(), version: 1,
      recipes: normalizeRecipes([{ id: 'a-soup', name: 'Account A soup', ingredients: [] }]) };
    h.cloud[b] = { ...buildFirestorePayload(), version: 1 };
    await h.auth(a);
    const writesBefore = h.writes.length;
    markRecipeCooked('a-soup', document.createElement('button'));
    const overlay = document.querySelector('.confirm-overlay');
    const title = overlay.querySelector('.confirm-title').textContent;
    const button = overlay.querySelector('.confirm-ok-btn');
    await h.auth(b);
    const dismissed = !overlay.isConnected;
    button.click();
    const bMeals = AppState.cookedMeals.length;
    const bHistory = AppState.cookHistory.length;
    await h.auth(a);
    button.click(); // the same UID in a new session must also reject the old callback
    return { title, dismissed, bMeals, bHistory, aMeals: AppState.cookedMeals.length,
      cookWrites: h.writes.slice(writesBefore).filter(write => (write.data.cookedMeals || []).length).length };
  }, [A, B]);
  expect(outcome).toEqual({ title: 'How many portions cooked?', dismissed: true,
    bMeals: 0, bHistory: 0, aMeals: 0, cookWrites: 0 });
});

test('F3 a restore confirmed under one account does not report into the next', async ({ page }) => {
  const outcome = await page.evaluate(async ([a, b]) => {
    const h = window.household;
    h.cloud[a] = { ...buildFirestorePayload(), version: 1 };
    h.cloud[b] = { ...buildFirestorePayload(), version: 1 };
    await h.auth(a);
    if (!createBackup('Test')) return 'no backup';
    const messages = [];
    showSuccessMessage = message => messages.push(message);
    showErrorMessage = message => messages.push(message);
    let release;
    h.afterWrite = () => new Promise(resolve => { release = resolve; });
    restoreBackup();
    document.querySelector('.confirm-overlay .confirm-ok-btn').click();
    for (let i = 0; i < 100 && !release; i++) await new Promise(resolve => setTimeout(resolve, 5));
    delete h.afterWrite;
    h.authCallback({ uid: b, email: b + '@example.invalid' });
    release();
    for (let i = 0; i < 100 && AppState.syncStatus === 'saving'; i++) await new Promise(resolve => setTimeout(resolve, 5));
    await new Promise(resolve => setTimeout(resolve, 50));
    return { user: AppState.currentUser.uid, messages };
  }, [A, B]);
  expect(outcome).toEqual({ user: B, messages: [] });
});

test('an account deletion interrupted by a switch never touches the next account', async ({ page }) => {
  const calls = await page.evaluate(async ([a, b]) => {
    const h = household;
    h.cloud[a] = { ...buildFirestorePayload(), version: 1 };
    h.cloud[b] = { ...buildFirestorePayload(), version: 1 };
    await h.auth(a);
    const calls = [];
    let release;
    firebase.deleteDoc = ref => {
      calls.push(ref);
      return new Promise(resolve => { release = resolve; });
    };
    firebase.collection = (_db, path) => path;
    firebase.query = (...args) => args;
    firebase.where = (_key, _op, value) => value;
    firebase.getDocs = async ref => {
      if (Array.isArray(ref)) calls.push(ref.join('/'));
      return { docs: [], forEach() {} };
    };
    document.getElementById('delete-confirmation').value = 'DELETE';
    const deleting = deleteAccount();
    await h.auth(b);
    AppState.currentUser.delete = async () => { calls.push('delete auth ' + AppState.currentUser.uid); };
    release();
    await deleting;
    return calls;
  }, [A, B]);
  expect(calls).toEqual(['users/' + A]);
});

test('account deletion keeps the 0679ca8 clear-data prompt when sign-out is reported late', async ({ page }) => {
  const outcome = await page.evaluate(async uid => {
    const h = household;
    h.cloud[uid] = { ...buildFirestorePayload(), version: 1 };
    await h.auth(uid);
    firebase.deleteDoc = async () => {};
    firebase.collection = () => ({});
    firebase.query = () => ({});
    firebase.where = () => ({});
    firebase.getDocs = async () => ({ docs: [] });
    let deleted = false;
    AppState.currentUser.delete = async () => { deleted = true; };
    document.getElementById('delete-confirmation').value = 'DELETE';
    await deleteAccount();
    await h.auth(null); // Firebase reports the sign-out after delete() resolved
    const overlay = document.querySelector('.confirm-overlay');
    return { deleted, user: AppState.currentUser, prompt: overlay?.querySelector('.confirm-title').textContent };
  }, A);
  expect(outcome).toEqual({ deleted: true, user: null, prompt: 'Clear all data?' });
});

test('R6/F8 refreshing Cook preserves the mounted search input, focus and filter', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await page.evaluate(async () => { await household.auth(null); });
  await page.locator('.tab-nav [data-tab="cook"]').click();
  const search = page.getByRole('searchbox', { name: 'Search recipes' });
  await search.fill('carrot');
  await search.focus();
  const sameNode = await search.evaluate(input => {
    renderHouseholdViews();
    return input === document.getElementById('cook-search');
  });
  expect(sameNode).toBe(true);
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('carrot');
  expect(await search.evaluate(input => input.getBoundingClientRect().right <= innerWidth)).toBe(true);
});

test('R1 stock saves keep legacy cloud flavor metadata normalized for rendering', async ({ page }) => {
  await page.evaluate(async uid => {
    const cloud = normalizeFlavors([{ id: 'old', name: 'Legacy sauce', tags: [] }])[0];
    household.cloud[uid] = {
      ...buildFirestorePayload(), version: 1, flavors: [{ ...cloud, id: 'old', tags: ['sauce'] }]
    };
    await household.auth(uid);
    // An old client can still write the legacy representation at the same version.
    household.cloud[uid].flavors[0].tags = ['sauce'];
    AppState.nutritionGoals.protein++;
    await saveData();
  }, A);
  await page.evaluate(() => showTab('flavors'));
  await expect(page.locator('#flavors')).toContainText('Legacy sauce');
  expect(await page.evaluate(() => AppState.flavors[0].tags)).toEqual([]);
});
