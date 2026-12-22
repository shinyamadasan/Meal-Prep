const { test, expect } = require('@playwright/test');
const { importAcceptedBridge } = require('./support/accepted-bridge');
const fixture = require('./fixtures/raw-meat-fridge-limits.json');
const parity = require('./fixtures/food-safety-parity.json');
const history = require('./fixtures/food-safety-parity-history.json');
const ground = require('./fixtures/food-safety-parity-ground.json');

// SAFETY-20261222-MEAT: the app applies the bridge's name classifier to every raw
// meat, poultry and fish name the ingredient list does not know, not only ground meat.
async function openApp(page) {
  await page.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.clock.setFixedTime(new Date(fixture.today + 'T12:00:00'));
  await page.addInitScript(() => {
    for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(key, '1');
    
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof AppState !== 'undefined' && typeof pantryLotAvailable === 'function');
}

const AGES = [['2026-12-22', 0], ['2026-12-20', 2], ['2026-12-19', 3], ['2026-12-18', 4], ['2026-12-14', 8]];
let chat;
test.beforeAll(async () => { chat = await importAcceptedBridge('inventory'); });

for (const c of fixture.cases) {
  test(`${c.name} (${c.category || 'no category'}): app limit ${c.limit}, never looser than chat`, async ({ page }) => {
    await openApp(page);
    const lots = AGES.map(([purchaseDate]) => ({ ...fixture.base, ...c, purchaseDate }));
    const results = await page.evaluate((rows) => rows.map((p) => ({ rule: pantryFridgeSafety(p),
      usable: pantryLotAvailable(p), useBy: pantryUseByInfo(p, pantryDateSignal(p)) })), lots);
    AGES.forEach(([bought, age], i) => {
      const app = results[i];
      expect(app.rule?.limitDays ?? null).toBe(c.limit);
      expect(app.usable, 'bought ' + bought).toBe(c.limit == null || age <= c.limit);
      if (c.limit != null && age <= c.limit) expect(app.useBy.daysLeft).toBe(c.limit - age);
      expect(chat.listInventoryWithSafety([lots[i]], fixture.today)[0].safety.usable, 'chat, bought ' + bought).toBe(app.usable);
    });
  });
}

test('an unknown raw name counts down to its limit and is flagged before it expires', async ({ page }) => {
  await openApp(page);
  const signal = await page.evaluate((p) => pantryDateSignal(p), { ...fixture.base, name: 'Chicken wings' });
  expect(signal).toMatchObject({ kind: 'use-soon', daysLeft: 2, limitDays: 2, safetyClass: 'poultry' });
});

test('a cooked dish kept as an ingredient keeps the 4-day cooked limit', async ({ page }) => {
  await openApp(page);
  const limits = await page.evaluate((base) => ['Chicken adobo', 'Cooked chicken curry', 'Leftover pork stew', 'Beef soup']
    .map((name) => { const r = pantryFridgeSafety({ ...base, name }); return [r.safetyClass, r.limitDays]; }), fixture.base);
  expect(limits).toEqual(Array(4).fill(['cooked-leftover', 4]));
});

test('without the app hook (the Worker path) the shared result its write guards read is unchanged', async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(({ base, today }) => ['Chicken adobo', 'Chicken wings', 'Pork belly with seasoning', 'Pork mince']
    .map((name) => MealPrepFoodSafety.pantryFridgeSafety({ ...base, name }, today)), { base: fixture.base, today: fixture.today });
  expect(out).toEqual([{ daysLeft: 4, limitDays: 4, safetyClass: 'cooked-leftover' }, null, null,
    { daysLeft: 2, limitDays: 2, safetyClass: 'ground' }]);
});

test('mince pie stays over-strict, as before', async ({ page }) => {
  await openApp(page);
  expect(await page.evaluate((p) => pantryFridgeSafety(p).limitDays, { ...fixture.base, name: 'Mince pie' })).toBe(2);
});

test('a missing bought date fails closed, and a printed date keeps its own countdown', async ({ page }) => {
  await openApp(page);
  const r = await page.evaluate((base) => {
    const wings = { ...base, name: 'Chicken wings' };
    return {
      undated: pantryDateSignal({ ...wings, purchaseDate: null }),
      printed: pantryDateSignal({ ...wings, dateMode: 'expiry', expiryDate: '2026-12-30' }),
      printedOld: pantryDateSignal({ ...wings, dateMode: 'expiry', expiryDate: '2026-12-30', purchaseDate: '2026-12-10' }).safety,
      frozen: pantryFridgeSafety({ ...wings, storage: 'freezer' })
    };
  }, fixture.base);
  expect(r.undated.safety).toBe('unknown-date');
  expect(r.printed.daysLeft).toBe(8);
  expect(r.printedOld).toBe('past-limit');
  expect(r.frozen).toBeNull();
});

test('the app limit is never longer or removed versus the default rules, for every ingredient and fixture', async ({ page }) => {
  await openApp(page);
  const rows = [...parity.cases, ...history.cases].filter((c) => c.kind === 'pantry').map((c) => c.record)
    .concat(ground.names.map((name) => ({ ...ground.base, name })), ground.cases.map((c) => ({ ...ground.base, ...c.overrides })));
  const out = await page.evaluate(({ rows, today }) => {
    const all = rows.slice();
    for (const e of INGREDIENT_DB) for (const name of [e.name, ...(e.aliases || [])]) for (const category of [e.category, '']) {
      all.push({ name, category, storage: 'fridge', purchaseDate: today });
    }
    const looser = [];
    let known = 0;
    for (const p of all) {
      // No hook = the unchanged pre-task rule (pinned by the bridge suite).
      const before = MealPrepFoodSafety.pantryFridgeSafety(p, today);
      const after = MealPrepFoodSafety.pantryFridgeSafety(p, today, inferStorage);
      if (before && (!after || after.limitDays > before.limitDays)) looser.push(p.name);
      if (stockIngredientEntry((p.name || '').trim().toLowerCase()) && p.storage) {
        known++;
        if (JSON.stringify(before) !== JSON.stringify(after)) looser.push('changed: ' + p.name);
      }
    }
    return { looser, total: all.length, known };
  }, { rows, today: fixture.today });
  expect(out.known).toBeGreaterThan(300);
  expect(out.looser).toEqual([]);
});

test('a new uncategorised Chicken wings lot shows its use-by limit on Kitchen and Home', async ({ page }, testInfo) => {
  await openApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate((base) => {
    AppState.pantry = [
      { ...base, id: 'wings-old', name: 'Chicken wings in BBQ sauce', purchaseDate: '2026-12-19' }
    ];
  }, fixture.base);
  await page.locator('[data-tab="fridge"]:visible').first().click();
  await page.locator('#pantry-input').fill('Chicken wings');
  await page.locator('button[onclick="addToPantry()"]').click();
  // The stored lot is untouched by this task: no category, the 7-day estimate, no new fields.
  expect(await page.evaluate(() => AppState.pantry.find((p) => p.name === 'Chicken wings')))
    .toMatchObject({ category: '', storage: 'fridge', purchaseDate: '2026-12-22', shelfLifeDays: 7 });
  await page.locator('[data-tab="dashboard"]:visible').first().click();
  await page.evaluate(() => {
    homeFoodView = { type: 'everything', storage: 'all', search: '' };
    renderDashboard();
  });
  const home = page.locator('#home-food-list');
  await expect(home).toContainText('Use by Dec 24');
  await expect(home).toContainText('Past safe fridge time - do not use (poultry, 2-day limit)');
  await page.screenshot({ path: testInfo.outputPath('home.png'), fullPage: true });
  await page.locator('[data-tab="fridge"]:visible').first().click();
  await page.evaluate(() => renderPantry());
  const row = page.locator('.pi-item', { hasText: 'Chicken wings' }).filter({ hasNotText: 'BBQ' });
  await expect(row).toContainText('2d left');
  await expect(row).toContainText('Use by Dec 24');
  await expect(row).not.toContainText('Best by');
  await expect(page.locator('.pi-item', { hasText: 'BBQ' })).toContainText('Past safe fridge time - do not use (poultry, 2-day limit)');
  await page.screenshot({ path: testInfo.outputPath('kitchen.png'), fullPage: true });
});
