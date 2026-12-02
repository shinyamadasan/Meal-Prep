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
for (const width of [360, 390, 1280]) {
  test(`four primary destinations fit and Cook libraries stay reachable (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page);
    await expect(page.locator('.tab-nav > .tab-btn')).toHaveText(['Home', 'Cook', 'Kitchen', 'Shop']);
    await page.locator('.tab-nav [data-tab="cook"]').click();
    for (const tab of ['planner', 'prep', 'recipes', 'flavors', 'cook']) {
      await page.locator(`#cook-navigation [data-tab="${tab}"]`).click();
      await expect(page.locator('#' + tab)).toHaveClass(/active/);
      await expect(page.locator('.tab-nav [data-tab="cook"]')).toHaveClass(/active/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
    }
    for (const tab of ['dashboard', 'fridge', 'grocery']) {
      await page.locator(`.tab-nav [data-tab="${tab}"]`).click();
      await expect(page.locator('#' + tab)).toHaveClass(/active/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
    }
    await page.locator('.tab-more-btn').click();
    await page.locator('.tab-more-menu [data-tab="nutrition"]').click();
    await expect(page.locator('#nutrition')).toHaveClass(/active/);
    await expect(page.locator('.tab-more-btn')).toHaveClass(/active/);
    const nav = await page.locator('.tab-nav').evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth, bottom: el.getBoundingClientRect().bottom }));
    expect(nav.scroll).toBeLessThanOrEqual(nav.width + 1);
    if (width <= 768) expect(nav.bottom).toBe(844);
  });
}
