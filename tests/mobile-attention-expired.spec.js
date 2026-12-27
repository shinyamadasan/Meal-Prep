const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261226-191: every expired item on Home's attention card is reachable,
// and View / Review land the card below the sticky header. Synthetic data only.

test.use({ viewport: { width: 390, height: 844 } });

async function openWithExpired(page, count) {
  await page.route('**/firebasejs/**', (r) => r.abort());
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.evaluate((n) => {
    const day = (d) => {
      const t = new Date();
      t.setDate(t.getDate() - d);
      return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    };
    AppState.deletions = {};
    AppState.cookedMeals = [];
    AppState.pantry = Array.from({ length: n }, (_, i) => (
      { id: 'exp' + i, name: 'Expired Item ' + i, category: 'Vegetable', dateMode: 'expiry', expiryDate: day(i + 2), storage: 'fridge' }
    ));
    showTab('dashboard');
    renderDashboard();
    refreshFreshnessAlerts();
  }, count);
}

// Top of the summary relative to the header's bottom edge; >= 0 means uncovered.
const summaryClearance = (page) => page.evaluate(() =>
  document.querySelector('#dash-attention > summary').getBoundingClientRect().top -
  document.querySelector('.app-header').getBoundingClientRect().bottom);

async function expectSummaryClear(page) {
  // Wait for the smooth scroll to settle before measuring.
  let last = null;
  await expect.poll(async () => {
    const y = await page.evaluate(() => window.scrollY);
    const settled = y > 0 && y === last;
    last = y;
    return settled;
  }, { intervals: [250] }).toBe(true);
  expect(await summaryClearance(page)).toBeGreaterThanOrEqual(0);
  await expect(page.locator('#dash-attention > summary')).toBeInViewport({ ratio: 1 });
}

test('banner View lands the summary below the sticky header', async ({ page }) => {
  await openWithExpired(page, 8);
  await page.locator('#freshness-alert-banner').getByRole('button', { name: 'View' }).click();
  await expectSummaryClear(page);
});

test('card Review lands the summary below the sticky header', async ({ page }) => {
  await openWithExpired(page, 8);
  await page.locator('.dash-attn-review-btn').click();
  await expectSummaryClear(page);
});

test('the more control reveals every expired item with its Remove action', async ({ page }) => {
  await openWithExpired(page, 8);
  await page.locator('.dash-attn-review-btn').click();
  const rows = page.locator('#dash-attention .dash-attn-row--expired');
  const more = page.locator('#dash-expired-more > summary');
  await expect(rows.filter({ visible: true })).toHaveCount(4);
  await expect(more).toHaveText('+ 4 more');
  expect((await more.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.dash-remove-all-btn')).toHaveText('Remove expired (8)');

  await more.click();
  await expect(rows.filter({ visible: true })).toHaveCount(8);
  await expect(rows.locator('.dash-remove-btn').filter({ visible: true })).toHaveCount(8);

  // Removing a revealed item removes only that item and keeps the list expanded.
  await rows.filter({ hasText: 'Expired Item 1' }).locator('.dash-remove-btn').click();
  await expect(rows.filter({ visible: true })).toHaveCount(7);
  expect(await page.evaluate(() => AppState.pantry.map((p) => p.id))).not.toContain('exp1');
  expect(await page.evaluate(() => AppState.pantry.length)).toBe(7);
});

test('four expired items show no expand control', async ({ page }) => {
  await openWithExpired(page, 4);
  await page.locator('.dash-attn-review-btn').click();
  await expect(page.locator('#dash-attention .dash-attn-row--expired').filter({ visible: true })).toHaveCount(4);
  await expect(page.locator('#dash-expired-more')).toHaveCount(0);
  await expect(page.locator('#dash-attention .dash-expiry-more')).toHaveCount(0);
});
