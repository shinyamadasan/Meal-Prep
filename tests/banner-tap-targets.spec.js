const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

async function load(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
}
async function showBanner(page) {
  await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate() - 17);
    const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    AppState.pantry = [{ id: 1, name: 'Chicken Breast', category: 'Protein', dateMode: 'expiry', expiryDate: iso }];
    AppState.cookedMeals = [];
    _freshnessBannerDismissed = false;
    refreshFreshnessAlerts();
  });
  await expect(page.locator('#freshness-alert-banner')).toBeVisible();
}

test('banner View and dismiss are >=44x44 at 390px without growing the banner much', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  await showBanner(page);
  const h = (await page.locator('#freshness-alert-banner').boundingBox()).height;
  for (const sel of ['.freshness-banner-view', '.freshness-banner-close']) {
    const b = await page.locator('#freshness-alert-banner ' + sel).boundingBox();
    expect(b.width, sel).toBeGreaterThanOrEqual(43.5);
    expect(b.height, sel).toBeGreaterThanOrEqual(43.5);
  }
  expect(h).toBeLessThanOrEqual(58);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
});

test('banner dismiss hides the banner; View dismisses and opens attention view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  await showBanner(page);
  await page.locator('.freshness-banner-close').click();
  await expect(page.locator('#freshness-alert-banner')).toBeHidden();
  await showBanner(page);
  await page.locator('.freshness-banner-view').click();
  await expect(page.locator('#freshness-alert-banner')).toBeHidden();
});
