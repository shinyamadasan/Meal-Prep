const { test, expect } = require('@playwright/test');
const { importAcceptedBridge } = require('./support/accepted-bridge');
const fixture = require('./fixtures/food-safety-parity-ground.json');

async function openApp(page) {
  await page.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.clock.setFixedTime(new Date(fixture.today + 'T12:00:00'));
  await page.addInitScript(() => {
    for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(key, '1');
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof AppState !== 'undefined' && typeof pantryLotAvailable === 'function');
}

async function assertRows(page, cases) {
  await openApp(page);
  const results = await page.evaluate((rows) => rows.map((row) => ({
    usable: pantryLotAvailable(row), rule: pantryFridgeSafety(row), signal: pantryDateSignal(row)
  })), cases.map((c) => c.row));
  const { listInventoryWithSafety } = await importAcceptedBridge('inventory');
  for (const [i, c] of cases.entries()) {
    const actual = results[i];
    expect(actual.usable, c.id + ' app').toBe(c.usable);
    expect(actual.rule?.limitDays ?? null, c.id + ' limit').toBe(c.limit);
    if ('left' in c) expect(actual.rule.daysLeft, c.id + ' clock').toBe(c.left);
    expect(listInventoryWithSafety([c.row], fixture.today)[0].safety.usable, c.id + ' bridge').toBe(c.usable);
    if (!c.usable && actual.signal.safety) expect(actual.signal.kind, c.id).toBe('expired');
  }
}

for (const boundary of fixture.boundaries) {
  test('existing ground names and aliases share literal two-day boundary bought ' + boundary.bought, async ({ page }) => {
    await assertRows(page, fixture.names.map((name) => ({ id: name,
      row: { ...fixture.base, name, purchaseDate: boundary.bought },
      limit: 2, left: boundary.left, usable: boundary.usable })));
  });
}

for (let offset = 0; offset < fixture.cases.length; offset += 8) {
  const scenarios = fixture.cases.slice(offset, offset + 8);
  test('literal ground safety and preserved controls: ' + scenarios.map((c) => c.id).join(', '), async ({ page }) => {
    await assertRows(page, scenarios.map((c) => ({ ...c, row: { ...fixture.base, ...c.overrides } })));
  });
}

test('actual cooked ready food retains its separate four-day rule', async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(() => {
    const cooked = { name: 'Cooked meatballs', cookedDate: '2026-11-29', storage: 'fridge', portionsRemaining: 2 };
    return { life: cookedShelfLife(cooked), signal: cookedDateSignal(cooked), available: MealPrepFoodSafety.cookedMealAvailable(cooked, todayISO()) };
  });
  expect(result.life).toBe(4);
  expect(result.signal.kind).not.toBe('expired');
  expect(result.available).toBe(true);
});
