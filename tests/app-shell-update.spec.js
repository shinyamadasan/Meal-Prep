const { test, expect } = require('@playwright/test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { getRepairedRollbackAssets } = require('./support/repaired-rollback');

// Exercise actual SW install/update/offline behavior; the normal local project blocks SWs.
test.use({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });
const root = path.resolve(__dirname, '..');
const prior = '0aaa27064dfa05039a77adf0f2574b62dfaf5a89';
const files = ['index.html', 'app.js', 'style.css', 'sw.js', 'chart.min.js',
  'shared/readyFoodContract.js', 'shared/foodSafety.js', 'icon.svg', 'manifest.json'];
const currentFiles = [...files, 'shared/shoppingRead.js'];
const contentType = file => file.endsWith('.js') ? 'application/javascript' :
  file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' :
  file.endsWith('.json') ? 'application/json' : 'text/html';

async function expectCachedShell(page, assets, shellFiles = files) {
  const cached = await page.evaluate(async names => {
    const result = {};
    for (const name of names) {
      const response = await caches.match(new URL(name, location.href).href);
      if (!response) { result[name] = null; continue; }
      const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
      result[name] = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    }
    return result;
  }, shellFiles.filter(file => file !== 'sw.js'));
  for (const [file, hash] of Object.entries(cached)) {
    expect(hash, 'coherent cached asset: ' + file).toBe(crypto.createHash('sha256')
      .update(assets(file)).digest('hex'));
  }
}

test('installed old app updates to a complete repaired shell and reloads offline', async ({ page, context }) => {
  test.setTimeout(60000);
  let stage = 'prior';
  const priorAssets = new Map();
  for (const file of files.filter(file => file !== 'shared/foodSafety.js')) {
    priorAssets.set(file, execFileSync('git', ['show', prior + ':' + file], {
      cwd: root, maxBuffer: 8 * 1024 * 1024
    }));
  }
  const rollbackAssets = getRepairedRollbackAssets(root, files);
  const server = http.createServer((req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!currentFiles.includes(file)) { res.writeHead(404); res.end(); return; }
    const bytes = stage === 'candidate' ? fs.readFileSync(path.join(root, file)) :
      (stage === 'rollback' ? rollbackAssets.get(file) : priorAssets.get(file));
    if (!bytes) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
    res.end(bytes);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    await page.addInitScript(() => {
      for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) {
        localStorage.setItem(key, '1');
      }
    });
    await page.goto(origin + '/index.html');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain('meal-prep-v5');

    stage = 'candidate';
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain('meal-prep-v5');
    await page.reload();
    await page.waitForFunction(() => typeof AppState === 'object' && typeof saveData === 'function');
    await expectCachedShell(page, file => fs.readFileSync(path.join(root, file)), currentFiles);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof AppState === 'object' &&
      typeof MealPrepFoodSafety === 'object' && typeof saveData === 'function');
    await expect(page.locator('#dashboard')).toBeVisible();
    await page.evaluate(() => showTab('fridge'));
    await expect(page.locator('#pantry-list')).toBeVisible();

    const saved = await page.evaluate(() => {
      AppState.pantry = [{ id: 'rollback-history', name: 'Chicken Breast', category: 'Protein',
        quantity: 1, unit: 'kg', storage: 'freezer', foodType: 'raw-poultry',
        purchaseDate: '2026-11-27', shelfLifeDays: 90, fridgeDaysUsed: 3,
        frozenOn: '2026-11-30', historyPurchaseDate: '2026-11-27',
        historyAt: '2026-11-30T12:00:00.000Z', updatedAt: '2026-11-30T12:00:00.000Z' }];
      saveData();
      return JSON.parse(JSON.stringify(AppState.pantry));
    });
    await context.setOffline(false);
    stage = 'rollback';
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['meal-prep-v7-rollback']);
    await page.reload();
    await page.waitForFunction(() => typeof MealPrepFoodSafety === 'object' && typeof saveData === 'function');
    await expectCachedShell(page, file => rollbackAssets.get(file));
    expect(await page.evaluate(() => AppState.pantry)).toEqual(saved);
    expect(await page.evaluate(() => pantryLotAvailable(AppState.pantry[0]))).toBe(false);
    const safety = await page.evaluate(() => {
      const lot = { id: 'expired-staple', name: 'Soy Sauce', category: 'Pantry',
        quantity: 1, unit: 'bottle', storage: 'counter', staple: true, stockLevel: 'full',
        dateMode: 'expiry', printedDateKind: 'use-by', expiryDate: '2000-01-01', keptOn: todayISO() };
      AppState.pantry = [lot];
      const before = JSON.stringify(lot);
      keepAttentionItem('pantry', lot.id);
      return { available: pantryLotAvailable(lot), hidden: isKeptToday(lot), mergeEligible: canMergePurchase(lot),
        mutated: before !== JSON.stringify(lot), attention: collectAttentionItems().expired.length };
    });
    expect(safety).toEqual({ available: false, hidden: false, mergeEligible: false, mutated: false, attention: 1 });
    // Restore only this isolated browser fixture before testing offline continuity.
    await page.evaluate(rows => { AppState.pantry = rows; saveData(); }, saved);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof AppState === 'object' && typeof pantryLotAvailable === 'function');
    expect(await page.evaluate(() => AppState.pantry)).toEqual(saved);
    expect(await page.evaluate(() => pantryLotAvailable(AppState.pantry[0]))).toBe(false);
  } finally {
    await context.setOffline(false);
    await new Promise(resolve => server.close(resolve));
  }
});

test('V2 repaired shell can be reinstalled with a fresh cache without rewinding ready food', async ({ page, context }) => {
  const candidate = new Map(currentFiles.map(file => [file, fs.readFileSync(path.join(root, file))]));
  const floor = new Map(candidate);
  const worker = candidate.get('sw.js').toString();
  expect(worker).toContain("'meal-prep-v10-v21'");
  floor.set('sw.js', Buffer.from(worker.replace("'meal-prep-v10-v21'", "'meal-prep-v9-v2-floor'")));
  let stage = candidate;
  const server = http.createServer((req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!stage.has(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
    res.end(stage.get(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(origin + '/index.html');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    const saved = await page.evaluate(() => {
      AppState.currentUser = null; AppState.isOnline = false;
      AppState.pantry = []; AppState.deletions = normalizeDeletions({});
      AppState.cookedMeals = [{ id: 'v2-floor-meal', name: 'Synthetic dinner', storage: 'freezer',
        cookedDate: todayISO(), initialPortions: 6, portionsRemaining: 4 }];
      AppState.mealConsumptions = [{ id: 'v2-floor-eaten', cookedMealId: 'v2-floor-meal',
        recipeId: null, mealName: 'Synthetic dinner', portionsConsumed: 2, consumedAt: new Date().toISOString() }];
      AppState.mealConsumptionConflicts = [];
      saveData();
      return JSON.parse(JSON.stringify({ meals: AppState.cookedMeals, facts: AppState.mealConsumptions }));
    });
    stage = floor;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['meal-prep-v9-v2-floor']);
    await page.reload();
    await page.waitForFunction(() => typeof mergeReadyCopies === 'function');
    await expectCachedShell(page, file => floor.get(file), currentFiles);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof mergeReadyCopies === 'function');
    expect(await page.evaluate(() => ({ meals: AppState.cookedMeals, facts: AppState.mealConsumptions }))).toEqual(saved);
  } finally {
    await context.setOffline(false);
    await new Promise(resolve => server.close(resolve));
  }
});
