const { test, expect } = require('@playwright/test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

// TASK-121-ROLLBACK-TEST: a returning client on the released TASK-121 shell is rolled back to the
// pre-release commit 0679ca8. Both shells are served from local fixtures (the released shell from
// this checkout via the manifest-normalising helper, the old one from git objects); no network.
// The normal local project blocks service workers, so this spec opts in.
test.use({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });

const root = path.resolve(__dirname, '..');
const PRE_RELEASE = '0679ca81ce0991e0f590335add14144143345be0';
const files = ['index.html', 'app.js', 'style.css', 'sw.js', 'chart.min.js',
  'shared/readyFoodContract.js', 'shared/foodSafety.js', 'shared/shoppingRead.js', 'icon.svg', 'manifest.json'];
const contentType = file => file.endsWith('.js') ? 'application/javascript' :
  file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' :
  file.endsWith('.json') ? 'application/json' : 'text/html';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

async function cachedHashes(page, names) {
  return page.evaluate(async names => {
    const out = {};
    for (const name of names) {
      const response = await caches.match(new URL(name, location.href).href);
      out[name] = response ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
        await response.arrayBuffer())), b => b.toString(16).padStart(2, '0')).join('') : null;
    }
    return out;
  }, names);
}

test('rollback from the released shell to 0679ca8 keeps device data readable', async ({ page, context }) => {
  test.setTimeout(90000);
  const { shellAssetBytes } = await import('../tools/update-shell-manifest.mjs');
  const released = new Map(files.map(file => [file, shellAssetBytes(fs.readFileSync(path.join(root, file)))]));
  const older = new Map(files.map(file => [file, execFileSync('git', ['show', PRE_RELEASE + ':' + file],
    { cwd: root, maxBuffer: 8 * 1024 * 1024 })]));
  const oldCache = older.get('sw.js').toString().match(/const CACHE = '([^']+)'/)[1];
  expect(released.get('app.js').equals(older.get('app.js')), 'fixtures differ').toBe(false);

  let stage = released;
  const server = http.createServer((req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!stage.has(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
    res.end(stage.get(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const ready = () => typeof AppState === 'object' && typeof saveData === 'function';
  try {
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    await page.addInitScript(() => {
      for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, '1');
      }
    });

    // 1. Returning client on the released shell, with synthetic household data on the device.
    await page.goto(origin + '/index.html');
    await page.waitForFunction(ready);
    await expect.poll(() => page.evaluate(async () =>
      Boolean((await navigator.serviceWorker.getRegistration())?.active))).toBe(true);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.waitForFunction(ready);
    expect(await page.evaluate(() => caches.keys())).toEqual([expect.stringMatching(/^meal-prep-shell-/)]);
    expect(await page.locator('script[src^="app.js"]').getAttribute('src')).toMatch(/^app\.js\?shell=/);

    const saved = await page.evaluate(async () => {
      AppState.currentUser = null; AppState.isOnline = false;
      AppState.recipes = [{ id: 'rb-recipe', name: 'Rollback soup', ingredients: [], instructions: 'Simmer.' }];
      AppState.pantry = [{ id: 'rb-pantry', name: 'Rice', category: 'Pantry', quantity: 2, unit: 'kg',
        storage: 'counter', staple: true, stockLevel: 'full', updatedAt: '2026-12-01T12:00:00.000Z' }];
      await saveData();
      const raw = JSON.parse(localStorage.getItem('mealPrepAppData'));
      return { recipes: raw.recipes.map(r => [r.id, r.name]), pantry: raw.pantry.map(p => [p.id, p.name, p.quantity]) };
    });
    expect(saved).toEqual({ recipes: [['rb-recipe', 'Rollback soup']], pantry: [['rb-pantry', 'Rice', 2]] });
    const keysBefore = await page.evaluate(() => Object.keys(localStorage).sort());

    // 2. Roll back: the server now serves 0679ca8; the worker updates to the older one.
    stage = older;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await expect.poll(() => page.evaluate(() => caches.keys()), { timeout: 20000 }).toEqual([oldCache]);
    await expect.poll(() => page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return !reg.installing && !reg.waiting;
    })).toBe(true);
    await page.reload();
    await page.waitForFunction(ready);

    // 3. The page runs the 0679ca8 shell and still reads the data the released shell wrote.
    expect(await page.locator('script[src^="app.js"]').getAttribute('src')).toBe('app.js');
    expect(await page.evaluate(async () => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
      await (await fetch('app.js', { cache: 'no-store' })).arrayBuffer())), b => b.toString(16).padStart(2, '0')).join('')))
      .toBe(sha(older.get('app.js')));
    const hashes = await cachedHashes(page, ['app.js', 'index.html', 'style.css']);
    for (const [name, hash] of Object.entries(hashes)) expect(hash, name).toBe(sha(older.get(name)));
    expect(await page.evaluate(() => [AppState.recipes.map(r => [r.id, r.name]),
      AppState.pantry.map(p => [p.id, p.name, p.quantity])])).toEqual([saved.recipes, saved.pantry]);
    const keysAfter = await page.evaluate(() => Object.keys(localStorage));
    for (const key of keysBefore) expect(keysAfter, 'storage key survives rollback: ' + key).toContain(key);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')));
    expect([stored.recipes.map(r => [r.id, r.name]), stored.pantry.map(p => [p.id, p.name, p.quantity])])
      .toEqual([saved.recipes, saved.pantry]);

    // 4. Still works offline on the rolled-back shell, with the same data.
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(ready);
    await expect(page.locator('#dashboard')).toBeVisible();
    expect(await page.evaluate(() => [AppState.recipes.map(r => r.name), AppState.pantry.map(p => p.name)]))
      .toEqual([['Rollback soup'], ['Rice']]);
  } finally {
    await context.setOffline(false);
    await page.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
