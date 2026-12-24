const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261224-065: the Home "Cook this" recipe rows were 14px high on phones.

async function boot(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(() => {
    AppState.pantry = ['Rice', 'Eggs', 'Onion'].map((name, i) => (
      { id: 'p' + i, name, quantity: 5, unit: 'pcs', storage: 'pantry' }));
    const recipe = (id, name, ingredients) => (
      { id, name, baseIngredients: ingredients.map(n => ({ name: n, amount: 1, unit: 'pcs' })), servings: 2, category: 'Dinner' });
    AppState.recipes = [
      recipe('r1', 'Egg Rice', ['Rice', 'Eggs']),
      recipe('r2', 'Onion Omelette', ['Eggs', 'Onion']),
      recipe('r3', 'Tofu Rice', ['Rice', 'Tofu']),
      recipe('r4', 'Kimchi Fried Rice', ['Rice', 'Eggs', 'Kimchi']),
      recipe('r5', 'Salmon Bowl', ['Rice', 'Salmon', 'Avocado'])
    ];
    renderDashboard();
  });
  await expect(page.locator('.dash-cook-item').first()).toBeVisible();
}

const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('Cook this rows are 44px tap targets at 390px and Buy links stay separate', async ({ page }) => {
  await boot(page, 390, 844);
  const items = page.locator('.dash-cook-item');
  expect(await items.count()).toBeGreaterThanOrEqual(4);
  for (const item of await items.all()) {
    const box = await item.boundingBox();
    expect(box.height, await item.textContent()).toBeGreaterThanOrEqual(44);
  }
  // Row padding is absorbed by the button, not added on top of it.
  const row = await page.locator('.dash-cook-tier--ready .dash-cook-row').last().boundingBox();
  expect(row.height).toBeLessThanOrEqual(46);

  const buys = page.locator('.dash-buy-it-btn');
  expect(await buys.count()).toBeGreaterThan(0);
  for (const buy of await buys.all()) {
    await buy.scrollIntoViewIfNeeded();
    const item = await buy.locator('..').locator('.dash-cook-item').boundingBox();
    const box = await buy.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y).toBeGreaterThanOrEqual(item.y + item.height - 0.5);
    // Each control is the topmost element at its own near edge.
    const hits = await buy.evaluate(el => {
      const b = el.getBoundingClientRect();
      const i = el.parentElement.querySelector('.dash-cook-item').getBoundingClientRect();
      const at = (x, y) => document.elementFromPoint(x, y)?.closest('button')?.className;
      return [at(b.left + 5, b.top + 2), at(i.left + 5, i.bottom - 2)];
    });
    expect(hits[0]).toContain('dash-buy-it-btn');
    expect(hits[1]).toContain('dash-cook-item');
  }
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('Tapping near the edge of a Cook this row opens the recipe', async ({ page }) => {
  await boot(page, 390, 844);
  await page.evaluate(() => { window.openedRecipe = null; window.openRecipeFromHome = id => { window.openedRecipe = id; }; });
  const item = page.locator('.dash-cook-item').first();
  await item.click({ position: { x: 20, y: 40 } });
  expect(await page.evaluate(() => window.openedRecipe)).toBeTruthy();
});

test('Desktop Cook this sizing is unchanged', async ({ page }) => {
  await boot(page, 1280, 800);
  const styles = await page.locator('.dash-cook-item').first().evaluate(el => ({
    min: getComputedStyle(el).minHeight,
    height: el.getBoundingClientRect().height,
    rowPadding: getComputedStyle(el.parentElement).paddingTop
  }));
  expect(styles.height).toBeLessThan(30);
  expect(styles.min).not.toBe('44px');
  expect(styles.rowPadding).toBe('5.6px');
});
