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
for (const width of [360, 390]) {
  test(`Recipes header: Add New Recipe fully visible (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page);
    await page.locator('.tab-nav [data-tab="cook"]').click();
    await page.locator('#cook-navigation [data-tab="recipes"]').click();
    await expect(page.locator('#recipes')).toHaveClass(/active/);
    const btn = page.locator('#add-recipe-btn');
    await expect(btn).toBeVisible();
    const m = await page.evaluate(() => {
      const b = document.getElementById('add-recipe-btn').getBoundingClientRect();
      const c = document.querySelector('#recipes .header-actions');
      const cr = c.getBoundingClientRect();
      return { left: b.left, right: b.right, cLeft: cr.left, cRight: cr.right,
        scrollW: c.scrollWidth, clientW: c.clientWidth, doc: document.documentElement.scrollWidth, vw: innerWidth };
    });
    expect(m.left).toBeGreaterThanOrEqual(m.cLeft - 1);
    expect(m.right).toBeLessThanOrEqual(m.cRight + 1);
    expect(m.right).toBeLessThanOrEqual(m.vw);
    expect(m.scrollW).toBeLessThanOrEqual(m.clientW + 1);
    expect(m.doc).toBeLessThanOrEqual(width);
    await expect(btn).toHaveText('Add New Recipe');
  });
}
test('Recipes header: desktop keeps single row', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await load(page);
  await page.locator('.tab-nav [data-tab="cook"]').click();
  await page.locator('#cook-navigation [data-tab="recipes"]').click();
  const tops = await page.evaluate(() => [...document.querySelectorAll('#recipes .header-actions > *')].map(e => (r => Math.round((r.top + r.bottom) / 2))(e.getBoundingClientRect())));
  expect(new Set(tops).size).toBe(1);
});
