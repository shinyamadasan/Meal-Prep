const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// Synthetic household: two in-stock rows, two suggested rows next to each other,
// one row with both controls, and a long name that wraps.
async function load(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(() => {
    const row = (id, name, extra) => ({ id, name, category: 'Vegetable', quantity: 2, unit: 'pcs', checked: false, ...extra });
    AppState.pantry = ['Onion', 'Garlic', 'Carrot'].map((name, i) => ({ id: 'p' + i, name, category: 'Vegetable', quantity: 1, unit: 'pcs' }));
    AppState.groceryList = [
      row(1, 'Onion'),
      row(2, 'Garlic'),
      row(3, 'Carrot', { suggested: true }),
      row(4, 'Cabbage', { suggested: true }),
      row(5, 'Extra long native sweet potato leaves bundle', { suggested: true }),
      row(6, 'Tomato')
    ];
    showTab('grocery');
  });
  await expect(page.locator('.grocery-not-have-btn')).toHaveCount(3);
  await expect(page.locator('.grocery-dismiss-btn')).toHaveCount(3);
}

const checkedState = page => page.evaluate(() => AppState.groceryList.map(i => [i.id, !!i.checked, !!i.userSet]));

for (const width of [360, 390]) {
  test(`Shop row controls have 44px hit areas inside their own row (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page);
    const controls = page.locator('.grocery-not-have-btn, .grocery-dismiss-btn');
    for (let i = 0; i < await controls.count(); i++) {
      const r = await controls.nth(i).evaluate(el => {
        el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect();
        const row = el.closest('.grocery-item').getBoundingClientRect();
        // Every corner and the centre must land on the control itself.
        const points = [[b.left + 2, b.top + 2], [b.right - 2, b.top + 2], [b.left + 2, b.bottom - 2],
          [b.right - 2, b.bottom - 2], [b.left + b.width / 2, b.top + b.height / 2]];
        return {
          width: b.width, height: b.height,
          insideRow: b.top >= row.top - 0.5 && b.bottom <= row.bottom + 0.5,
          hits: points.every(([x, y]) => document.elementFromPoint(x, y) === el)
        };
      });
      expect(r.width).toBeGreaterThanOrEqual(43.5);
      expect(r.height).toBeGreaterThanOrEqual(43.5);
      expect(r.insideRow).toBe(true);
      expect(r.hits).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('tapping either control does not toggle a row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  const before = await checkedState(page);
  const corner = { position: { x: 3, y: 3 } };

  await page.locator('.grocery-not-have-btn').first().click(corner);
  await expect(page.locator('.not-in-kitchen-overlay')).toHaveCount(1);
  expect(await checkedState(page)).toEqual(before);
  await page.evaluate(() => document.querySelector('.not-in-kitchen-overlay').remove());

  await page.locator('.grocery-dismiss-btn[aria-label="Dismiss suggestion for Cabbage"]').click(corner);
  await expect(page.locator('.grocery-dismiss-btn')).toHaveCount(2);
  expect(await checkedState(page)).toEqual(before.filter(([id]) => id !== 4));
});
