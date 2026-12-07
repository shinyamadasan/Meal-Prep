const { test, expect } = require('@playwright/test');

test('freshness advances at local midnight without saving household data', async ({ page }) => {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.clock.install({ time: new Date('2026-12-06T23:59:55') });
  await page.addInitScript(() => {
    for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) {
      localStorage.setItem(key, '1');
    }
    localStorage.setItem('mealPrepAppData', JSON.stringify({ pantry: [{
      id: 'midnight-lot', name: 'Midnight Carrot', category: 'Produce', storage: 'fridge',
      quantity: 1, dateMode: 'expiry', expiryDate: '2026-12-06'
    }] }));
  });
  await page.goto('/index.html');
  const banner = page.locator('#freshness-alert-banner');
  await expect(banner).toContainText('1 expiring soon');
  const before = await page.evaluate(() => localStorage.getItem('mealPrepAppData'));
  await page.clock.fastForward(6000);
  await expect(banner).toContainText('1 expired');
  await expect(page.locator('[data-tab="fridge"] .tab-badge')).toHaveClass(/tab-badge--expired/);
  await expect(page.locator('#dashboard')).toContainText('Midnight Carrot');
  expect(await page.evaluate(() => localStorage.getItem('mealPrepAppData'))).toBe(before);
});

test('autosave stays quiet for 65 seconds and retries a failed meaningful edit', async ({ page }) => {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.addInitScript(() => {
    for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) {
      localStorage.setItem(key, '1');
    }
    localStorage.setItem('mealPrepAppData', '{}');
  });
  await page.clock.install({ time: new Date('2026-12-07T12:00:00') });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof householdBooted !== 'undefined' && householdBooted);
  await page.evaluate(async () => {
    const uid = 'autosave-test';
    const initial = { ...buildFirestorePayload(), version: 3, mealConsumptions: [{ id: 'legacy-invalid' }] };
    window.autosaveStats = { reads: 0, attempts: 0, writes: 0, data: initial };
    const stats = window.autosaveStats;
    const snap = () => ({ exists: () => true, data: () => structuredClone(stats.data) });
    window.firebase = {
      db: {}, doc: () => ({}), collection: () => ({}),
      getDoc: async () => { stats.reads++; return snap(); },
      getDocs: async () => ({ forEach() {} }),
      runTransaction: async (_db, body) => {
        stats.attempts++;
        if (stats.attempts === 1) throw new Error('transient synthetic failure');
        await body({ get: async () => snap(), set: (_ref, data) => { stats.data = data; stats.writes++; } });
      }
    };
    AppState.currentUser = { uid };
    await loadUserData();
  });
  await page.clock.runFor(65000);
  expect(await page.evaluate(() => [window.autosaveStats.attempts, window.autosaveStats.writes])).toEqual([0, 0]);
  await page.evaluate(() => { AppState.nutritionGoals.calories = 2111; });
  await page.clock.runFor(60000);
  await expect.poll(() => page.evaluate(() => [window.autosaveStats.attempts, window.autosaveStats.writes,
    window.autosaveStats.data.nutritionGoals.calories])).toEqual([2, 1, 2111]);
});
