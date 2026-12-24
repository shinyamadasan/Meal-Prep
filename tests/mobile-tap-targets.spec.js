const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// Synthetic staples at every stock level, one with a long name and one with a date line.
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
    const row = (id, name, stockLevel, extra) => ({ id, name, category: 'Condiment', stockLevel, staple: true, ...extra });
    AppState.pantry = [
      row('s1', 'Salt', 'empty'),
      row('s2', 'Soy Sauce', 'low'),
      row('s3', 'Vinegar', 'ok'),
      row('s4', 'Cooking Oil', 'full'),
      row('s5', 'Extra long native cane vinegar with garlic and chili', 'ok'),
      row('s6', 'Fish Sauce', 'low', { dateMode: 'expiry', expiryDate: '2099-01-01' })
    ];
    showTab('fridge');
  });
  await expect(page.locator('#pantry-list button.pt-level')).toHaveCount(6);
}

test('staple level pills have a 44x44 tap area at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  const pills = page.locator('#pantry-list button.pt-level');
  for (let i = 0; i < await pills.count(); i++) {
    const r = await pills.nth(i).evaluate(el => {
      el.scrollIntoView({ block: 'center' });
      const b = el.getBoundingClientRect();
      const x = b.left + b.width / 2;
      const y = b.top + b.height / 2;
      // Corners of a 44x44 square around the pill must all land on the pill.
      const misses = [[-21.5, -21.5], [21.5, -21.5], [-21.5, 21.5], [21.5, 21.5], [0, 0]]
        .filter(([dx, dy]) => document.elementFromPoint(x + dx, y + dy) !== el);
      return { misses: misses.length, visibleHeight: b.height };
    });
    expect(r.misses, `pill ${i}`).toBe(0);
    expect(r.visibleHeight, `pill ${i} look`).toBeLessThan(30);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a tap just above the pill cycles the level without expanding the row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  const pill = page.locator('#pantry-list button.pt-level').first();
  await pill.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const b = await pill.boundingBox();
  const before = await pill.textContent();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2 - 20);
  await expect(pill).not.toHaveText(before);
  await expect(page.locator('#pantry-list .pi-expand:not(.hidden)')).toHaveCount(0);
});

test('desktop pill sizing has no enlarged tap area', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await load(page);
  const r = await page.locator('#pantry-list button.pt-level').first().evaluate(el => ({
    after: getComputedStyle(el, '::after').content,
    height: el.getBoundingClientRect().height
  }));
  expect(r.after).toBe('none');
  expect(r.height).toBeLessThan(30);
});
