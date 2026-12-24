const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// Synthetic recipes only. The second is scaled, so its card also shows the Reset button.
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
    const recipe = (id, name, currentServings) => ({
      id, name, category: 'Dinner', baseServings: 4, currentServings, prepTime: 10, cookTime: 20,
      ingredients: [{ name: 'Onion', quantity: 1, unit: 'pcs' }], instructions: 'Cook.'
    });
    AppState.recipes = [recipe('synthetic-a', 'Test stew', 4), recipe('synthetic-b', 'Extra long native sweet potato leaves soup', 6)];
    patchMissingNutrition(AppState.recipes);
    showTab('recipes');
    renderRecipes();
  });
  await expect(page.locator('#recipes-grid .quick-serving-btn')).toHaveCount(10);
}

const measure = page => page.locator('#recipes-grid .recipe-card').evaluateAll(cards => cards.map(card => {
  card.scrollIntoView({ block: 'start' });
  const row = card.querySelector('.quick-servings');
  row.scrollIntoView({ block: 'center' });
  const c = card.getBoundingClientRect();
  return {
    gap: getComputedStyle(row).columnGap,
    pills: Array.from(row.querySelectorAll('.quick-serving-btn'), el => {
      const b = el.getBoundingClientRect();
      const points = [[b.left + 3, b.top + 3], [b.right - 3, b.bottom - 3], [b.left + b.width / 2, b.top + b.height / 2]];
      return {
        width: b.width, height: b.height, top: b.top, left: b.left, right: b.right,
        insideCard: b.left >= c.left && b.right <= c.right,
        hits: points.every(([x, y]) => document.elementFromPoint(x, y) === el)
      };
    })
  };
}));

const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const width of [360, 390]) {
  test(`Recipe card quick-serving pills are 44px targets on one row (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page);
    for (const { gap, pills } of await measure(page)) {
      expect(gap).toBe('8px');
      expect(pills).toHaveLength(5);
      for (const p of pills) {
        expect(p.width).toBeGreaterThanOrEqual(43.5);
        expect(p.height).toBeGreaterThanOrEqual(43.5);
        expect(Math.abs(p.top - pills[0].top)).toBeLessThan(0.5);
        expect(p.insideCard).toBe(true);
        expect(p.hits).toBe(true);
      }
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test('tapping the corner of a pill sets that serving size without opening the editor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  const card = page.locator('.recipe-card[data-recipe-id="synthetic-a"]');
  await card.locator('.quick-serving-btn', { hasText: '8' }).click({ position: { x: 3, y: 3 } });
  await expect(card.locator('.current-servings')).toHaveText('8 servings');
  await expect(page.locator('#recipe-modal')).toBeHidden();
});

test('desktop keeps the compact pills (1280px)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await load(page);
  for (const { gap, pills } of await measure(page)) {
    expect(gap).toBe('4px');
    for (const p of pills) {
      expect(p.width).toBeLessThan(32);
      expect(p.height).toBeLessThan(24);
    }
  }
});
