const { test, expect } = require('@playwright/test');
test('confirmed ready-food baseline preserves remote consumption and storage on stale save', async ({ page }) => {
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await page.goto('/index.html');
  const result = await page.evaluate(async () => {
    AppState.currentUser = { uid: 'synthetic-ready-sync' }; AppState.isOnline = true;
    AppState.pantry = []; AppState.mealConsumptions = []; AppState.mealConsumptionConflicts = []; AppState.deletions = normalizeDeletions({});
    const meal = { id: 'meal-sync', name: 'Dinner', cookedDate: todayISO(), storage: 'fridge', initialPortions: 6, portionsRemaining: 6 };
    AppState.cookedMeals = [meal];
    const clone = x => JSON.parse(JSON.stringify(x));
    let remote = clone(buildFirestorePayload()); remote.version = 1;
    window.firebase = { db: {}, doc: () => ({}), getDoc: async () => ({ exists: () => true, data: () => clone(remote) }),
      runTransaction: async (_, fn) => fn({ get: async () => ({ exists: () => true, data: () => clone(remote) }), set: (_, data) => { remote = clone(data); } }) };
    if (await loadFromFirestore() !== 'loaded') throw Error('baseline');
    AppState.cloudReady = true;
    remote.version = 2; remote.cookedMeals[0].storage = 'freezer'; remote.cookedMeals[0].portionsRemaining = 4;
    remote.mealConsumptions = [{ id: 'remote-eat', cookedMealId: meal.id, recipeId: null, mealName: meal.name, portionsConsumed: 2, consumedAt: new Date().toISOString() }];
    const saved = await saveToFirestore();
    return { saved, remote, local: AppState.cookedMeals };
  });
  expect(result.saved).toBe(true);
  expect(result.remote.cookedMeals[0]).toMatchObject({ storage: 'freezer', portionsRemaining: 4 });
  expect(result.local[0]).toMatchObject({ storage: 'freezer', portionsRemaining: 4 });
  expect(result.remote.mealConsumptions).toHaveLength(1);
});
for (const scenario of ['distinct', 'equal', 'inconsistent', 'overdraw', 'unknown', 'same-version', 'realtime', 'retry', 'late', 'cache', 'unsupported', 'tombstone']) {
  test('ready-food confirmed reconciliation: ' + scenario, async ({ page }) => {
    await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    await page.goto('/index.html');
    const result = await page.evaluate(async scenario => {
      const clone = x => JSON.parse(JSON.stringify(x));
      AppState.currentUser = { uid: 'synthetic-ready-sync' }; AppState.isOnline = true;
      AppState.pantry = []; AppState.mealConsumptions = []; AppState.mealConsumptionConflicts = []; AppState.deletions = normalizeDeletions({});
      const meal = { id: 'meal-sync', name: 'Dinner', cookedDate: todayISO(), storage: 'fridge', initialPortions: 6, portionsRemaining: 6 };
      AppState.cookedMeals = [meal];
      let remote = clone(buildFirestorePayload()); remote.version = 1; let writes = 0;
      const snap = () => ({ exists: () => true, data: () => clone(remote) });
      window.firebase = { db: {}, doc: () => ({}), getDoc: async () => snap(),
        onSnapshot: (_, cb) => { window.receiveReady = cb; },
        runTransaction: async (_, fn) => fn({ get: async () => snap(), set: (_, data) => { remote = clone(data); writes++; } }) };
      if (await loadFromFirestore() !== 'loaded') throw Error('baseline');
      AppState.cloudReady = true;
      if (scenario === 'cache') saveToLocalStorage();
      const fact = (id, count) => ({ id, cookedMealId: meal.id, recipeId: null, mealName: meal.name, portionsConsumed: count, consumedAt: new Date().toISOString() });
      remote.version = scenario === 'same-version' ? 1 : 2;
      const remoteCount = scenario === 'equal' ? 1 : scenario === 'overdraw' ? 6 : 2;
      remote.cookedMeals[0].portionsRemaining = 6 - remoteCount;
      remote.cookedMeals[0].storage = 'freezer'; remote.mealConsumptions = [fact('remote-eat', remoteCount)];
      if (['distinct', 'equal', 'inconsistent', 'overdraw', 'cache'].includes(scenario)) {
        AppState.cookedMeals[0].portionsRemaining = scenario === 'inconsistent' ? 3 : 5;
        AppState.mealConsumptions = [fact('local-eat', 1)];
      }
      if (scenario === 'tombstone') { remote.cookedMeals = []; remote.mealConsumptions = []; remote.deletions = { cookedMeals: { 'meal-sync': '2000-01-01T00:00:00.000Z' } }; }
      if (scenario === 'cache') localStorage.setItem(STORAGE_KEY, JSON.stringify(remote));
      if (scenario === 'unsupported') remote.mealConsumptions[0].portionsConsumed = 1.5;
      if (scenario === 'unknown') readyCloudBaseline = null;
      if (scenario === 'retry' || scenario === 'late') {
        window.firebase.runTransaction = async (_, fn) => {
          let committed;
          const attempt = () => fn({ get: async () => snap(), set: (_, data) => { committed = clone(data); } });
          await attempt();
          if (scenario === 'retry') { remote.cookedMeals[0].portionsRemaining = 3; remote.mealConsumptions.push(fact('retry-eat', 1)); await attempt(); }
          if (scenario === 'late') { AppState.cookedMeals[0].portionsRemaining = 5; AppState.mealConsumptions.push(fact('late-eat', 1)); }
          remote = committed; writes++;
        };
      }
      let saved;
      if (scenario === 'realtime') { setupRealtimeListeners(); window.receiveReady(snap()); saved = true; }
      else saved = scenario === 'cache' ? await saveData() : await saveToFirestore();
      return { saved, writes, remote, local: AppState.cookedMeals, facts: AppState.mealConsumptions, syncStatus: AppState.syncStatus };
    }, scenario);
    if (scenario === 'tombstone') {
      expect(result.saved).toBe(true); expect(result.local).toEqual([]); expect(result.remote.cookedMeals).toEqual([]); return;
    }
    if (['inconsistent', 'overdraw', 'unknown', 'unsupported'].includes(scenario)) {
      expect(result.saved).toBe(false); expect(result.writes).toBe(0);
    } else {
      expect(result.saved).toBe(true);
      if (scenario === 'late') expect(result.syncStatus).toBe('local');
      const count = ({ distinct: 3, equal: 4, retry: 3, late: 3, cache: 3 })[scenario] ?? 4;
      expect(result.local[0]).toMatchObject({ storage: 'freezer', portionsRemaining: count });
      if (scenario !== 'realtime') expect(result.remote.cookedMeals[0].portionsRemaining).toBe(scenario === 'late' ? 4 : count);
      if (['distinct', 'equal', 'late'].includes(scenario)) expect(result.facts).toHaveLength(2);
    }
  });
}
test('offline restart retains unknown divergent copies and does not spend pending consumption', async ({ page }) => {
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await page.goto('/index.html');
  const remote = await page.evaluate(async () => {
    AppState.currentUser = null; AppState.isOnline = false;
    AppState.pantry = []; AppState.deletions = normalizeDeletions({});
    AppState.cookedMeals = [{ id: 'restart-meal', name: 'Dinner', cookedDate: todayISO(), storage: 'fridge', initialPortions: 6, portionsRemaining: 6 }];
    AppState.mealConsumptions = []; AppState.mealConsumptionConflicts = [];
    await saveData();
    const cloud = JSON.parse(JSON.stringify(buildFirestorePayload())); cloud.version = 1;
    useCookedPortion('restart-meal');
    return cloud;
  });
  await page.reload();
  const result = await page.evaluate(async cloud => {
    cloud.version = 2; cloud.cookedMeals[0].storage = 'freezer'; cloud.cookedMeals[0].portionsRemaining = 4;
    cloud.mealConsumptions = [{ id: 'remote-eat', cookedMealId: 'restart-meal', recipeId: null, mealName: 'Dinner', portionsConsumed: 2, consumedAt: new Date().toISOString() }];
    let writes = 0;
    window.firebase = { db: {}, doc: () => ({}), getDoc: async () => ({ exists: () => true, data: () => cloud }),
      runTransaction: async () => { writes++; } };
    AppState.currentUser = { uid: 'restart-owner' }; AppState.isOnline = true; AppState.cloudReady = false;
    await loadUserData();
    return { meal: AppState.cookedMeals[0], facts: AppState.mealConsumptions, writes, ready: AppState.cloudReady, cloud };
  }, remote);
  expect(result.meal).toMatchObject({ storage: 'fridge', portionsRemaining: 5 });
  expect(result.facts).toHaveLength(1);
  expect(result.cloud.cookedMeals[0]).toMatchObject({ storage: 'freezer', portionsRemaining: 4 });
  expect(result.cloud.mealConsumptions).toHaveLength(1);
  expect(result.writes).toBe(0); expect(result.ready).toBe(false);
  await expect(page.locator('.error-message').first()).toContainText('sync conflict');
});
test('obsolete same-version load cannot roll back a newer confirmed realtime read', async ({ page }) => {
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await page.goto('/index.html');
  const result = await page.evaluate(async () => {
    const clone = x => JSON.parse(JSON.stringify(x));
    AppState.currentUser = { uid: 'obsolete-owner' }; AppState.isOnline = true;
    AppState.pantry = []; AppState.deletions = normalizeDeletions({}); AppState.mealConsumptions = [];
    AppState.cookedMeals = [{ id: 'obsolete-meal', name: 'Dinner', storage: 'fridge', cookedDate: todayISO(), initialPortions: 6, portionsRemaining: 6 }];
    let cloud = clone(buildFirestorePayload()); cloud.version = 1;
    const snapshot = data => ({ exists: () => true, data: () => clone(data) });
    window.firebase = { db: {}, doc: () => ({}), getDoc: async () => snapshot(cloud), onSnapshot: (_, cb) => { window.readyReceive = cb; } };
    await loadFromFirestore(); AppState.cloudReady = true; saveToLocalStorage();
    setupRealtimeListeners();
    let release;
    const stale = clone(cloud);
    window.firebase.getDoc = () => new Promise(resolve => { release = () => resolve(snapshot(stale)); });
    const loading = loadFromFirestore(true);
    cloud.cookedMeals[0].storage = 'freezer'; cloud.cookedMeals[0].portionsRemaining = 4;
    cloud.mealConsumptions = [{ id: 'newer-eat', cookedMealId: 'obsolete-meal', recipeId: null, mealName: 'Dinner', portionsConsumed: 2, consumedAt: new Date().toISOString() }];
    window.readyReceive(snapshot(cloud)); release();
    const status = await loading;
    return { status, meal: AppState.cookedMeals[0], facts: AppState.mealConsumptions };
  });
  expect(result.status).toBe('loaded');
  expect(result.meal).toMatchObject({ storage: 'freezer', portionsRemaining: 4 });
  expect(result.facts).toHaveLength(1);
});
