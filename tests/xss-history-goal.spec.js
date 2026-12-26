const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// AP-MP-20261225-138: stored cook-history servings and the calorie goal reach innerHTML
// (Home history, Nutrition tab). Every value here is synthetic.

const TAG = which => `<img src=x onerror="window.__xss='${which}'">`;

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

// Stores the values the way a restored backup or synced record leaves them.
async function seed(page, servings, calories) {
  await page.evaluate(({ servings, calories }) => {
    AppState.cookHistory = [{ recipeId: 'x', recipeName: 'Synthetic dish', date: '2026-01-02T03:04:05.000Z', servings }];
    AppState.nutritionGoals = { ...AppState.nutritionGoals, calories };
    saveData();
  }, { servings, calories });
}

async function check(page, { servings, goal }) {
  await page.evaluate(() => showTab('dashboard'));
  await expect(page.locator('#dash-history .dash-history-meta')).toContainText(`• ${servings} servings`);
  await expect(page.locator('#dash-history img')).toHaveCount(0);

  await page.evaluate(() => showTab('nutrition'));
  await expect(page.locator('.day-nutrition-goal-note')).toHaveText(`Goal: ${goal} kcal / day`);
  await expect(page.locator('#daily-nutrition-breakdown img')).toHaveCount(0);

  // Give an injected <img onerror> time to fire before looking.
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
}

async function checkAcrossReload(page, expected) {
  await check(page, expected);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForRestored(page, () => AppState.cookHistory.length === 1);
  await check(page, expected);
}

test('markup in cook-history servings and the calorie goal stays inert, before and after reload', async ({ page }) => {
  await load(page);
  await seed(page, TAG('servings'), TAG('calories'));
  await checkAcrossReload(page, { servings: TAG('servings'), goal: 2000 });
});

for (const [label, servings, calories] of [['numbers', 6, 1800], ['numeric strings', '6', '1800']]) {
  test(`valid ${label} display as before`, async ({ page }) => {
    await load(page);
    await seed(page, servings, calories);
    await checkAcrossReload(page, { servings: 6, goal: 1800 });
  });
}

test('missing servings and goal show the fallbacks', async ({ page }) => {
  await load(page);
  await seed(page, 0, 0);
  await checkAcrossReload(page, { servings: '?', goal: 2000 });
});
