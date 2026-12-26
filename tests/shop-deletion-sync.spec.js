// OWN-MP-261225103852: cleared and removed Shop rows stay gone after a sync conflict or reload.
// Cases and numbering follow planning/SHOP-DELETION-SYNC.md (branch ready/AP-MP-20261224-107).
// Synthetic data, fake Firebase, every other origin blocked.
const { test, expect } = require('@playwright/test');

const UID = 'synthetic-shop';
const row = (id, name, extra) => ({ id, name, category: 'Vegetable', quantity: 2, unit: 'pcs', checked: false, ...extra });
const MANUAL = row(1, 'Manual item', { custom: true });
const PLANNED = row(2, 'Planned item', { sources: ['Synthetic recipe (2 servings)'] });
const SUGGESTED = row(3, 'Suggested item', { custom: true, fromStaple: true, suggested: true, suggestedReason: 'low stock' });
const ROWS = [MANUAL, PLANNED, SUGGESTED];
const ALL = ROWS.map(r => r.name);
const ADDED = row(9, 'Added elsewhere', { custom: true });
const LOCAL = row(8, 'Added here', { custom: true });
const SIX = [1, 2, 3, 4, 5, 6].map(n => row(n, 'Item ' + n, { custom: true }));
const TICKED = [{ ...MANUAL, checked: true, userSet: true }, PLANNED, SUGGESTED]; // 'Manual item' as another device saved it
const NINE = [{ ...MANUAL, quantity: 9 }, PLANNED, SUGGESTED];
const SUGGESTED_NINE = [MANUAL, PLANNED, { ...SUGGESTED, quantity: 9 }];
const LEFT = ['Manual item', 'Planned item']; // after dismissing the suggested row

// Runs in the page before app.js. The fake cloud lives in localStorage, so two tabs share it.
function fakeFirebase({ rows, uid }) {
  const copy = v => JSON.parse(JSON.stringify(v));
  if (!localStorage.getItem('syntheticSeeded')) {
    localStorage.clear();
    localStorage.setItem('syntheticSeeded', '1');
    localStorage.setItem('cloud:' + uid, JSON.stringify({ version: 5, lastSaved: '2026-12-01T00:00:00.000Z',
      recipes: [], pantry: [], cookedMeals: [], deletions: {}, groceryList: rows }));
  }
  for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(k, '1');
  const account = sessionStorage.getItem('account') || uid; // 'none' is signed out
  // How the cloud read behaves on this open only: 'fail' (no signal) or 'hang' (no answer yet).
  const opening = sessionStorage.getItem('nextOpen');
  sessionStorage.removeItem('nextOpen');
  if (opening) window.cloudDown = true;
  window.cloud = () => JSON.parse(localStorage.getItem('cloud:' + account) || 'null');
  window.setCloud = doc => localStorage.setItem('cloud:' + account, JSON.stringify(doc));
  const snap = () => { const doc = window.cloud(); return { exists: () => !!doc, data: () => copy(doc) }; };
  window.firebase = {
    auth: {}, db: {}, doc: () => ({}), collection: () => ({}), setDoc: async () => {},
    getDocs: async () => ({ forEach() {} }), getDoc: async () => {
      if (opening === 'hang') return new Promise(() => {});
      if (window.cloudDown) throw new Error('synthetic: cloud unreachable');
      return snap();
    },
    onAuthStateChanged: (_auth, cb) => setTimeout(() => cb(account === 'none' ? null : { uid: account }), 0),
    onSnapshot: (_ref, cb) => { window.pushSnapshot = () => cb(snap()); return () => {}; },
    runTransaction: async (_db, action) => {
      if (window.cloudDown) throw new Error('synthetic: cloud unreachable');
      let pending;
      await action({ get: async () => snap(), set: (_ref, data) => { pending = copy(data); } });
      if (pending) window.setCloud(pending);
      if (window.loseReply) throw new Error('synthetic: saved, but the reply was lost');
      if (window.holdReply) await window.holdReply;
    }
  };
}

const LOADED = { waitUntil: 'domcontentloaded' };
const ready = page => page.waitForFunction(() => typeof AppState !== 'undefined' && AppState.cloudReady === true &&
  document.getElementById('dashboard')?.children.length > 0);
const settle = page => page.waitForFunction(() => AppState.syncStatus !== 'saving');
async function newPage(context) {
  const page = await context.newPage();
  const origin = test.info().project.use.baseURL + '/';
  await page.route('**/*', r => r.request().url().startsWith(origin) ? r.continue() : r.abort());
  return page;
}
async function open(page, rows = ROWS) {
  await page.addInitScript(fakeFirebase, { rows, uid: UID });
  await page.goto('/index.html', LOADED);
  await ready(page);
  await settle(page);
  return page;
}
const start = async (context, rows) => open(await newPage(context), rows);

// Rows by name, marked when ticked or when the quantity is not the starting 2.
const names = page => page.evaluate(() => {
  const label = r => r.name + (r.checked ? ' (ticked)' : '') + (r.quantity !== 2 ? ' x' + r.quantity : '');
  return { device: AppState.groceryList.map(label).sort(), cloud: (cloud().groceryList || []).map(label).sort() };
});
async function expectRows(page, list) {
  const want = [...list].sort();
  expect(await names(page)).toEqual({ device: want, cloud: want });
}

async function clearList(page) {
  await page.evaluate(() => showTab('grocery'));
  await page.locator('#clear-grocery').click();
  await page.locator('.confirm-ok-btn').click();
  await settle(page);
}
async function dismiss(page) {
  await page.evaluate(() => showTab('grocery'));
  await page.locator('.grocery-dismiss-btn').first().click();
  await settle(page);
}
// Another writer commits first; this device has not received the snapshot.
const otherSaves = (page, change) => page.evaluate(c => {
  const doc = cloud();
  setCloud({ ...doc, ...c, version: doc.version + 1, lastSaved: new Date().toISOString() });
}, change || { nutritionGoals: { calories: 1234 } });
const otherClears = page => otherSaves(page, { groceryList: [] });
const reload = async page => { await page.reload(LOADED); await ready(page); await settle(page); };
const autosave = async page => { await page.evaluate(() => autosaveChangedHousehold()); await settle(page); };
const cacheLocally = page => page.evaluate(() => saveToLocalStorage());
const cloudDown = (page, down) => page.evaluate(d => { window.cloudDown = d; }, down);
const push = async page => { await page.evaluate(() => pushSnapshot()); await settle(page); };
const addHere = (page, added) => page.evaluate(r => { AppState.groceryList.push(r); return saveData(); }, added);
// Reopen while the cloud cannot be read: 'fail' falls back to the device cache, 'hang' is still waiting.
async function reopen(page, how) {
  await page.evaluate(h => { saveToLocalStorage(); sessionStorage.setItem('nextOpen', h); }, how);
  await page.reload(LOADED);
  await page.waitForFunction(h => typeof AppState !== 'undefined' && householdBooted && !AppState.cloudReady &&
    (h === 'hang' ? signInMergePending !== null : signInMergePending === null && AppState.groceryList.length > 0), how);
}
// The cloud is reachable again and its latest copy arrives as a snapshot, with no reload.
async function snapshotArrives(page) {
  await cloudDown(page, false);
  await page.evaluate(() => pushSnapshot());
  await page.waitForFunction(() => AppState.cloudReady === true && signInMergePending === null);
  await settle(page);
  await autosave(page);
}
// A save that has committed but whose reply is held, then `meanwhile`, then the reply.
async function whileEarlierSaveFinishes(page, meanwhile) {
  await page.evaluate(() => {
    window.holdReply = new Promise(done => { window.releaseReply = done; });
    const before = cloud().version;
    AppState.nutritionGoals.calories = 1999;
    window.earlierSave = saveData();
    window.earlierCommitted = () => cloud().version > before;
  });
  await page.waitForFunction(() => earlierCommitted());
  await cloudDown(page, true);
  await meanwhile();
  await page.evaluate(() => { releaseReply(); window.holdReply = null; return earlierSave; });
  await cloudDown(page, false);
  await autosave(page);
}

// ── Removed rows stay removed ────────────────────────────────────────────────
const REMOVED = [
  ['control: clear, nobody else saved', [], async p => { await clearList(p); }],
  ['control: clear, then reload', [], async p => { await clearList(p); await reload(p); }],
  ['1a clear; another device saved first', [], async p => { await otherSaves(p); await clearList(p); }],
  ['1b clear; a chat write saved first (pantry + version only)', [], async p => { await otherSaves(p, { pantry: [] }); await clearList(p); }],
  ['1c dismiss one row; another device saved first', LEFT, async p => { await otherSaves(p); await dismiss(p); }],
  ['own tick was saved but the reply was lost; clear here', [], async p => {
    await p.evaluate(() => { window.loseReply = true; toggleGroceryItem(1); });
    await settle(p); await p.evaluate(() => { window.loseReply = false; }); await clearList(p); }],
  ['1d clear; the other save only restamped the rows', [], async p => {
    await otherSaves(p, { groceryList: ROWS.map(r => ({ ...r, updatedAt: new Date().toISOString() })) });
    await p.waitForTimeout(20); await clearList(p); }],
  ['2a clear never reached the cloud; signed-in reload', [], async p => {
    await cloudDown(p, true); await clearList(p); await reload(p); await autosave(p); }],
  ['2b dismiss never reached the cloud; signed-in reload', LEFT, async p => {
    await cloudDown(p, true); await dismiss(p); await reload(p); await autosave(p); }],
  ['2c clear never reached the cloud; another device saved later; reload', [], async p => {
    await cloudDown(p, true); await clearList(p); await p.waitForTimeout(20); await otherSaves(p); await reload(p); await autosave(p); }],
  ['3a clear pending; another device\'s snapshot arrives', [], async p => {
    await cloudDown(p, true); await clearList(p); await otherSaves(p); await push(p); await cloudDown(p, false); await autosave(p); }],
  ['4a list cleared elsewhere while this device was closed; it opens', [], async p => {
    await cacheLocally(p); await otherClears(p); await reload(p); await autosave(p); }],
  ['4b list cleared elsewhere; this device saves before the snapshot', [], async p => {
    await otherClears(p); await p.evaluate(() => { AppState.nutritionGoals.calories = 1999; return saveData(); }); }],
  // 4c: an older app version writes the emptied list and nothing else, which is what otherClears does.
  ['4c cleared by a device on the old app version, which keeps no records', [], async p => {
    await cacheLocally(p); await otherSaves(p, { groceryList: [], deletions: {} }); await reload(p); await autosave(p); }],
  ['5 clear of 6 rows; another device saved first', [], async p => { await otherSaves(p); await clearList(p); }, SIX],
  ['6a reopened with no signal, clear, then a reload with signal', [], async p => {
    await reopen(p, 'fail'); await clearList(p); await reload(p); await autosave(p); }],
  ['6b as 6a, but another device saves and its snapshot arrives', [], async p => {
    await reopen(p, 'fail'); await clearList(p); await p.waitForTimeout(20); await otherSaves(p); await snapshotArrives(p); }],
  ['6a with one dismissed row', LEFT, async p => {
    await reopen(p, 'fail'); await dismiss(p); await reload(p); await autosave(p); }],
  ['6b with one dismissed row', LEFT, async p => {
    await reopen(p, 'fail'); await dismiss(p); await p.waitForTimeout(20); await otherSaves(p); await snapshotArrives(p); }],
];

// ── A row edited elsewhere is kept, whichever device saves first ─────────────
const EDITED = [
  ['ticked here after a clear elsewhere', ['Manual item (ticked)'], async p => {
    await otherClears(p); await p.evaluate(() => toggleGroceryItem(1)); await settle(p); }],
  ['7a ticked elsewhere and saved first; clear here', ['Manual item (ticked)'], async p => {
    await otherSaves(p, { groceryList: TICKED }); await clearList(p); }],
  ['7b clear pending; quantity changed elsewhere; signed-in reload', ['Manual item x9'], async p => {
    await cloudDown(p, true); await clearList(p); await p.waitForTimeout(20);
    await otherSaves(p, { groceryList: NINE }); await reload(p); await autosave(p); }],
  ['7c clear pending; quantity changed elsewhere; snapshot arrives', ['Manual item x9'], async p => {
    await cloudDown(p, true); await clearList(p); await otherSaves(p, { groceryList: NINE });
    await push(p); await cloudDown(p, false); await autosave(p); }],
  ['7d clear while an earlier save is finishing, and the clear fails to save', ['Manual item (ticked)'], async p => {
    await otherSaves(p, { groceryList: TICKED }); await whileEarlierSaveFinishes(p, () => clearList(p)); }],
  // The same with one dismissed row, edited elsewhere.
  ['edited here after it was dismissed elsewhere', ['Manual item', 'Planned item', 'Suggested item (ticked)'], async p => {
    await otherSaves(p, { groceryList: [MANUAL, PLANNED] }); await p.evaluate(() => toggleGroceryItem(3)); await settle(p); }],
  ['7a with one dismissed row', ['Manual item', 'Planned item', 'Suggested item x9'], async p => {
    await otherSaves(p, { groceryList: SUGGESTED_NINE }); await dismiss(p); }],
  ['7b with one dismissed row', ['Manual item', 'Planned item', 'Suggested item x9'], async p => {
    await cloudDown(p, true); await dismiss(p); await p.waitForTimeout(20);
    await otherSaves(p, { groceryList: SUGGESTED_NINE }); await reload(p); await autosave(p); }],
  ['7c with one dismissed row', ['Manual item', 'Planned item', 'Suggested item x9'], async p => {
    await cloudDown(p, true); await dismiss(p); await otherSaves(p, { groceryList: SUGGESTED_NINE });
    await push(p); await cloudDown(p, false); await autosave(p); }],
  ['7d with one dismissed row', ['Manual item', 'Planned item', 'Suggested item x9'], async p => {
    await otherSaves(p, { groceryList: SUGGESTED_NINE }); await whileEarlierSaveFinishes(p, () => dismiss(p)); }],
];

// ── Nothing wanted is lost ───────────────────────────────────────────────────
const KEEP = [
  ['reopened with no signal, row added here; a snapshot with another new row arrives', [...ALL, LOCAL.name, ADDED.name], async p => {
    await reopen(p, 'fail'); await addHere(p, LOCAL);
    await otherSaves(p, { groceryList: [...ROWS, ADDED] }); await snapshotArrives(p); }],
  ['a save while the opening cloud read is still waiting; reload', ALL, async p => {
    await reopen(p, 'hang'); await p.evaluate(() => saveData()); await reload(p); await autosave(p); }],
  ['row added elsewhere survives a clear here', [ADDED.name], async p => {
    await otherSaves(p, { groceryList: [...ROWS, ADDED] }); await clearList(p); }],
  ['row added here offline survives a reload', [...ALL, LOCAL.name], async p => {
    await cloudDown(p, true); await addHere(p, LOCAL); await reload(p); await autosave(p); }],
  ['row added here, not yet synced, survives a newer snapshot', [...ALL, LOCAL.name], async p => {
    await cloudDown(p, true); await addHere(p, LOCAL); await otherSaves(p); await push(p); await cloudDown(p, false); await autosave(p); }],
  ['first open after upgrade has no saved baseline: every row is kept', ALL, async p => {
    await cloudDown(p, true); await clearList(p);
    await p.evaluate(() => { const c = JSON.parse(localStorage.getItem(STORAGE_KEY)); delete c.cloudBaseline.groceryList;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(c)); });
    await reload(p); await autosave(p); }],
];

for (const [group, cases] of [['removed', REMOVED], ['edit wins', EDITED], ['keep', KEEP]]) {
  for (const [title, expected, run, rows] of cases) {
    test(`${group}: ${title}`, async ({ context }) => {
      const page = await start(context, rows);
      await run(page);
      await expectRows(page, expected);
    });
  }
}

// ── Undo while this device's own save is unconfirmed ─────────────────────────
// The first tap's save reaches the cloud, but its reply is late or never comes. The second tap must win.
const toggle = page => page.evaluate(() => toggleGroceryItem(1));
async function lostReply(page) {
  await page.evaluate(() => { window.loseReply = true; toggleGroceryItem(1); });
  await settle(page);
  await page.evaluate(() => { window.loseReply = false; });
}
async function slowReply(page) {
  await page.evaluate(() => {
    window.holdReply = new Promise(done => { window.releaseReply = done; });
    window.before = cloud().version;
    toggleGroceryItem(1);
  });
  await page.waitForFunction(() => cloud().version > before);
}
async function release(page) {
  await page.evaluate(() => { releaseReply(); window.holdReply = null; });
  await settle(page);
}
// The row on the device and in the cloud, and whether its stocked link agrees with each pantry.
const rowState = page => page.evaluate(() => {
  const state = home => {
    const item = home.groceryList.find(r => r.id === 1);
    const lots = (home.pantry || []).filter(p => p.name === 'Manual item').map(p => String(p.id));
    return { checked: item?.checked, lots: lots.length,
      linked: item?.stocked ? lots.includes(String(item.stocked.pantryId)) : null };
  };
  return { device: state(AppState), cloud: state(cloud()) };
});
const UNTICKED = { checked: false, lots: 0, linked: null };
const TICKED_STATE = { checked: true, lots: 1, linked: true };
// A row already toggled and synced once, so it carries userSet before the steps under test.
async function toggledBefore(context) {
  const page = await start(context);
  await toggle(page); await settle(page);
  await toggle(page); await settle(page);
  expect(await rowState(page)).toEqual({ device: UNTICKED, cloud: UNTICKED });
  return page;
}
const UNDO = [
  ['reply slow: untick while the tick is still uploading', UNTICKED, async p => {
    await slowReply(p); await toggle(p); await release(p); await autosave(p); }],
  ['reply slow: untick, then tick again', TICKED_STATE, async p => {
    await slowReply(p); await toggle(p); await toggle(p); await release(p); await autosave(p); }],
  ['reply lost: untick', UNTICKED, async p => {
    await lostReply(p); await toggle(p); await settle(p); await autosave(p); }],
  ['reply lost: untick after another device saved something else', UNTICKED, async p => {
    await lostReply(p); await otherSaves(p); await toggle(p); await settle(p); await autosave(p); }],
  ['reply lost: untick offline, newer snapshot arrives', UNTICKED, async p => {
    await lostReply(p); await cloudDown(p, true); await toggle(p); await settle(p);
    await otherSaves(p); await push(p); await cloudDown(p, false); await autosave(p); }],
  ['reply lost: untick offline, then a reload', UNTICKED, async p => {
    await lostReply(p); await cloudDown(p, true); await toggle(p); await settle(p); await reload(p); await autosave(p); }],
];
for (const [title, want, run] of UNDO) {
  test(`own unconfirmed save, ${title}`, async ({ context }) => {
    const page = await toggledBefore(context);
    await run(page);
    expect(await rowState(page)).toEqual({ device: want, cloud: want });
  });
}

test('own unconfirmed save, reply slow: a clear while the tick is still uploading stays cleared', async ({ context }) => {
  const page = await start(context);
  await slowReply(page);
  await page.evaluate(() => showTab('grocery'));
  await page.locator('#clear-grocery').click();
  await page.locator('.confirm-ok-btn').click();
  await release(page);
  await autosave(page);
  await expectRows(page, []);
});

// ── Devices, tabs, accounts ──────────────────────────────────────────────────
test('clearing on one device, then opening a second device, does not bring the rows back', async ({ browser, baseURL }) => {
  // Two separate browser contexts: two devices, each with its own cache. The test carries the cloud between them.
  const contexts = [await browser.newContext({ baseURL, serviceWorkers: 'block' }), await browser.newContext({ baseURL, serviceWorkers: 'block' })];
  try {
    const first = await start(contexts[0]);
    const second = await start(contexts[1]);
    await cacheLocally(second); // the second device holds the full list, then is closed
    await clearList(first);
    const doc = await first.evaluate(() => cloud());
    await second.evaluate(d => setCloud(d), doc);
    await reload(second);
    await autosave(second);
    await expectRows(second, []);
  } finally {
    for (const context of contexts) await context.close();
  }
});

test('two tabs: one opened with no signal while the other saves; its clear keeps the new row only', async ({ context }) => {
  const a = await start(context);
  await cacheLocally(a);
  const b = await newPage(context);
  await b.addInitScript(() => { if (!sessionStorage.getItem('opened')) { sessionStorage.setItem('opened', '1'); sessionStorage.setItem('nextOpen', 'fail'); } });
  await b.addInitScript(fakeFirebase, { rows: ROWS, uid: UID });
  await b.goto('/index.html', LOADED);
  await b.waitForFunction(() => typeof AppState !== 'undefined' && householdBooted && signInMergePending === null && AppState.groceryList.length === 3);
  await addHere(a, ADDED); // tab A writes cloud, cached list and cached baseline
  await settle(a);
  await clearList(b); // tab B still holds the three rows with the baseline it opened with
  await reload(b);
  await autosave(b);
  await expectRows(b, [ADDED.name]);
});

test('two accounts on one device: one account\'s list and baseline never remove the other\'s rows', async ({ context }) => {
  const page = await start(context);
  await cacheLocally(page);
  // Account B has the same row ids in its own cloud document; its first read fails, so it sees A's cache.
  await page.evaluate(rows => {
    localStorage.setItem('cloud:account-b', JSON.stringify({ ...cloud(), version: 7, groceryList: rows }));
    sessionStorage.setItem('account', 'account-b'); sessionStorage.setItem('nextOpen', 'fail');
  }, ROWS);
  await page.reload(LOADED);
  await page.waitForFunction(() => typeof AppState !== 'undefined' && householdBooted && signInMergePending === null && AppState.groceryList.length === 3);
  await clearList(page); // clears the cached (account A) list shown to B while offline
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem(STORAGE_KEY)).cloudBaseline?.groceryList)).toBeUndefined();
  await reload(page);
  await autosave(page);
  await expectRows(page, ALL); // B's rows are all still there
});

test('signed out, clear, then sign in: the rows stay cleared', async ({ context }) => {
  const page = await start(context);
  await cacheLocally(page);
  await page.evaluate(() => sessionStorage.setItem('account', 'none'));
  await page.reload(LOADED);
  await page.waitForFunction(() => typeof AppState !== 'undefined' && householdBooted && !AppState.currentUser && AppState.groceryList.length === 3);
  await clearList(page);
  await page.evaluate(() => sessionStorage.removeItem('account'));
  await reload(page);
  await autosave(page);
  await expectRows(page, []);
});

// ── The list and its baseline stay paired ────────────────────────────────────
test('invariant: a tab that has not taken a list holds no Shop baseline and writes none', async ({ context }) => {
  const page = await start(context);
  await reopen(page, 'hang'); // boot defaults: an empty list, nothing read yet
  const state = await page.evaluate(() => {
    saveData();
    return { list: AppState.groceryList.length, held: shopBaselineRows() ?? null,
      cached: JSON.parse(localStorage.getItem(STORAGE_KEY)).cloudBaseline?.groceryList ?? null };
  });
  expect(state).toEqual({ list: 0, held: null, cached: null });
});

test('invariant: a failed first read takes the cached list and its baseline together', async ({ context }) => {
  const page = await start(context);
  await reopen(page, 'fail');
  expect(await page.evaluate(() => {
    const held = shopBaselineRows().map(r => r.name).sort();
    saveData();
    return { held, cached: JSON.parse(localStorage.getItem(STORAGE_KEY)).cloudBaseline.groceryList.map(r => r.name).sort() };
  })).toEqual({ held: [...ALL].sort(), cached: [...ALL].sort() });
});

// ── Restore Backup and Import after a clear ──────────────────────────────────
async function restore(page) {
  await page.evaluate(() => restoreBackup());
  await page.locator('.confirm-ok-btn').click();
  await settle(page);
}
async function importFile(page, data) {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => importData());
  await (await chooser).setFiles({ name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  await page.locator('.confirm-ok-btn').click();
  await settle(page);
}

for (const [title, clear] of [['a clear made here', clearList], ['a clear elsewhere this device has not heard of', otherClears]]) {
  test(`Restore Backup after ${title}: the restored rows stay`, async ({ context }) => {
    const page = await start(context);
    await page.evaluate(() => createBackup('synthetic'));
    await clear(page);
    await restore(page);
    await autosave(page);
    await expectRows(page, ALL);
  });
  test(`Import after ${title}: the imported rows stay`, async ({ context }) => {
    const page = await start(context);
    await clear(page);
    await importFile(page, { groceryList: ROWS });
    await autosave(page);
    await expectRows(page, ALL);
  });
}
