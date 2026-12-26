const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

async function boot(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(() => {
    AppState.cookedMeals = Array.from({ length: 5 }, (_, i) => ({
      id: 'home-' + i, name: 'Home meal ' + i, cookedDate: todayISO(),
      storage: i === 4 ? 'freezer' : 'fridge', portionsRemaining: 4, portions: 4,
      shelfLife: 4, freezerLife: 90
    }));
    AppState.pantry = [{ id: 'beans', name: 'Chickpeas', quantity: 2, unit: 'cans', storage: 'pantry' }];
    AppState.preparedFlavors = [];
    renderDashboard();
  });
}

test('Home supporting controls and secondary disclosures have full touch targets', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await boot(page);
  const targets = page.locator('.home-command-grid .dash-inline-btn, #home-secondary summary');
  expect(await targets.count()).toBeGreaterThan(2);
  for (const target of await targets.all()) {
    if (!(await target.isVisible())) continue;
    const box = await target.boundingBox();
    expect(box.height, await target.textContent()).toBeGreaterThanOrEqual(44);
    expect(box.width, await target.textContent()).toBeGreaterThanOrEqual(44);
  }
  await page.locator('#home-secondary > summary').click();
  for (const summary of await page.locator('#home-secondary details > summary').all()) {
    if (await summary.isVisible()) await summary.click();
  }
  for (const target of await page.locator('#home-secondary summary, #home-secondary button').all()) {
    if (!(await target.isVisible())) continue;
    const box = await target.boundingBox();
    expect(box.height, await target.textContent()).toBeGreaterThanOrEqual(44);
    expect(box.width, await target.textContent()).toBeGreaterThanOrEqual(44);
  }
});

for (const scale of [1, 2]) test('expanded Home long meal names stay contained at text scale ' + scale, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await boot(page);
  await page.evaluate(() => {
    AppState.cookedMeals[0].name = 'Independent long favorite recipe with vegetables and a generously descriptive name';
    renderDashboard();
    document.querySelectorAll('#dashboard details').forEach(d => { d.open = true; });
  });
  if (scale === 2) await page.evaluate(() => {
    const elements = [...document.querySelectorAll('#dashboard, #dashboard *')];
    const sizes = elements.map(e => parseFloat(getComputedStyle(e).fontSize));
    elements.forEach((e, i) => { e.style.fontSize = sizes[i] * 2 + 'px'; });
  });
  const names = page.locator('#home-secondary .wse-name');
  expect(await names.count()).toBeGreaterThan(0);
  for (const name of await names.all()) {
    if (!(await name.isVisible())) continue;
    const text = await name.boundingBox();
    const button = await name.locator('..').boundingBox();
    expect(text.x).toBeGreaterThanOrEqual(button.x - 1);
    expect(text.x + text.width).toBeLessThanOrEqual(button.x + button.width + 1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('Home shows every meal and preserves search and storage selection on refresh', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#home-food-list .home-food-row')).toHaveCount(5);
  await page.getByRole('button', { name: 'Freezer 1', exact: true }).click();
  await expect(page.locator('#home-food-list .home-food-row')).toHaveCount(1);
  await page.getByLabel('Search your food').fill('meal 4');
  await page.evaluate(() => renderDashboard());
  await expect(page.getByLabel('Search your food')).toHaveValue('meal 4');
  await expect(page.locator('#home-food-list')).toContainText('Home meal 4');
  await page.getByLabel('Search your food').fill('nothing');
  await expect(page.locator('#home-food-list')).toContainText('No food matches');
});

test('Home amount confirmation records one durable fact, rejects fractions and stale food', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Actions for Home meal 0', exact: true }).click();
  await page.getByLabel('Portions used').fill('1.5');
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  await expect(page.locator('#home-food-error')).toContainText('whole number');
  await page.getByLabel('Portions used').fill('2');
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  await expect(page.locator('#home-food-dialog')).not.toBeVisible();
  expect(await page.evaluate(() => ({ remaining: findCookedMeal('home-0').portionsRemaining, facts: AppState.mealConsumptions.filter(f => f.cookedMealId === 'home-0').map(f => f.portionsConsumed) }))).toEqual({ remaining: 2, facts: [2] });
  expect(await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return { remaining: saved.cookedMeals.find(m => m.id === 'home-0').portionsRemaining, facts: saved.mealConsumptions.filter(f => f.cookedMealId === 'home-0').map(f => f.portionsConsumed) };
  })).toEqual({ remaining: 2, facts: [2] });
  await page.getByRole('button', { name: 'Actions for Home meal 0', exact: true }).click();
  await page.evaluate(() => { findCookedMeal('home-0').portionsRemaining = 1; });
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  await expect(page.locator('#home-food-error')).toContainText('changed');
});

test('ingredients amount controls stay on Home and persist the remaining quantity', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
  await page.getByRole('button', { name: 'Actions for Chickpeas', exact: true }).click();
  await page.getByLabel('Amount used').fill('0.5');
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  await expect(page.locator('#dashboard')).toBeVisible();
  await expect(page.locator('#home-food-list')).toContainText('1.5 cans');
});

test('pantry storage preserves bought date and counts a thawed stint on refreezing', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    AppState.pantry = [{ id: 'chicken', name: 'Chicken Breast', category: 'Protein', storage: 'fridge', purchaseDate: todayISO(), quantity: 1, unit: 'kg', shelfLifeDays: 2 }]; renderDashboard();
  });
  await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
  async function move() {
    await page.getByRole('button', { name: 'Actions for Chicken Breast', exact: true }).click();
    await page.getByRole('button', { name: 'Move storage', exact: true }).click();
  }
  await move();
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  expect(await page.evaluate(() => AppState.pantry[0].storage)).toBe('freezer');
  await move();
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.locator('#home-food-error')).toContainText('actual thaw day');
  await page.getByLabel('Actual thaw day').fill(await page.evaluate(() => todayISO()));
  await page.getByLabel('Thaw method', { exact: true }).selectOption('fridge');
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.locator('#home-food-dialog')).not.toBeVisible();
  await move();
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  expect(await page.evaluate(() => ({ storage: AppState.pantry[0].storage, used: AppState.pantry[0].fridgeDaysUsed, sameBought: AppState.pantry[0].purchaseDate === todayISO(), current: AppState.pantry[0].historyAt === AppState.pantry[0].updatedAt }))).toEqual({ storage: 'freezer', used: 1, sameBought: true, current: true });
});

for (const scenario of ['missing-history', 'stale-history', 'printed-date', 'quick-thaw', 'expired', 'stale-modal', 'account-switch']) {
  test('storage refuses unsafe or incomplete input: ' + scenario, async ({ page }) => {
    await boot(page);
    const before = await page.evaluate(scenario => {
      const frozen = !['expired', 'stale-modal', 'account-switch'].includes(scenario);
      const item = { id: 'guard', name: 'Chicken Breast', category: 'Protein', storage: frozen ? 'freezer' : 'fridge', quantity: 1, unit: 'kg', purchaseDate: todayISO(), shelfLifeDays: 2 };
      if (scenario === 'stale-history') Object.assign(item, { fridgeDaysUsed: 0, frozenOn: todayISO(), historyAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' });
      if (scenario === 'printed-date') Object.assign(item, { dateMode: 'expiry', expiryDate: todayISO() });
      if (scenario === 'quick-thaw') Object.assign(item, { thawMethod: 'cold-water', fridgeSince: todayISO(), fridgeDaysUsed: 0 });
      if (scenario === 'expired') item.purchaseDate = '2020-01-01';
      AppState.pantry = [item]; renderDashboard();
      return JSON.stringify(item);
    }, scenario);
    await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
    await page.getByRole('button', { name: 'Actions for Chicken Breast', exact: true }).click();
    await page.getByRole('button', { name: 'Move storage', exact: true }).click();
    if (await page.locator('#home-thaw-day').count()) {
      await page.getByLabel('Actual thaw day').fill(await page.evaluate(() => todayISO()));
      await page.getByLabel('Thaw method', { exact: true }).selectOption('fridge');
    }
    if (scenario === 'stale-modal') await page.evaluate(() => { AppState.pantry[0].quantity = 0.5; });
    if (scenario === 'account-switch') await page.evaluate(() => { AppState.currentUser = { uid: 'different-test-account' }; });
    await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
    await expect(page.locator('#home-food-error')).not.toBeEmpty();
    const after = await page.evaluate(() => JSON.stringify(AppState.pantry[0]));
    if (scenario !== 'stale-modal') expect(after).toBe(before);
    else expect(JSON.parse(after).quantity).toBe(0.5);
  });
}

test('unclassified raw food asks for its canonical type before freezing', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    AppState.pantry = [{ id: 'unknown', name: 'Unlisted poultry cut', storage: 'fridge', purchaseDate: todayISO(), quantity: 1, shelfLifeDays: 2 }]; renderDashboard();
  });
  await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
  await page.getByRole('button', { name: 'Actions for Unlisted poultry cut', exact: true }).click();
  await page.getByRole('button', { name: 'Move storage', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.locator('#home-food-error')).toContainText('Choose the food type');
  await page.getByLabel('Food type', { exact: true }).selectOption('raw-poultry');
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.locator('#home-food-dialog')).not.toBeVisible();
  expect(await page.evaluate(() => ({ storage: AppState.pantry[0].storage, type: AppState.pantry[0].foodType, category: AppState.pantry[0].category }))).toEqual({ storage: 'freezer', type: 'raw-poultry', category: 'Protein' });
});

test('Everything labels unsafe meals and refuses consumption without changing facts', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { findCookedMeal('home-0').cookedDate = '2020-01-01'; renderDashboard(); });
  await page.getByRole('button', { name: 'Everything', exact: true }).click();
  await expect(page.locator('#home-food-list')).toContainText('Do not use · past safe fridge time');
  await page.getByRole('button', { name: 'Actions for Home meal 0', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  await expect(page.locator('#home-food-error')).not.toBeEmpty();
  expect(await page.evaluate(() => findCookedMeal('home-0').portionsRemaining)).toBe(4);
  expect(await page.evaluate(() => AppState.mealConsumptions.filter(f => f.cookedMealId === 'home-0'))).toEqual([]);
});

test('a failed durable amount save restores both stock and consumption facts', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Actions for Home meal 0', exact: true }).click();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) { if (key === STORAGE_KEY) throw new DOMException('Synthetic quota failure', 'QuotaExceededError'); return original.call(this, key, value); };
  });
  await page.getByLabel('Portions used').fill('2');
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  await expect(page.locator('#home-food-dialog')).toBeVisible();
  expect(await page.evaluate(() => ({ remaining: findCookedMeal('home-0').portionsRemaining, facts: AppState.mealConsumptions.filter(f => f.cookedMealId === 'home-0') }))).toEqual({ remaining: 4, facts: [] });
});

test('ready-food thaw refuses a destination unsafe under the original cooked date', async ({ page }) => {
  await boot(page);
  const before = await page.evaluate(() => {
    const meal = findCookedMeal('home-0');
    const day = new Date(todayISO() + 'T12:00:00Z'); day.setUTCDate(day.getUTCDate() - 10);
    Object.assign(meal, { storage: 'freezer', cookedDate: day.toISOString().slice(0, 10), fridgeLife: 4, freezerLife: 90 });
    renderDashboard(); return JSON.stringify(meal);
  });
  await page.getByRole('button', { name: 'Actions for Home meal 0', exact: true }).click();
  await page.getByRole('button', { name: 'Move storage', exact: true }).click();
  await expect(page.locator('#home-food-error')).toContainText('unsafe');
  expect(await page.evaluate(() => JSON.stringify(findCookedMeal('home-0')))).toBe(before);
});

test('prepared stock uses and corrects amounts directly, and thaw requires a nonextended fridge expiry', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    AppState.flavors = [{ id: 'flv-home', name: 'Home sauce' }];
    AppState.preparedFlavors = [{ id: 'pf-home', flavorId: 'flv-home', portionsInitial: 4, portionsRemaining: 4, storage: 'fridge', preparedAt: todayISO(), expiresAt: todayISO() }]; renderDashboard();
  });
  await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
  async function open() { await page.getByRole('button', { name: 'Actions for Home sauce', exact: true }).click(); }
  await open();
  await page.getByLabel('Amount used').fill('2');
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  expect(await page.evaluate(() => findPreparedFlavor('pf-home').portionsRemaining)).toBe(2);
  await open();
  await page.getByRole('button', { name: 'Correct quantity', exact: true }).click();
  await page.getByLabel('Correct amount').fill('3');
  await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
  expect(await page.evaluate(() => findPreparedFlavor('pf-home').portionsRemaining)).toBe(3);
  await open();
  await page.getByRole('button', { name: 'Move storage', exact: true }).click();
  expect(await page.evaluate(() => findPreparedFlavor('pf-home').storage)).toBe('freezer');
  await open();
  await page.getByRole('button', { name: 'Move storage', exact: true }).click();
  await expect(page.locator('#home-food-error')).not.toBeEmpty();
  await page.getByLabel('Confirmed fridge expiry (cannot extend recorded expiry)').fill(await page.evaluate(() => todayISO()));
  await page.getByRole('button', { name: 'Move storage', exact: true }).click();
  expect(await page.evaluate(() => ({ storage: findPreparedFlavor('pf-home').storage, preparedAt: findPreparedFlavor('pf-home').preparedAt, expiry: findPreparedFlavor('pf-home').expiresAt }))).toEqual({ storage: 'fridge', preparedAt: await page.evaluate(() => todayISO()), expiry: await page.evaluate(() => todayISO()) });
});

test('Home reflows on desktop, 360px and doubled text', async ({ page }) => {
  await boot(page);
  const path = require('node:path');
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(require('node:os').tmpdir(), 'home-command-final-' + width + '.png'), fullPage: true });
  }
  await page.evaluate(() => {
    findCookedMeal('home-0').name = 'Roasted chicken with vegetables and long grain rice';
    renderDashboard();
    const sizes = [...document.body.querySelectorAll('*')].filter(e => !['SCRIPT', 'STYLE'].includes(e.tagName)).map(e => [e, parseFloat(getComputedStyle(e).fontSize)]);
    sizes.forEach(([e, size]) => { if (size) e.style.fontSize = size * 2 + 'px'; });
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const geometry = await page.evaluate(() => {
    const rect = selector => { const r=document.querySelector(selector).getBoundingClientRect(); return { top:r.top, bottom:r.bottom, width:r.width, height:r.height }; };
    const name=document.querySelector('#home-food-list strong');
    const meta=document.querySelector('#home-food-list .dash-ready-meta');
    return { actions:rect('.routine-log-actions'), food:rect('.home-food'), row:rect('.home-food-row'), name:name.textContent, meta:meta.textContent, nameClipped:name.scrollWidth>name.clientWidth, metaClipped:meta.scrollWidth>meta.clientWidth };
  });
  expect(geometry.name).toBe('Roasted chicken with vegetables and long grain rice');
  expect(geometry.meta).toContain('cooked ');
  expect(geometry.nameClipped).toBe(false);
  expect(geometry.metaClipped).toBe(false);
  require('node:fs').writeFileSync(path.join(require('node:os').tmpdir(), 'home-rework-geometry.json'), JSON.stringify(geometry,null,2));
  await page.screenshot({ path: path.join(require('node:os').tmpdir(), 'home-command-final-360-text200.png'), fullPage: true });
});

test('keyboard can confirm an amount and returns to the food search', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Actions for Home meal 0', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Portions used')).toBeFocused();
  await page.getByLabel('Portions used').fill('2');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#home-food-dialog')).not.toBeVisible();
  await expect(page.getByLabel('Search your food')).toBeFocused();
  expect(await page.evaluate(() => findCookedMeal('home-0').portionsRemaining)).toBe(2);
});

test('legacy portion boundary refuses unknown cooked dates without facts', async ({ page }) => {
  await boot(page);
  expect(await page.evaluate(() => {
    findCookedMeal('home-0').cookedDate = '';
    const before = AppState.mealConsumptions.length;
    useCookedPortion('home-0');
    return { remaining: findCookedMeal('home-0').portionsRemaining, facts: AppState.mealConsumptions.length - before };
  })).toEqual({ remaining: 4, facts: 0 });
});

test('unitless pantry use refuses and offers a unit correction', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { delete AppState.pantry[0].unit; renderDashboard(); });
  await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
  await page.getByRole('button', { name: 'Actions for Chickpeas', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  expect(await page.evaluate(() => AppState.pantry[0].quantity)).toBe(2);
  await page.getByRole('button', { name: 'Correct unit', exact: true }).click();
  await page.getByLabel('Recorded unit', { exact: true }).fill('cans');
  await page.getByRole('button', { name: 'Confirm unit', exact: true }).click();
  expect(await page.evaluate(() => AppState.pantry[0].unit)).toBe('cans');
});

test('Home corrects cooked portions and staple levels without consumption facts', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Actions for Home meal 0', exact: true }).click();
  await page.getByRole('button', { name: 'Correct quantity', exact: true }).click({ timeout: 2000 });
  await page.getByLabel('Correct portions', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
  expect(await page.evaluate(() => findCookedMeal('home-0').portionsRemaining)).toBe(2);
  await page.evaluate(() => { AppState.pantry = [{ id: 'rice', name: 'Rice', staple: true, stockLevel: 'low', quantity: null, storage: 'pantry' }]; renderDashboard(); });
  await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
  await page.getByRole('button', { name: 'Actions for Rice', exact: true }).click();
  await page.getByLabel('Stock level', { exact: true }).selectOption('full');
  await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
  expect(await page.evaluate(() => ({ level: AppState.pantry[0].stockLevel, facts: AppState.mealConsumptions.length }))).toEqual({ level: 'full', facts: 0 });
});

test('compact command hierarchy keeps routine logging above food and one row action', async ({ page }) => {
  await boot(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const geometry = await page.evaluate(() => ({
    actions: document.querySelector('.routine-log-actions').getBoundingClientRect().bottom,
    food: document.querySelector('.home-food').getBoundingClientRect().top,
    rowHeight: document.querySelector('.home-food-row').getBoundingClientRect().height,
    buttons: document.querySelectorAll('.home-food-row:first-child button').length
  }));
  expect(geometry.actions).toBeLessThan(geometry.food);
  expect(geometry.rowHeight).toBeLessThan(110);
  expect(geometry.buttons).toBe(1);
  await expect(page.locator('#home-secondary')).toContainText('Meal prep');
});

for (const scenario of ['invalid-day', 'future-day', 'cloud-not-ready', 'duplicate-id', 'tombstone']) {
  test('common portion boundary refuses ' + scenario, async ({ page }) => {
    await boot(page);
    expect(await page.evaluate(scenario => {
      const meal = findCookedMeal('home-0');
      if (scenario === 'invalid-day') meal.cookedDate = '2026-02-30';
      if (scenario === 'future-day') meal.cookedDate = '2099-01-01';
      if (scenario === 'cloud-not-ready') { AppState.currentUser = { uid: 'synthetic' }; AppState.cloudReady = false; }
      if (scenario === 'duplicate-id') AppState.cookedMeals.push({ ...meal });
      if (scenario === 'tombstone') ensureDeletions().cookedMeals[meal.id] = new Date().toISOString();
      useCookedPortion(meal.id);
      return { remaining: meal.portionsRemaining, facts: AppState.mealConsumptions.length };
    }, scenario)).toEqual({ remaining: 4, facts: 0 });
  });
}

test('rendered legacy consumption refuses stale state, account changes and repeated callbacks', async ({ page }) => {
  await boot(page);
  expect(await page.evaluate(() => {
    const meal = findCookedMeal('home-0');
    const handler = new Function(cookedPortionAction(meal).replaceAll('&quot;', '"'));
    meal.portionsRemaining = 3;
    handler();
    const afterStale = meal.portionsRemaining;
    meal.portionsRemaining = 4;
    AppState.currentUser = { uid: 'different' }; AppState.cloudReady = true;
    handler();
    const afterAccount = meal.portionsRemaining;
    AppState.currentUser = null;
    handler(); handler();
    return { afterStale, afterAccount, remaining: meal.portionsRemaining, facts: AppState.mealConsumptions.length };
  })).toEqual({ afterStale: 3, afterAccount: 4, remaining: 3, facts: 1 });
});

test('storage replacement focuses first field and Escape returns focus', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => { AppState.pantry = [{ id:'focus', name:'Chicken Breast', storage:'freezer', quantity:1, unit:'kg', purchaseDate:todayISO(), fridgeDaysUsed:0, frozenOn:todayISO() }]; renderDashboard(); });
  await page.getByRole('button', { name:'Ingredients & prep', exact:true }).click();
  await page.getByRole('button', { name:'Actions for Chicken Breast', exact:true }).click();
  await page.getByRole('button', { name:'Move storage', exact:true }).click();
  await expect(page.getByLabel('Actual thaw day')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Search your food')).toBeFocused();
});

test('quantity correction preserves immutable facts and rolls back a refused save', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name:'Actions for Home meal 0', exact:true }).click();
  await page.getByRole('button', { name:'Confirm use', exact:true }).click();
  const facts = await page.evaluate(() => JSON.stringify(AppState.mealConsumptions));
  await page.getByRole('button', { name:'Actions for Home meal 0', exact:true }).click();
  await page.getByRole('button', { name:'Correct quantity', exact:true }).click();
  await page.getByLabel('Correct portions').fill('1.5');
  await page.getByRole('button', { name:'Confirm correction', exact:true }).click();
  await expect(page.locator('#home-food-error')).toContainText('refused');
  await page.getByLabel('Correct portions').fill('2');
  await page.getByRole('button', { name:'Confirm correction', exact:true }).click();
  expect(await page.evaluate(() => ({ remaining:findCookedMeal('home-0').portionsRemaining, initial:findCookedMeal('home-0').initialPortions, facts:JSON.stringify(AppState.mealConsumptions) }))).toEqual({ remaining:2, initial:3, facts });
  await page.getByRole('button', { name:'Actions for Home meal 0', exact:true }).click();
  await page.getByRole('button', { name:'Correct quantity', exact:true }).click();
  const before = await page.evaluate(() => JSON.stringify(findCookedMeal('home-0')));
  await page.evaluate(() => { const original=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v) { if(k===STORAGE_KEY) throw new DOMException('Quota','QuotaExceededError'); return original.call(this,k,v); }; });
  await page.getByLabel('Correct portions').fill('1');
  await page.getByRole('button', { name:'Confirm correction', exact:true }).click();
  await expect(page.locator('#home-food-error')).toContainText('Could not save');
  expect(await page.evaluate(() => JSON.stringify(findCookedMeal('home-0')))).toBe(before);
  expect(await page.evaluate(() => JSON.stringify(AppState.mealConsumptions))).toBe(facts);
});

// AP-MP-20261224-053: Home shows "Use by" under the same condition as Kitchen.
test('Home and Kitchen agree on when a pantry lot shows Use by', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-22T12:00:00'));
  await boot(page);
  // A null shelfLifeDays would fall back to the category default, so 'unknown' stands for no estimate.
  // Chicken Breast has a 2-day fridge limit and was bought today, so the limit ends Dec 24.
  await page.evaluate(() => {
    const lot = (id, shelfLifeDays) => ({ id, name: 'Chicken Breast', category: 'Protein', storage: 'fridge',
      quantity: 1, unit: 'kg', purchaseDate: '2026-12-22', shelfLifeDays });
    AppState.pantry = [lot('estimate-earlier', 1), lot('limit-earlier', 5), lot('equal', 2), lot('no-estimate', 'unknown')];
    homeFoodView = { type: 'everything', storage: 'all', search: 'chicken' };
    renderDashboard();
  });
  const expected = { 'estimate-earlier': false, 'limit-earlier': true, equal: true, 'no-estimate': true };
  const stored = await page.evaluate(() => JSON.stringify(AppState.pantry));
  expect(await page.evaluate(() => AppState.pantry.map(p => pantryDateSignal(p).daysLeft))).toEqual([1, 5, 2, null]);
  const home = await page.evaluate(() => Object.fromEntries(homeFoodRecords()
    .filter(r => r.kind === 'pantry').map(r => [r.id, r.meta.includes('Use by Dec 24')])));
  expect(home).toEqual(expected);
  await expect(page.locator('#home-food-list .home-food-row')).toHaveCount(4);
  await expect(page.locator('#home-food-list').getByText('Use by Dec 24')).toHaveCount(3);
  await page.locator('[data-tab="fridge"]:visible').first().click();
  await page.evaluate(() => renderPantry());
  for (const [id, shown] of Object.entries(expected)) {
    const chip = page.locator('.pi-item:has([onclick*="\'' + id + '\'"]) .pi-date', { hasText: 'Use by Dec 24' });
    await expect(chip, id).toHaveCount(shown ? 1 : 0);
  }
  expect(await page.evaluate(() => JSON.stringify(AppState.pantry))).toBe(stored);
});

// AP-MP-20261224-102: unusable food offers no Confirm use, but its recorded amount can be corrected.
const unusableLots = {
  expired: { reason: 'Past safe fridge time', lot: { storage: 'fridge', purchaseDate: '2020-01-01' } },
  frozen: { reason: 'Frozen. Thaw it with Move storage', lot: { storage: 'freezer', fridgeDaysUsed: 0, frozenOn: 'TODAY', historyAt: 'STAMP', updatedAt: 'STAMP' } },
  'unknown amount': { reason: 'Amount unknown', lot: { storage: 'fridge', quantity: null } },
  'none left': { reason: 'None left', lot: { storage: 'fridge', quantity: 0 } },
  'printed date passed': { reason: 'Past its printed expiry date', lot: { storage: 'fridge', dateMode: 'expiry', expiryDate: '2020-01-01' } }
};

async function openLot(page, lot) {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await page.evaluate(lot => {
    const item = Object.assign({ id: 'lot', name: 'Chicken Breast', category: 'Protein', quantity: 5, unit: 'kg', purchaseDate: todayISO(), shelfLifeDays: 2 }, lot);
    if (item.frozenOn === 'TODAY') item.frozenOn = todayISO();
    if (item.historyAt === 'STAMP') item.historyAt = item.updatedAt = '2026-01-01T00:00:00.000Z';
    AppState.pantry = [item]; renderDashboard();
  }, lot);
  await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
  await page.getByRole('button', { name: 'Actions for Chicken Breast', exact: true }).click();
}

const lotState = page => page.evaluate(() => {
  const { quantity, updatedAt, historyAt, ...rest } = AppState.pantry[0];
  const signal = pantryDateSignal(AppState.pantry[0]);
  return { quantity, updatedAt, historyAt, rest, safety: signal.safety, kind: signal.kind, facts: AppState.mealConsumptions.length };
});

for (const [name, { reason, lot }] of Object.entries(unusableLots)) {
  test('unusable pantry lot says why and corrects only its amount: ' + name, async ({ page }) => {
    await openLot(page, lot);
    const dialog = page.locator('#home-food-dialog');
    await expect(dialog).toContainText(reason);
    await expect(page.locator('#home-confirm-use')).toBeHidden();
    await expect(page.locator('#home-use-amount')).toBeHidden();
    const before = await lotState(page);
    await page.getByRole('button', { name: 'Correct quantity', exact: true }).click();
    await page.getByLabel('Correct amount').fill('');
    await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
    await expect(page.locator('#home-food-error')).toContainText('Correction refused');
    await page.getByLabel('Correct amount').fill('-1');
    await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
    await expect(page.locator('#home-food-error')).toContainText('Correction refused');
    expect(await lotState(page)).toEqual(before);
    await page.getByLabel('Correct amount').fill('2');
    await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    const after = await lotState(page);
    expect(after.quantity).toBe(2);
    expect(after.rest).toEqual(before.rest);
    expect(after.safety).toEqual(before.safety);
    expect(after.facts).toBe(before.facts);
    expect(after.updatedAt).not.toBe(before.updatedAt);
    // Current thaw history stays current; a lot without history gains none.
    expect(after.historyAt).toBe(before.historyAt ? after.updatedAt : undefined);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem(STORAGE_KEY)).pantry[0].quantity)).toBe(2);
  });
}

test('a fresh pantry lot keeps Confirm use and both use and correction work', async ({ page }) => {
  await openLot(page, { storage: 'fridge' });
  await expect(page.locator('#home-food-dialog')).toContainText('Use the recorded unit.');
  await page.getByLabel('Amount used').fill('6');
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  await expect(page.locator('#home-food-error')).toContainText('no more than what is left');
  await page.getByLabel('Amount used').fill('1');
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  expect((await lotState(page)).quantity).toBe(4);
  await page.getByRole('button', { name: 'Actions for Chicken Breast', exact: true }).click();
  await page.getByRole('button', { name: 'Correct quantity', exact: true }).click();
  await page.getByLabel('Correct amount').fill('3');
  await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
  expect((await lotState(page)).quantity).toBe(3);
});

for (const scenario of ['account-switch', 'cloud-not-ready', 'tombstone', 'duplicate-id', 'changed-record', 'failed-save']) {
  test('correcting an expired lot keeps its guards: ' + scenario, async ({ page }) => {
    await openLot(page, unusableLots.expired.lot);
    await page.getByRole('button', { name: 'Correct quantity', exact: true }).click();
    await page.getByLabel('Correct amount').fill('2');
    await page.evaluate(scenario => {
      if (scenario === 'account-switch') { AppState.currentUser = { uid: 'other' }; AppState.cloudReady = true; }
      if (scenario === 'cloud-not-ready') { AppState.currentUser = { uid: 'other' }; AppState.cloudReady = false; }
      if (scenario === 'tombstone') ensureDeletions().pantry.lot = new Date().toISOString();
      if (scenario === 'duplicate-id') AppState.pantry.push({ ...AppState.pantry[0] });
      if (scenario === 'changed-record') AppState.pantry[0].name = 'Chicken Thigh';
      if (scenario === 'failed-save') {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function(k, v) { if (k === STORAGE_KEY) throw new DOMException('Quota', 'QuotaExceededError'); return original.call(this, k, v); };
      }
    }, scenario);
    const before = await page.evaluate(() => JSON.stringify(AppState.pantry));
    await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
    await expect(page.locator('#home-food-error')).not.toBeEmpty();
    expect(await page.evaluate(() => JSON.stringify(AppState.pantry))).toBe(before);
  });
}

test('an expired prepared flavor offers no use, and its amount can be corrected', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await page.evaluate(() => {
    AppState.flavors = [{ id: 'flv', name: 'Old sauce' }];
    AppState.preparedFlavors = [{ id: 'pf', flavorId: 'flv', portionsInitial: 4, portionsRemaining: 4, storage: 'fridge', preparedAt: '2020-01-01', expiresAt: '2020-01-05' }];
    renderDashboard();
  });
  await page.getByRole('button', { name: 'Ingredients & prep', exact: true }).click();
  await page.getByRole('button', { name: 'Actions for Old sauce', exact: true }).click();
  await expect(page.locator('#home-food-dialog')).toContainText('recorded expiry (2020-01-05) has passed');
  await expect(page.locator('#home-confirm-use')).toBeHidden();
  await page.getByRole('button', { name: 'Correct quantity', exact: true }).click();
  await page.getByLabel('Correct amount').fill('2');
  await page.getByRole('button', { name: 'Confirm correction', exact: true }).click();
  expect(await page.evaluate(() => ({ left: AppState.preparedFlavors[0].portionsRemaining, expiry: AppState.preparedFlavors[0].expiresAt, facts: AppState.mealConsumptions.length }))).toEqual({ left: 2, expiry: '2020-01-05', facts: 0 });
});
