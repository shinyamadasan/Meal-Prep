// TASK-121 upgrade safety: a device that last ran 0679ca8 (the pre-TASK-121 release) must
// boot the candidate with exactly the data, storage keys and cloud writes that 0679ca8
// itself would produce. Each scenario records one 0679ca8 device, then boots a copy of
// that device under 0679ca8 and under this checkout in fresh contexts and compares them.
const { test, expect } = require('@playwright/test');
const { execFileSync } = require('child_process');

const BASE_COMMIT = '0679ca8';
const A = 'account-a';
const baseFiles = new Map();

function baseFile(rel) {
  if (!baseFiles.has(rel)) {
    let body = null;
    try {
      body = execFileSync('git', ['show', BASE_COMMIT + ':' + rel], { maxBuffer: 64 * 1024 * 1024 });
    } catch (_) { /* not in the 0679ca8 tree */ }
    baseFiles.set(rel, body);
  }
  return baseFiles.get(rel);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.woff': 'font/woff' };

// Stand-ins for the gstatic Firebase modules: every name index.html imports exists, but
// initializeApp() throws, as a broken or tampered SDK would.
const THROWING_SDK = ['initializeApp', 'initializeAppCheck', 'ReCaptchaV3Provider', 'getAuth',
  'signInWithEmailAndPassword', 'createUserWithEmailAndPassword', 'signOut', 'onAuthStateChanged',
  'sendEmailVerification', 'sendPasswordResetEmail', 'getFirestore', 'doc', 'setDoc', 'getDoc', 'collection',
  'addDoc', 'updateDoc', 'deleteDoc', 'onSnapshot', 'query', 'where', 'orderBy', 'getDocs', 'runTransaction']
  .map(name => name === 'initializeApp'
    ? 'export function initializeApp() { throw new Error("Synthetic SDK failure"); }'
    : 'export function ' + name + '() {}').join('\n');

async function useCode(page, which, sdk) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (sdk === 'throws' && url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
      return route.fulfill({ body: THROWING_SDK, contentType: 'text/javascript',
        headers: { 'access-control-allow-origin': '*' } });
    }
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (which !== 'base') return route.continue();
    const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname).slice(1);
    const body = baseFile(rel);
    if (!body) return route.fulfill({ status: 404, body: '' });
    const ext = rel.slice(rel.lastIndexOf('.'));
    return route.fulfill({ body, contentType: TYPES[ext] || 'application/octet-stream' });
  });
}

// Runs before every page script. The synthetic Firebase is identical for both builds.
function installDevice(device) {
  if (!sessionStorage.getItem('upgradeSeeded')) {
    sessionStorage.setItem('upgradeSeeded', '1');
    if (device.local) {
      localStorage.clear();
      for (const [key, value] of Object.entries(device.local)) localStorage.setItem(key, value);
    }
  }
  for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) {
    if (localStorage.getItem(key) == null) localStorage.setItem(key, '1');
  }
  const offline = () => Boolean(window.household?.offline);
  if (device.offline) Object.defineProperty(navigator, 'onLine', { get: () => !offline(), configurable: true });
  const snap = data => ({ exists: () => data != null, data: () => structuredClone(data),
    metadata: { fromCache: false, hasPendingWrites: false } });
  const unavailable = () => Object.assign(new Error('offline'), { code: 'unavailable' });
  const control = window.household = {
    cloud: structuredClone(device.cloud || {}), writes: [], listeners: {}, offline: Boolean(device.offline),
    auth(uid) { return control.authCallback(uid && { uid, email: uid + '@example.invalid' }); }
  };
  if (device.blockSdk || device.sdk === 'throws') return;
  window.firebase = {
    auth: {}, db: {}, doc: (_db, ...path) => path.join('/'), collection: () => ({}),
    query: () => ({}), where: () => ({}), orderBy: () => ({}),
    onAuthStateChanged: (_auth, callback) => { control.authCallback = callback; },
    signOut: async () => control.auth(null),
    onSnapshot: (ref, options, callback) => {
      const uid = ref.split('/')[1];
      control.listeners[uid] = typeof options === 'function' ? options : callback;
      return () => { delete control.listeners[uid]; };
    },
    getDoc: async ref => {
      if (offline()) throw unavailable();
      return snap(control.cloud[ref.split('/')[1]]);
    },
    getDocs: async () => ({ docs: [], forEach() {} }),
    setDoc: async () => {}, deleteDoc: async () => {},
    runTransaction: async (_db, body) => {
      if (offline()) throw unavailable();
      await body({
        get: async ref => snap(control.cloud[ref.split('/')[1]]),
        set: (ref, data) => {
          const uid = ref.split('/')[1];
          control.cloud[uid] = structuredClone(data);
          control.writes.push(uid);
        }
      });
    }
  };
}

async function openDevice(browser, which, device) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await useCode(page, which, device.sdk);
  await page.addInitScript(installDevice, device);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof household.authCallback === 'function' ||
    typeof AppState !== 'undefined' && Array.isArray(AppState.recipes) && AppState.recipes.length > 0);
  return { context, page };
}

async function settle(page) {
  // Signed in and online: wait for the sign-in read to finish. Otherwise give the
  // local boot (guest or offline) a moment; both builds get the same wait.
  await page.waitForFunction(() => !AppState.currentUser || !navigator.onLine || AppState.cloudReady, null, { timeout: 5000 })
    .catch(() => {});
  await page.waitForFunction(() => AppState.syncStatus !== 'saving', null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
}

// Everything a user or another device could observe, minus wall-clock stamps.
async function observe(page) {
  return page.evaluate(() => {
    const strip = data => {
      if (!data || typeof data !== 'object') return data;
      const { lastSaved, lastUpdated, cloudBaseline, ...rest } = data; // D-106 baseline: sync bookkeeping
      // The sign-in union stamps merged recipes with the current time in both builds.
      if (Array.isArray(rest.recipes)) {
        rest.recipes = rest.recipes.map(recipe => ({ ...recipe, updatedAt: recipe.updatedAt ? '<stamped>' : recipe.updatedAt }));
      }
      return rest;
    };
    const local = {};
    // D-106 sync bookkeeping (device-only, not user data): the saved cloud baseline, parked
    // conflict copies and the pre-reconcile backup. Kept out of the base/candidate comparison.
    const syncKeys = ['mealPrepPantryConflicts', 'mealPrepSyncBackup'];
    const parked = JSON.parse(localStorage.getItem('mealPrepPantryConflicts') || '[]');
    for (const key of Object.keys(localStorage).sort()) {
      if (syncKeys.includes(key)) continue;
      let value = localStorage.getItem(key);
      if (key === 'mealPrepAppData') value = strip(JSON.parse(value));
      else if (key === 'mealPrepBackup') value = '<backup>';
      local[key] = value;
    }
    return {
      user: AppState.currentUser?.uid || null,
      sync: AppState.syncStatus,
      toast: [...document.querySelectorAll('.error-message, .success-message, .toast, [role=alert]')].map(el => el.textContent.trim()).filter(Boolean).slice(-3),
      cloudReady: AppState.cloudReady,
      recipes: AppState.recipes.map(recipe => recipe.id).sort(),
      pantry: AppState.pantry.map(row => row.id + ':' + (row.quantity ?? '')).sort(),
      goals: AppState.nutritionGoals,
      local,
      parked: parked.map(entry => entry.id + ':' + entry.kind + ':' + (entry.phone?.quantity ?? '')),
      cloud: Object.fromEntries(Object.entries(household.cloud).map(([uid, doc]) => [uid, strip(doc)])),
      writes: household.writes
    };
  });
}

// Records the 0679ca8 device: its localStorage and the cloud it last saw.
async function recordBaseDevice(browser, scenario) {
  const { context, page } = await openDevice(browser, 'base', {
    cloud: { [A]: null }
  });
  const device = await page.evaluate(async ({ scenario, uid }) => {
    const recipe = (id, name) => normalizeRecipes([{ id, name, ingredients: [] }])[0];
    const lot = (id, name) => ({ id, name, category: 'Produce', storage: 'fridge', quantity: 2,
      dateMode: 'expiry', expiryDate: '2099-01-01', updatedAt: '2026-12-01T00:00:00.000Z' });
    if (scenario === 'guest') {
      await household.auth(null);
      AppState.recipes.push(recipe('guest-recipe', 'Guest soup'));
      AppState.pantry.push(lot('guest-lot', 'Guest carrot'));
      AppState.nutritionGoals.calories = 1888;
      saveData();
    } else {
      household.cloud[uid] = { ...buildFirestorePayload(), version: 1,
        recipes: normalizeRecipes([{ id: 'cloud-recipe', name: 'Cloud soup', ingredients: [] }]),
        pantry: [lot('cloud-lot', 'Cloud carrot')] };
      household.auth(uid);
      for (let i = 0; i < 400 && !(AppState.cloudReady && household.listeners[uid] && AppState.syncStatus !== 'saving'); i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      AppState.recipes.push(recipe('synced-recipe', 'Synced soup'));
      AppState.nutritionGoals.protein = 166;
      await saveData();
      if (scenario !== 'signed-in') {
        household.offline = true;
        Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true });
        dispatchEvent(new Event('offline'));
        AppState.recipes.push(recipe('offline-recipe', 'Offline soup'));
        AppState.nutritionGoals.fiber = 33;
        if (scenario === 'offline-pantry') AppState.pantry.find(row => row.id === 'cloud-lot').quantity = 1;
        await saveData();
      }
    }
    await new Promise(resolve => setTimeout(resolve, 300));
    const local = {};
    for (const key of Object.keys(localStorage)) local[key] = localStorage.getItem(key);
    return { local, cloud: structuredClone(household.cloud) };
  }, { scenario, uid: A });
  await context.close();
  return device;
}

async function bootBoth(browser, device, boot) {
  const results = {};
  for (const which of ['base', 'cand']) {
    const { context, page } = await openDevice(browser, which, device);
    await boot(page);
    await settle(page);
    results[which] = await observe(page);
    await context.close();
  }
  return results;
}

test('a 0679ca8 guest device upgrades with no data change', async ({ browser }) => {
  const device = await recordBaseDevice(browser, 'guest');
  expect(JSON.parse(device.local.mealPrepAppData).recipes.map(recipe => recipe.id)).toContain('guest-recipe');
  const { base, cand } = await bootBoth(browser, device, page => page.evaluate(() => household.auth(null)));
  expect(cand).toEqual(base);
  expect(cand.recipes).toContain('guest-recipe');
  expect(cand.local.mealPrepAppData).toEqual(base.local.mealPrepAppData);
});

test('a 0679ca8 signed-in device upgrades with no data change', async ({ browser }) => {
  const device = await recordBaseDevice(browser, 'signed-in');
  const { base, cand } = await bootBoth(browser, device, page => page.evaluate(uid => household.auth(uid), A));
  expect(cand).toEqual(base);
  expect(cand.recipes).toEqual(expect.arrayContaining(['cloud-recipe', 'synced-recipe']));
  expect(cand.cloudReady).toBe(true);
});

test('a 0679ca8 device with an offline edit upgrades with no data change', async ({ browser }) => {
  const device = await recordBaseDevice(browser, 'offline-edited');
  expect(JSON.parse(device.local.mealPrepAppData).recipes.map(recipe => recipe.id)).toContain('offline-recipe');
  expect(device.cloud[A].recipes.map(recipe => recipe.id)).not.toContain('offline-recipe');
  const { base, cand } = await bootBoth(browser, device, page => page.evaluate(uid => household.auth(uid), A));
  expect(cand).toEqual(base);
  expect(cand.recipes).toContain('offline-recipe');
  expect(cand.cloud[A].recipes.map(recipe => recipe.id)).toContain('offline-recipe');
});

// 0679ca8 keeps no pantry baseline across a reload, so an offline lot edit meets the
// unchanged cloud lot as a pantry conflict. In 0679ca8 that conflict blocked the whole
// sign-in sync. D-106 (P0 2026-12-13) intentionally changes the outcome: the device copy
// of that one lot is parked for an explicit choice (never lost, never written over the
// cloud copy), and every other offline change still syncs.
test('a 0679ca8 device with an offline pantry edit upgrades: the lot is parked, nothing else is blocked', async ({ browser }) => {
  const device = await recordBaseDevice(browser, 'offline-pantry');
  const { base, cand } = await bootBoth(browser, device, page => page.evaluate(uid => household.auth(uid), A));
  expect(base.writes).toEqual([]);                       // 0679ca8: the whole sync was blocked
  expect(cand.parked).toEqual(['cloud-lot:choose:1']);   // device copy kept for a choice
  expect(cand.pantry).toEqual(expect.arrayContaining([expect.stringMatching(/^cloud-lot:/)]));
  expect(cand.pantry).not.toContain('cloud-lot:1');      // the saved copy is shown meanwhile
  expect(cand.cloud[A].pantry.find(row => row.id === 'cloud-lot').quantity)
    .toBe(device.cloud[A].pantry.find(row => row.id === 'cloud-lot').quantity); // cloud lot not overwritten
  expect(cand.cloud[A].recipes.map(recipe => recipe.id)).toContain('offline-recipe'); // the rest synced
  expect(cand.recipes).toContain('offline-recipe');
});

for (const mode of ['blocked SDK', 'throwing SDK', 'offline auth']) {
  test('a 0679ca8 signed-in device first opened offline with ' + mode + ' matches 0679ca8', async ({ browser }) => {
    const recorded = await recordBaseDevice(browser, 'offline-edited');
    const device = { ...recorded, offline: true, blockSdk: mode === 'blocked SDK',
      sdk: mode === 'throwing SDK' ? 'throws' : undefined };
    const { base, cand } = await bootBoth(browser, device, async page => {
      if (mode === 'offline auth') await page.evaluate(uid => household.auth(uid), A);
    });
    expect(cand).toEqual(base);
    expect(cand.recipes).toContain('offline-recipe');
    if (mode !== 'offline auth') expect(cand.user).toBeNull();
  });
}

test('a guest device with a throwing SDK boots the 0679ca8 local fallback', async ({ browser }) => {
  const recorded = await recordBaseDevice(browser, 'guest');
  const { base, cand } = await bootBoth(browser, { ...recorded, sdk: 'throws' }, async () => {});
  expect(cand).toEqual(base);
  expect(cand.recipes).toContain('guest-recipe');
  expect(cand.user).toBeNull();
});
