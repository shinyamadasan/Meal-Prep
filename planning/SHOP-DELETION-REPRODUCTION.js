// AP-MP-20261224-107. Evidence only, not part of the test suite: it shows CURRENT behaviour, bugs included.
// Synthetic data, fake Firebase, local server, every other origin blocked. See SHOP-DELETION-SYNC.md.
//
//   node planning/SHOP-DELETION-REPRODUCTION.js          every case
//   node planning/SHOP-DELETION-REPRODUCTION.js 6a 6b    only cases whose title starts with one of these
//
// Every case runs three ways: today (the app as it is), fixed (the proposed merge, option A) and records
// (the obvious alternative, option B: 'groceryList' added to TOMBSTONE_KEYS and nothing else).
// The last two replace functions inside the test page only; app.js is not changed.
// Exit code 1 means a case gave a different result from the one recorded here.
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('@playwright/test');

const MODES = ['today', 'fixed', 'records'];
const AT_ONCE = Number(process.env.SHOP_REPRO_PAGES) || 4; // pages open together
const ONLY = process.argv.slice(2);
const LOADED = { waitUntil: 'domcontentloaded' }; // every case then waits for the app itself
const PORT = Number(process.env.SHOP_REPRO_PORT) || 47917; // not LOCAL_APP_PORT: a suite may be running on it
const ORIGIN = 'http://127.0.0.1:' + PORT;

const row = (id, name, extra) => ({ id, name, category: 'Vegetable', quantity: 2, unit: 'pcs', checked: false, ...extra });
const MANUAL = row(1, 'Manual item', { custom: true });
const PLANNED = row(2, 'Planned item', { sources: ['Synthetic recipe (2 servings)'] });
const SUGGESTED = row(3, 'Suggested item', { custom: true, fromStaple: true, suggested: true, suggestedReason: 'low stock' });
const ROWS = [MANUAL, PLANNED, SUGGESTED];
const ALL = ROWS.map(r => r.name);

// Runs in the page before app.js. The fake cloud and the device cache survive a reload.
function fakeFirebase([rows, mode]) {
  const copy = v => JSON.parse(JSON.stringify(v));
  if (!sessionStorage.getItem('cloud')) {
    localStorage.clear();
    const doc = { version: 5, lastSaved: '2026-12-01T00:00:00.000Z', recipes: [], pantry: [], cookedMeals: [], deletions: {}, groceryList: rows };
    sessionStorage.setItem('cloud', JSON.stringify(doc));
  }
  for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(k, '1');
  // How the cloud read behaves on this open only: 'fail' (no signal) or 'hang' (no answer yet).
  const opening = sessionStorage.getItem('nextOpen');
  sessionStorage.removeItem('nextOpen');
  if (opening) window.cloudDown = true;
  window.cloud = () => JSON.parse(sessionStorage.getItem('cloud'));
  window.setCloud = doc => sessionStorage.setItem('cloud', JSON.stringify(doc));
  const snap = () => { const doc = window.cloud(); return { exists: () => true, data: () => copy(doc) }; };
  window.firebase = {
    auth: {}, db: {}, doc: () => ({}), collection: () => ({}), setDoc: async () => {},
    getDocs: async () => ({ forEach() {} }), getDoc: async () => {
      if (opening === 'hang') return new Promise(() => {});
      if (window.cloudDown) throw new Error('synthetic: cloud unreachable');
      return snap();
    },
    onAuthStateChanged: (_auth, cb) => setTimeout(() => { window.installVariant(mode); cb({ uid: 'synthetic-shop' }); }, 0),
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

// The proposed rule (option A in the design): merge Shop rows three-way against the last cloud copy this device saw.
function defineVariants() {
  window.installVariant = mode => {
    window.variant = mode;
    if (mode === 'records') TOMBSTONE_KEYS.push('groceryList');
    if (mode !== 'fixed') return;
    const plain = r => { if (!r) return r; const { updatedAt, ...rest } = r; return rest; };
    const index = rows => new Map((rows || []).map(r => [String(r.id), r]));
    window.mergeGroceryRows = (remote, local, baseline) => {
      if (!Array.isArray(baseline)) return unionById(local, remote); // no baseline: keep everything, as today
      const [r, l, b] = [index(remote), index(local), index(baseline)];
      return [...new Set([...r.keys(), ...l.keys()])].map(id => {
        if (pantrySyncEqual(plain(l.get(id)), plain(b.get(id)))) return r.get(id);
        if (!l.has(id)) return editedElsewhere(r.get(id), b.get(id)) ? r.get(id) : null; // removed here
        return l.get(id);
      }).filter(Boolean);
    };
    // Removed here, but the cloud's row differs from the one this device last saw: the edit wins.
    const editedElsewhere = (remote, before) => !!remote && !!before && !pantrySyncEqual(plain(remote), plain(before));
    // The baseline of the Shop list this tab holds. It changes only when the list does: on an accepted cloud
    // copy (rememberPantryCloud, below), or when the tab takes the cached list because the cloud read failed.
    let shopBaseline = null;
    const seen = () => shopBaseline && shopBaseline.uid === AppState.currentUser?.uid ? shopBaseline.rows : undefined;
    const fromCache = loadFromLocalStorage;
    loadFromLocalStorage = () => {
      const saved = (JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}).cloudBaseline;
      const out = fromCache();
      shopBaseline = Array.isArray(saved?.groceryList) ? { uid: saved.uid, rows: saved.groceryList } : null;
      return out;
    };
    // 1. Save conflict. The baseline is the one held when the save started: saveToFirestore() reaches
    // runTransaction() without waiting, and merges right after each read.
    let savingBaseline;
    const transact = window.firebase.runTransaction;
    window.firebase.runTransaction = (db, action) => {
      const atStart = seen();
      return transact(db, tx => action({ ...tx, get: async ref => {
        const doc = await tx.get(ref);
        savingBaseline = atStart;
        return doc;
      } }));
    };
    const conflict = mergeCloudConflict;
    mergeCloudConflict = (remote, local) => Object.assign(conflict(remote, local),
      { groceryList: mergeGroceryRows(remote.groceryList, local.groceryList, savingBaseline) });
    // The same rule after a commit, for a row removed here while that save was still running.
    const reconcile = reconcileCommittedFields;
    reconcileCommittedFields = (remote, baseline) => {
      const changed = reconcile(remote, baseline);
      const [here, before] = [index(AppState.groceryList), index(baseline.groceryList)];
      const kept = (remote.groceryList || []).filter(r => !here.has(String(r.id)) && editedElsewhere(r, before.get(String(r.id))));
      if (kept.length) AppState.groceryList = [...AppState.groceryList, ...pantrySyncCopy(kept)];
      return changed || kept.length > 0;
    };
    // 2. Signed-in reload: the baseline is saved with this device's cache.
    const forCache = cloudBaselineForCache;
    cloudBaselineForCache = () => { const out = forCache(); if (out) out.groceryList = seen(); return out; };
    const cached = mergeCachedHouseholdEdits;
    mergeCachedHouseholdEdits = local => {
      const remote = pantrySyncCopy(AppState.groceryList);
      const out = cached(local), union = AppState.groceryList.length;
      const base = local.cloudBaseline?.uid === AppState.currentUser?.uid ? local.cloudBaseline?.groceryList : undefined;
      AppState.groceryList = mergeGroceryRows(remote, local.groceryList, base);
      out.after += AppState.groceryList.length - union;
      return out;
    };
    // 3. Newer realtime snapshot: merge, but remember the cloud's own rows as the baseline.
    const raw = new WeakMap(), effective = effectiveCloudData, remember = rememberPantryCloud;
    effectiveCloudData = data => {
      const out = effective(data);
      if (!out || !AppState.cloudReady || (out.version || 0) <= AppState.dataVersion) return out;
      const merged = Object.assign({}, out, { groceryList: mergeGroceryRows(out.groceryList, AppState.groceryList, seen()) });
      raw.set(merged, out);
      return merged;
    };
    rememberPantryCloud = (rows, dels, version, data) => {
      const own = raw.get(data) || data;
      remember(rows, dels, version, own);
      if (own) shopBaseline = { uid: AppState.currentUser.uid, rows: pantrySyncCopy(own.groceryList || []) };
    };
  };
}

const ready = page => page.waitForFunction(() => typeof AppState !== 'undefined' && AppState.cloudReady === true &&
  document.getElementById('dashboard')?.children.length > 0);
// The app's own save, awaited until no transaction is in flight.
const settle = page => page.waitForFunction(() => AppState.syncStatus !== 'saving');
// Rows by name, marked when ticked or when the quantity is not the starting 2.
const names = page => page.evaluate(() => {
  const label = r => r.name + (r.checked ? ' (ticked)' : '') + (r.quantity !== 2 ? ' x' + r.quantity : '');
  return { device: AppState.groceryList.map(label).sort(), cloud: (cloud().groceryList || []).map(label).sort() };
});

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
// Another device clears the list. With option B, a new enough device also writes the deletion records.
const otherClears = async (page, oldApp) => otherSaves(page, await page.evaluate(old => {
  if (variant !== 'records' || old) return { groceryList: [] };
  const at = new Date().toISOString(), doc = cloud();
  return { groceryList: [], deletions: { ...doc.deletions, groceryList: Object.fromEntries(doc.groceryList.map(r => [r.id, at])) } };
}, !!oldApp));
const reload = async page => { await page.reload(LOADED); await ready(page); await settle(page); };
const autosave = async page => { await page.evaluate(() => autosaveChangedHousehold()); await settle(page); };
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
// Another tab on this device received and saved a new row: the cloud, the cached list and its baseline have it.
const otherTabSaves = async (page, added) => {
  await otherSaves(page, { groceryList: [...ROWS, added] });
  await page.evaluate(r => {
    const cache = JSON.parse(localStorage.getItem(STORAGE_KEY));
    cache.groceryList.push(r);
    if (cache.cloudBaseline.groceryList) cache.cloudBaseline.groceryList.push(r);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  }, added);
};
const cloudDown = (page, down) => page.evaluate(d => { window.cloudDown = d; }, down);

const ADDED = row(9, 'Added elsewhere', { custom: true });
const LOCAL = row(8, 'Added here', { custom: true });
const SIX = [1, 2, 3, 4, 5, 6].map(n => row(n, 'Item ' + n, { custom: true }));
// 'Manual item' as another device saved it, with the other rows untouched.
const TICKED = [{ ...MANUAL, checked: true, userSet: true }, PLANNED, SUGGESTED];
const NINE = [{ ...MANUAL, quantity: 9 }, PLANNED, SUGGESTED];
const LEFT = ['Manual item', 'Planned item'];

// The rows expected on the device AND in the cloud, per variant. No `records` entry means the same as `fixed`.
const CASES = [
  ['control: clear, nobody else saved', { today: [], fixed: [] }, async p => { await clearList(p); }],
  ['control: clear, then reload', { today: [], fixed: [] }, async p => { await clearList(p); await reload(p); }],

  ['1a clear; another device saved first', { today: ALL, fixed: [] },
    async p => { await otherSaves(p); await clearList(p); }],
  ['1b clear; a chat write saved first (pantry + version only)', { today: ALL, fixed: [] },
    async p => { await otherSaves(p, { pantry: [] }); await clearList(p); }],
  ['1c dismiss one row; another device saved first', { today: ALL, fixed: LEFT },
    async p => { await otherSaves(p); await dismiss(p); }],

  ['1d as 1a, and the other save only restamped the rows (updatedAt)', { today: ALL, fixed: [] },
    async p => { await otherSaves(p, { groceryList: ROWS.map(r => ({ ...r, updatedAt: new Date().toISOString() })) });
      await p.waitForTimeout(20); await clearList(p); }],

  ['2a clear never reached the cloud; signed-in reload', { today: ALL, fixed: [] },
    async p => { await cloudDown(p, true); await clearList(p); await reload(p); await autosave(p); }],
  ['2b dismiss never reached the cloud; signed-in reload', { today: ALL, fixed: LEFT },
    async p => { await cloudDown(p, true); await dismiss(p); await reload(p); await autosave(p); }],

  ['2c clear never reached the cloud; another device saved later; signed-in reload', { today: ALL, fixed: [], records: ALL },
    async p => { await cloudDown(p, true); await clearList(p); await p.waitForTimeout(20);
      await otherSaves(p); await reload(p); await autosave(p); }],

  ['3a clear pending; another device\'s snapshot arrives', { today: ALL, fixed: [] },
    async p => { await cloudDown(p, true); await clearList(p); await otherSaves(p);
      await p.evaluate(() => pushSnapshot()); await cloudDown(p, false); await autosave(p); }],

  ['4a list cleared elsewhere while this device was closed; it opens', { today: ALL, fixed: [] },
    async p => { await p.evaluate(() => saveToLocalStorage()); await otherClears(p); await reload(p); await autosave(p); }],
  ['4b list cleared elsewhere; this device saves before the snapshot', { today: ALL, fixed: [] },
    async p => { await otherClears(p);
      await p.evaluate(() => { AppState.nutritionGoals.calories = 1999; return saveData(); }); }],
  ['4c as 4a, but the device that cleared runs the app version before the fix', { today: ALL, fixed: [], records: ALL },
    async p => { await p.evaluate(() => saveToLocalStorage()); await otherClears(p, true); await reload(p); await autosave(p); }],

  ['5  clear of 6 rows; another device saved first', { today: SIX.map(r => r.name), fixed: [], records: SIX.map(r => r.name) },
    async p => { await otherSaves(p); await clearList(p); }, SIX],

  ['6a reopened with no signal, clear, then a reload with signal', { today: ALL, fixed: [] },
    async p => { await reopen(p, 'fail'); await clearList(p); await reload(p); await autosave(p); }],
  ['6b as 6a, but another device saves and its snapshot arrives instead of a reload', { today: ALL, fixed: [], records: ALL },
    async p => { await reopen(p, 'fail'); await clearList(p); await p.waitForTimeout(20);
      await otherSaves(p); await snapshotArrives(p); }],

  ['keep: reopened with no signal, row added here; a snapshot with another new row arrives',
    { today: [...ALL, LOCAL.name, ADDED.name], fixed: [...ALL, LOCAL.name, ADDED.name] },
    async p => { await reopen(p, 'fail');
      await p.evaluate(r => { AppState.groceryList.push(r); return saveData(); }, LOCAL);
      await otherSaves(p, { groceryList: [...ROWS, ADDED] }); await snapshotArrives(p); }],
  ['keep: reopened with no signal; another tab saves a new row; clear here; reload', { today: [...ALL, ADDED.name], fixed: [ADDED.name] },
    async p => { await reopen(p, 'fail'); await otherTabSaves(p, ADDED); await clearList(p); await reload(p); await autosave(p); }],
  ['keep: a save while the opening cloud read is still waiting; reload', { today: ALL, fixed: ALL },
    async p => { await reopen(p, 'hang'); await p.evaluate(() => saveData()); await reload(p); await autosave(p); }],
  ['keep: row added elsewhere survives a clear here', { today: [...ALL, ADDED.name], fixed: [ADDED.name] },
    async p => { await otherSaves(p, { groceryList: [...ROWS, ADDED] }); await clearList(p); }],
  ['keep: row added here offline survives a reload', { today: [...ALL, LOCAL.name], fixed: [...ALL, LOCAL.name] },
    async p => { await cloudDown(p, true);
      await p.evaluate(r => { AppState.groceryList.push(r); return saveData(); }, LOCAL); await reload(p); await autosave(p); }],
  ['keep: first open after upgrade has no saved baseline', { today: ALL, fixed: ALL, records: [] },
    async p => { await cloudDown(p, true); await clearList(p);
      await p.evaluate(() => { const c = JSON.parse(localStorage.getItem(STORAGE_KEY)); delete c.cloudBaseline.groceryList;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(c)); });
      await reload(p); await autosave(p); }],
  ['keep: row ticked here survives a clear elsewhere', { today: ['Manual item (ticked)', ...LEFT.slice(1), 'Suggested item'], fixed: ['Manual item (ticked)'], records: [] },
    async p => { await otherClears(p);
      await p.evaluate(() => toggleGroceryItem(1)); await settle(p); }],

  // The other order: the edit elsewhere is saved first, and the clear comes from a device that has not seen it.
  ['7a row ticked elsewhere and saved first; clear here', { today: ['Manual item (ticked)', 'Planned item', 'Suggested item'], fixed: ['Manual item (ticked)'], records: [] },
    async p => { await otherSaves(p, { groceryList: TICKED }); await clearList(p); }],
  ['7b clear pending; quantity changed elsewhere and saved; signed-in reload', { today: ['Manual item x9', 'Planned item', 'Suggested item'], fixed: ['Manual item x9'], records: ['Manual item x9', 'Planned item', 'Suggested item'] },
    async p => { await cloudDown(p, true); await clearList(p); await p.waitForTimeout(20);
      await otherSaves(p, { groceryList: NINE }); await reload(p); await autosave(p); }],
  ['7c as 7b, but the update arrives instead of a reload', { today: ['Manual item x9', 'Planned item', 'Suggested item'], fixed: ['Manual item x9'], records: [] },
    async p => { await cloudDown(p, true); await clearList(p); await otherSaves(p, { groceryList: NINE });
      await p.evaluate(() => pushSnapshot()); await cloudDown(p, false); await autosave(p); }],
  ['7d row ticked elsewhere; clear here while an earlier save is finishing, and the clear itself fails to save', { today: [], fixed: ['Manual item (ticked)'], records: [] },
    async p => { await otherSaves(p, { groceryList: TICKED });
      await p.evaluate(() => {
        window.holdReply = new Promise(done => { window.releaseReply = done; });
        const before = cloud().version;
        AppState.nutritionGoals.calories = 1999;
        window.earlierSave = saveData();
        window.earlierCommitted = () => cloud().version > before;
      });
      await p.waitForFunction(() => earlierCommitted());
      await cloudDown(p, true); await clearList(p);
      await p.evaluate(() => { releaseReply(); window.holdReply = null; return earlierSave; });
      await cloudDown(p, false); await autosave(p); }],
  ['cost: own tick was saved but the reply was lost; clear here', { today: ['Manual item (ticked)', 'Planned item', 'Suggested item'], fixed: ['Manual item (ticked)'], records: [] },
    async p => { await p.evaluate(async () => { window.loseReply = true; toggleGroceryItem(1); });
      await settle(p); await p.evaluate(() => { window.loseReply = false; }); await clearList(p); }]
];

// Low-stock suggestions are created again on purpose. The id tells the two apart: resurrection brings the
// same id back, replenishment makes a new one.
async function replenishment(page) {
  return page.evaluate(() => {
    const staple = { id: 'syn-rice', name: 'Synthetic staple', category: 'Pantry', staple: true, stockLevel: 'low' };
    const db = INGREDIENT_DB.find(i => i.minStockQty != null && !i.isStaple);
    const counted = { id: 'syn-counted', name: db.name, category: db.category, quantity: 0.0001, unit: db.unit, staple: false };
    AppState.pantry = [staple, counted];
    AppState.groceryList = [{ id: 1, name: 'Manual item', category: 'Other', quantity: 1, unit: 'pcs', custom: true }];
    checkAndReplenishLowStock();
    const find = name => AppState.groceryList.find(r => r.name === name);
    const before = AppState.groceryList.map(r => r.id);
    const firstIds = [find(staple.name)?.id, find(counted.name)?.id];
    AppState.groceryList = []; // what Clear List does
    checkAndReplenishLowStock();
    const out = {
      suggestedBeforeClear: firstIds.filter(id => id != null).length,
      afterClear: AppState.groceryList.map(r => r.suggestedReason),
      anyOldIdBack: AppState.groceryList.some(r => before.includes(r.id)),
      manualBack: !!find('Manual item')
    };
    dismissSuggestedGroceryItem(find(staple.name).id);
    dismissSuggestedGroceryItem(find(counted.name).id);
    checkAndReplenishLowStock();
    out.stapleBackAfterDismiss = !!find(staple.name);
    out.countedBackAfterDismiss = !!find(counted.name);
    return out;
  });
}

const REPLENISHED = { suggestedBeforeClear: 2, afterClear: ['low stock', 'low stock'], anyOldIdBack: false, manualBack: false,
  stapleBackAfterDismiss: false, countedBackAfterDismiss: false };

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'tests', 'static-server.js')],
    { env: { ...process.env, LOCAL_APP_PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  let browser, wrong = 0;
  try {
    await new Promise((resolve, reject) => { server.stdout.once('data', resolve);
      server.once('exit', code => reject(new Error('static server exited: ' + code))); });
    browser = await chromium.launch();
    const open = async (mode, rows) => {
      const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.route('**/*', r => r.request().url().startsWith(ORIGIN + '/') ? r.continue() : r.abort());
      await page.addInitScript(defineVariants);
      await page.addInitScript(fakeFirebase, [rows, mode]);
      await page.goto(ORIGIN + '/index.html', LOADED);
      await ready(page);
      await settle(page);
      return page;
    };
    const show = list => list.length ? list.join(', ') : '(empty)';
    const wanted = title => !ONLY.length || ONLY.some(start => title.startsWith(start));
    const jobs = CASES.filter(([title]) => wanted(title)).flatMap(([title, expected, run, rows]) => MODES.map(mode => async () => {
      const page = await open(mode, rows || ROWS);
      await run(page);
      const got = await names(page);
      await page.context().close();
      const want = JSON.stringify([...(expected[mode] || expected.fixed)].sort());
      const same = JSON.stringify(got.device) === want && JSON.stringify(got.cloud) === want;
      return { title, mode, same, text: `device: ${show(got.device)} | cloud: ${show(got.cloud)}` };
    }));
    if (wanted('low-stock')) jobs.push(async () => {
      const page = await open('today', ROWS);
      const got = await replenishment(page);
      await page.context().close();
      return { title: 'low-stock suggestions after a clear and after a dismissal', mode: 'today',
        same: JSON.stringify(got) === JSON.stringify(REPLENISHED), text: JSON.stringify(got) };
    });
    if (!jobs.length) throw new Error('no case title starts with: ' + ONLY.join(', '));
    const results = new Array(jobs.length);
    let next = 0;
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (next < jobs.length) { const i = next++; results[i] = await jobs[i](); }
    }));
    let title;
    for (const r of results) {
      if (r.title !== title) console.log('\n' + (title = r.title));
      if (!r.same) wrong++;
      console.log(`  ${r.mode.padEnd(8)}${r.same ? '' : 'DIFFERENT '}${r.text}`);
    }
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
  console.log('\n' + (wrong ? wrong + ' case(s) differ from the recorded result' : 'every case as recorded'));
  process.exitCode = wrong ? 1 : 0;
})().catch(error => { console.error(error); process.exitCode = 1; });
