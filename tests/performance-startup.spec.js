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
