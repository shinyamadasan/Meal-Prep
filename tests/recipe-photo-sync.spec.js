// Recipe photos are not in the household document: a second (or reinstalled) device gets them only
// from users/{uid}/photos, read by loadPhotoDocsIntoCache(). Synthetic Firebase stub, local app only.
const { test, expect } = require('@playwright/test');

const UID = 'photo-sync-uid';
const RECIPE_ID = 'photo-recipe';
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const household = () => ({
  version: 100,
  lastSaved: '2026-12-20T12:00:00.000Z',
  recipes: [{ id: RECIPE_ID, name: 'Synced Stew', category: 'dinner', servings: 2, ingredients: [],
    instructions: '', updatedAt: '2026-12-20T12:00:00.000Z' }],
  pantry: [], cookedMeals: [], mealConsumptions: [], deletions: {}
});

test('a photo held only in the cloud photo documents appears on an empty device and stays out of the household document', async ({ page }) => {
  await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await page.addInitScript(([uid, cloud, recipeId, photo]) => {
    for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone']) localStorage.setItem(k, '1');
    const copy = v => JSON.parse(JSON.stringify(v));
    const householdPath = 'users/' + uid;
    const photosPath = householdPath + '/photos';
    window.cloudDoc = cloud;
    window.householdWrites = [];
    window.cloudSnapshot = () => {
      const data = copy(window.cloudDoc);
      return { exists: () => true, data: () => copy(data) };
    };
    const write = (path, data) => {
      if (path !== householdPath) return;
      window.householdWrites.push(copy(data));
      window.cloudDoc = copy(data);
    };
    const missing = { exists: () => false, data: () => undefined };
    window.firebase = {
      auth: {}, db: {},
      doc: (_db, ...parts) => parts.join('/'),
      collection: (_db, ...parts) => parts.join('/'),
      onAuthStateChanged: (_auth, cb) => { setTimeout(() => cb({ uid }), 0); },
      getDoc: async path => path === householdPath ? window.cloudSnapshot() : missing,
      getDocs: async path => ({
        forEach(cb) { if (path === photosPath) cb({ id: recipeId, data: () => ({ data: photo }) }); }
      }),
      onSnapshot: (path, cb) => { if (path === householdPath) window.receiveHousehold = cb; },
      setDoc: async (path, data) => write(path, data),
      deleteDoc: async () => {},
      runTransaction: async (_db, cb) => cb({
        get: async path => path === householdPath ? window.cloudSnapshot() : missing,
        set: write
      })
    };
  }, [UID, household(), RECIPE_ID, PHOTO]);

  await page.goto('/index.html');
  const photoOnRecipe = () => page.evaluate(id => {
    const recipe = AppState.recipes.find(r => r.id === id);
    return recipe && recipe.photo;
  }, RECIPE_ID);

  // Sign-in on an empty device.
  await page.waitForFunction(() => typeof AppState !== 'undefined' && AppState.cloudReady &&
    typeof window.receiveHousehold === 'function');
  await expect.poll(photoOnRecipe).toBe(PHOTO);
  await page.evaluate(() => showTab('recipes'));
  const card = page.locator('#recipes .recipe-card', { hasText: 'Synced Stew' });
  await expect(card.locator('img.recipe-image')).toHaveAttribute('src', PHOTO);

  // A newer realtime household snapshot, still without photos.
  await page.evaluate(() => {
    const next = JSON.parse(JSON.stringify(window.cloudDoc));
    next.version = AppState.dataVersion + 1;
    next.lastSaved = '2026-12-21T12:00:00.000Z';
    delete next.recipes[0].photo;
    next.recipes[0].name = 'Synced Stew v2';
    next.recipes[0].updatedAt = next.lastSaved;
    window.cloudDoc = next;
    window.receiveHousehold(window.cloudSnapshot());
  });
  const newerCard = page.locator('#recipes .recipe-card', { hasText: 'Synced Stew v2' });
  await expect(newerCard.locator('img.recipe-image')).toHaveAttribute('src', PHOTO);
  expect(await photoOnRecipe()).toBe(PHOTO);

  // A later save writes the recipe, but no photo data, to the household document.
  const written = await page.evaluate(async () => {
    window.householdWrites.length = 0;
    AppState.groceryList.push({ id: 'after-photo', name: 'Salt', quantity: 1, unit: 'pack' });
    await saveData();
    return window.householdWrites;
  });
  expect(written.length).toBeGreaterThan(0);
  const last = written[written.length - 1];
  expect(last.groceryList.map(item => item.id)).toContain('after-photo');
  expect(last.recipes.map(r => r.id)).toContain(RECIPE_ID);
  expect(JSON.stringify(written)).not.toContain('data:image');
  expect(await photoOnRecipe()).toBe(PHOTO);
});
