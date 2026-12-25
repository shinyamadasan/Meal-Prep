const { test, expect } = require('@playwright/test');
const { importAcceptedBridge } = require('./support/accepted-bridge');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
// Recorded current-main source, not a claim about current production bytes.
const PRIOR_MAIN = '0aaa27064dfa05039a77adf0f2574b62dfaf5a89';
// Main on 2026-12-24; must contain every asset in SHELL_ASSETS.
const RUNTIME_REF = '492f4826634414b05956350a52478081a968f4d6';
const TODAY = '2026-12-02';
const frozen = { id: 'release-chicken', name: 'Chicken Breast', category: 'Protein', quantity: 1, unit: 'kg',
  storage: 'freezer', purchaseDate: '2026-11-27', shelfLifeDays: 90, foodType: 'raw-poultry',
  fridgeDaysUsed: 0, frozenOn: '2026-11-27', historyPurchaseDate: '2026-11-27',
  historyAt: '2026-11-27T12:00:00.000Z', updatedAt: '2026-11-27T12:00:00.000Z' };
const thawed = { ...frozen, storage: 'fridge', shelfLifeDays: 2, fridgeDaysUsed: 1, fridgeSince: '2026-12-01',
  thawMethod: 'cold-water', historyAt: '2026-12-01T12:00:00.000Z', updatedAt: '2026-12-01T12:00:00.000Z' };

async function open(page, prior = false) {
  await page.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  if (prior) for (const asset of ['index.html', 'app.js']) {
    const body = execFileSync('git', ['show', PRIOR_MAIN + ':' + asset], { cwd: ROOT, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
    await page.route('**/' + asset, (route) => route.fulfill({ body, contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/html' }));
  }
  await page.clock.setFixedTime(new Date(TODAY + 'T12:00:00'));
  await page.addInitScript(() => {
    for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(key, '1');
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof AppState !== 'undefined' && typeof saveData === 'function');
}

for (const prior of [false, true]) test(`${prior ? 'prior main' : 'combined candidate'} preserves new history through local save/reload`, async ({ page }) => {
  await open(page, prior);
  await page.evaluate((row) => { AppState.pantry = [row]; saveData(); }, thawed);
  await page.reload();
  await page.waitForFunction(() => typeof AppState !== 'undefined' && AppState.pantry.some((p) => p.id === 'release-chicken'));
  const row = await page.evaluate(() => AppState.pantry.find((p) => p.id === 'release-chicken'));
  expect(row).toEqual(thawed);
});

for (const prior of [false, true]) test(`${prior ? 'prior main' : 'combined candidate'} rollback reading of a carried preparation clock`, async ({ page }) => {
  await open(page, prior);
  // A valid last-day preparation on Dec 1 has a new purchase date but carries two used raw days.
  const prepared = { ...thawed, purchaseDate: '2026-12-01', historyPurchaseDate: '2026-12-01',
    fridgeDaysUsed: 2, thawMethod: 'fridge' };
  delete prepared.frozenOn;
  const result = await page.evaluate((row) => ({ available: pantryLotAvailable(row), signal: pantryDateSignal(row) }), prepared);
  // This passing comparison documents a rollback hazard, not approval to use the old client.
  expect(result.available).toBe(prior);
  if (!prior) expect(result.signal.kind).toBe('expired');
});

test('Phase 1-only shared reader is also an unsafe rollback for carried preparation clocks', () => {
  const source = execFileSync('git', ['show', '54b1a78:shared/foodSafety.js'], { cwd: ROOT, encoding: 'utf8' });
  const prior = vm.runInNewContext(source + '\n;globalThis.MealPrepFoodSafety');
  const row = { ...thawed, purchaseDate: '2026-12-01', historyPurchaseDate: '2026-12-01', fridgeDaysUsed: 2, thawMethod: 'fridge' };
  delete row.frozenOn;
  expect(prior.pantryLotAvailable(row, TODAY)).toBe(true);
});

test('RELEASE GATE: stale app save must preserve newer chat thaw, stock and ledger', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async ({ frozen, thawed }) => {
    let cloud = { version: 10, pantry: [frozen], recipes: [], cookedMeals: [], mealConsumptions: [], deletions: {} };
    let writes = 0, reads = 0;
    const snap = () => ({ exists: () => true, data: () => JSON.parse(JSON.stringify(cloud)) });
    window.firebase = { db: {}, doc: () => ({}), collection: () => ({}),
      getDoc: async () => { reads++; return snap(); }, getDocs: async () => ({ forEach() {} }),
      runTransaction: async (_db, callback) => callback({ get: async () => snap(), set: (_ref, data) => { cloud = JSON.parse(JSON.stringify(data)); writes++; } }) };
    AppState.currentUser = { uid: 'synthetic-release-owner' };
    // Actual mock cloud read precedes cloudReady; never bypass the before-read write guard.
    const loaded = await loadFromFirestore();
    if (loaded !== 'loaded' || reads < 1) throw new Error('Mock cloud baseline was not read.');
    AppState.cloudReady = true; AppState.isOnline = true;
    const fact = { id: 'mc_00000000-0000-4000-8000-000000000001', cookedMealId: 'cm_release', recipeId: null,
      mealName: 'Synthetic dinner', portionsConsumed: 1, consumedAt: '2026-12-01T12:00:00.000Z' };
    cloud = { ...cloud, version: 11, pantry: [{ ...thawed, quantity: 0.5 }], mealConsumptions: [fact] };
    AppState.nutritionGoals.calories = 2101; // unrelated app edit triggers real transaction path
    const saved = await saveToFirestore();
    return { loaded, reads, writes, saved, row: cloud.pantry[0], facts: cloud.mealConsumptions,
      available: pantryLotAvailable(cloud.pantry[0]) };
  }, { frozen, thawed });
  expect(result.loaded).toBe('loaded'); expect(result.writes).toBe(1); expect(result.saved).toBe(true);
  expect(result.facts).toHaveLength(1);
  // Intentionally hard gating assertions: retain failures until an authorized sync repair exists.
  expect(result.row, 'newer chat state must survive an unrelated stale app save').toMatchObject({ quantity: 0.5, storage: 'fridge', fridgeDaysUsed: 1, thawMethod: 'cold-water' });
  expect(result.available).toBe(false);
});

test('RELEASE GATE: bridge-created ground meat must not be offered as usable by the app after its strict limit', async ({ page }) => {
  await open(page);
  const { listInventoryWithSafety } = await importAcceptedBridge('inventory');
  const row = { id: 'release-mince', name: 'Pork mince', foodType: 'raw-meat', category: 'Protein', quantity: 1,
    unit: 'kg', storage: 'fridge', purchaseDate: '2026-11-29', shelfLifeDays: 3, updatedAt: '2026-11-29T12:00:00.000Z' };
  const bridge = listInventoryWithSafety([row], TODAY)[0].safety;
  const app = await page.evaluate((row) => ({ usable: pantryLotAvailable(row), signal: pantryDateSignal(row) }), row);
  expect(bridge.usable).toBe(false); // hand-checked boundary: three elapsed days exceeds two-day ground-meat limit
  expect(app.usable, 'app must not call bridge-expired ground meat usable').toBe(bridge.usable);
});

test('future production smoke is explicitly gated and GET-only with credential-free mocked requests', async () => {
  const { verifyRelease } = await import('../tools/release-readiness-smoke.mjs');
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url: String(url), options });
    const parsed = new URL(url);
    if (parsed.hostname === 'app.test') return new Response(execFileSync('git', ['show', RUNTIME_REF + ':' + parsed.pathname.replace('/app/', '')], { cwd: ROOT, maxBuffer: 4 * 1024 * 1024 }));
    if (parsed.pathname.includes('oauth-protected-resource')) return Response.json({ resource: 'https://worker.test/mcp',
      authorization_servers: ['https://worker.test'], scopes_supported: ['mealprep:read'] });
    if (parsed.pathname.includes('well-known')) return Response.json({ issuer: 'https://worker.test', scopes_supported: ['mealprep:read', 'mealprep:write'],
      code_challenge_methods_supported: ['S256'], authorization_endpoint: 'https://worker.test/authorize', token_endpoint: 'https://worker.test/oauth/token' });
    return new Response('', { status: 401, headers: { 'www-authenticate': 'Bearer' } });
  };
  const options = { rootDir: ROOT, runtimeRef: RUNTIME_REF, appBase: 'https://app.test/app/', workerBase: 'https://worker.test/', fetchImpl };
  await expect(verifyRelease(options)).rejects.toThrow('authorization'); expect(requests).toHaveLength(0);
  const report = await verifyRelease({ ...options, approveReadOnly: true }); expect(report.ok).toBe(true);
  expect(requests).toHaveLength(16);
  for (const request of requests) expect(request.options).toMatchObject({ method: 'GET', credentials: 'omit', redirect: 'manual' });
  expect(requests.every((r) => !r.options.body && !r.options.headers.Authorization)).toBe(true);
  await expect(verifyRelease({ ...options, approveReadOnly: true, fetchImpl: async () => new Response('wrong bytes') })).rejects.toThrow('hash mismatch');
});

const gitAsset = (url) => execFileSync('git', ['show', RUNTIME_REF + ':' + new URL(url).pathname.replace('/app/', '')],
  { cwd: ROOT, maxBuffer: 8 * 1024 * 1024 });

test('release smoke checks every shell-manifest asset plus sw.js', async () => {
  const { ASSETS } = await import('../tools/release-readiness-smoke.mjs');
  const { SHELL_ASSETS } = await import('../tools/update-shell-manifest.mjs');
  const worker = require('node:fs').readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const manifest = JSON.parse(worker.match(/const SHELL_MANIFEST = (\{[\s\S]*?\});/)[1]);
  expect(ASSETS).toEqual([...SHELL_ASSETS, 'sw.js']);
  expect([...ASSETS].sort()).toEqual([...Object.keys(manifest).map((key) => key.slice(2)), 'sw.js'].sort());
});

test('app-only release smoke needs no Worker URL and reports the checks it did not run', async () => {
  const { ASSETS, verifyRelease } = await import('../tools/release-readiness-smoke.mjs');
  const requests = [];
  const fetchImpl = async (url, options) => { requests.push({ url: String(url), options }); return new Response(gitAsset(url)); };
  const options = { rootDir: ROOT, runtimeRef: RUNTIME_REF, appBase: 'https://app.test/app/', appOnly: true, fetchImpl };
  await expect(verifyRelease(options)).rejects.toThrow('authorization');
  await expect(verifyRelease({ ...options, approveReadOnly: true, workerBase: 'https://worker.test/' })).rejects.toThrow('App-only');
  await expect(verifyRelease({ ...options, approveReadOnly: true, appOnly: false })).rejects.toThrow();
  expect(requests).toHaveLength(0);
  const report = await verifyRelease({ ...options, approveReadOnly: true });
  expect(report).toMatchObject({ ok: true, scope: 'app-only', notRun: ['unauthenticated', 'oauth-metadata', 'resource-metadata'] });
  expect(report.checks.map((check) => check.asset)).toEqual(ASSETS);
  expect(requests.map((r) => r.url)).toEqual(ASSETS.map((asset) => 'https://app.test/app/' + asset));
  for (const { options: sent } of requests) {
    expect(sent).toMatchObject({ method: 'GET', credentials: 'omit', redirect: 'manual' });
    expect(sent.body).toBeUndefined(); expect(sent.headers.Authorization).toBeUndefined();
  }
});

test('release smoke fails when only shared/shoppingRead.js is stale', async () => {
  const { verifyRelease } = await import('../tools/release-readiness-smoke.mjs');
  const fetchImpl = async (url) => new Response(String(url).endsWith('/shared/shoppingRead.js') ? '// stale' : gitAsset(url));
  await expect(verifyRelease({ rootDir: ROOT, runtimeRef: RUNTIME_REF, appBase: 'https://app.test/app/', appOnly: true,
    approveReadOnly: true, fetchImpl })).rejects.toThrow('Asset hash mismatch: shared/shoppingRead.js');
});

// Every case stops before the first request, so nothing is contacted.
test('release smoke command line requires a Worker URL or --app-only, and authorization', () => {
  const run = (...args) => spawnSync(process.execPath, ['tools/release-readiness-smoke.mjs', '--app', 'https://app.test/app/', '--ref', RUNTIME_REF, ...args],
    { cwd: ROOT, encoding: 'utf8' });
  for (const args of [[], ['--app-only', '--worker', 'https://worker.test/']]) {
    const result = run(...args, '--approve-read-only');
    expect(result.status).toBe(1); expect(result.stderr).toContain('Required:');
  }
  const unapproved = run('--app-only');
  expect(unapproved.status).toBe(1); expect(unapproved.stderr).toContain('authorization is required');
});
