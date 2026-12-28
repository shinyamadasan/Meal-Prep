const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// AP-MP-20261225-118: JSON export/import keeps Cook History. Every value here is synthetic.

const TAG = '"><img src=x onerror="window.__xss=1">';
const entry = (recipeId, date, extra) => ({ recipeId, recipeName: 'Dish ' + recipeId, date, servings: 2, ...extra });
const at = minutes => new Date(Date.UTC(2026, 0, 1, 0, minutes)).toISOString();
const HISTORY = [entry('r2', at(20)), entry('r1', at(10), { servings: 1.5 })];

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

const history = page => page.evaluate(() => AppState.cookHistory);
const seed = (page, rows) => page.evaluate(r => { AppState.cookHistory = r; saveData(); }, rows);

async function chooseFile(page, data) {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => importData());
  await (await chooser).setFiles({
    name: 'import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data))
  });
}

async function importFile(page, data) {
  await page.evaluate(() => document.querySelectorAll('.success-message').forEach(el => el.remove()));
  await chooseFile(page, data);
  await page.locator('.confirm-overlay').getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText(/^Import(ed)?\b.*(data|collection)/).first()).toBeVisible();
}

async function exportFile(page) {
  const download = page.waitForEvent('download');
  await page.evaluate(() => exportData());
  return JSON.parse(fs.readFileSync(await (await download).path(), 'utf8'));
}

test('an exported household imports into an empty one with the same Cook History', async ({ page, browser, baseURL }) => {
  await load(page);
  await seed(page, HISTORY);
  const file = await exportFile(page);

  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const fresh = await context.newPage();
  await load(fresh);
  expect(await history(fresh)).toEqual([]);
  await importFile(fresh, file);
  expect(await history(fresh)).toEqual(HISTORY);
  await fresh.reload({ waitUntil: 'domcontentloaded' });
  await waitForRestored(fresh, () => AppState.cookHistory.length === 2);
  expect(await history(fresh)).toEqual(HISTORY);
  await context.close();
});

test('import unions by recipe and date, newest first, and a second import adds nothing', async ({ page }) => {
  await load(page);
  const mine = [entry('r1', at(30)), entry('r1', at(10), { recipeName: 'Mine' })];
  await seed(page, mine);
  const file = { cookHistory: [
    entry('r2', at(40)),
    entry('r2', at(40)),                             // repeated inside the file
    entry('r1', at(10), { recipeName: 'Theirs' }),   // same recipe and date: existing wins
    entry('r2', at(10)),                             // same date, other recipe
    entry('r1', at(5))
  ] };
  const expected = [file.cookHistory[0], mine[0], mine[1], file.cookHistory[3], file.cookHistory[4]];
  await importFile(page, file);
  expect(await history(page)).toEqual(expected);
  await importFile(page, file);
  expect(await history(page)).toEqual(expected);
});

test('the 100 cap keeps every existing entry and fills the room with the newest imported', async ({ page }) => {
  await load(page);
  const mine = Array.from({ length: 98 }, (_, i) => entry('mine', at(200 - i)));
  await seed(page, mine);
  await importFile(page, { cookHistory: [entry('old', at(1)), entry('new', at(500)), entry('mid', at(2))] });
  const result = await history(page);
  expect(result).toHaveLength(100);
  expect(result.filter(h => h.recipeId === 'mine')).toEqual(mine);
  expect(result[0].recipeId).toBe('new');
  expect(result[99].recipeId).toBe('mid');
});

test('files from versions 1.1-1.6 without cookHistory leave history unchanged', async ({ page }) => {
  await load(page);
  await seed(page, HISTORY);
  for (const version of ['1.1', '1.2', '1.3', '1.4', '1.5', '1.6']) {
    const id = 'old-' + version;
    await importFile(page, { version, recipes: [{ id, name: id, baseIngredients: [] }] });
    expect(await page.evaluate(i => AppState.recipes.some(r => r.id === i), id), version).toBe(true);
    expect(await history(page), version).toEqual(HISTORY);
  }
});

test('malformed cookHistory is rejected before any state changes', async ({ page }) => {
  await load(page);
  await seed(page, HISTORY);
  const state = () => page.evaluate(() => JSON.stringify([snapshotData(), localStorage.getItem('mealPrepBackup')]));
  const before = await state();
  const bad = [
    'nope', {}, [null], ['text'],
    [entry({}, at(1))], [entry('r', 5)], [entry('r', at(1), { recipeName: {} })],
    [entry('r', at(1), { servings: TAG })], [entry('r', at(1), { servings: {} })]
  ];
  for (const cookHistory of bad) {
    await page.evaluate(() => document.querySelectorAll('.error-message').forEach(el => el.remove()));
    await chooseFile(page, { recipes: [{ id: 'never', name: 'Never', baseIngredients: [] }], cookHistory });
    await expect(page.getByText('Failed to import data.').first(), JSON.stringify(cookHistory)).toBeVisible();
    await expect(page.locator('.confirm-overlay')).toHaveCount(0);
    expect(await state(), JSON.stringify(cookHistory)).toBe(before);
  }
});

test('imported history text stays inert on Home, and so does a hostile stored servings value', async ({ page }) => {
  await load(page);
  const open = () => page.evaluate(() => {
    renderDashboard();
    document.getElementById('home-secondary').open = true;
    document.getElementById('dash-history').open = true;
  });
  await importFile(page, { cookHistory: [entry(TAG, TAG, { recipeName: TAG })] });
  await open();
  await expect(page.locator('#dash-history .dash-history-name')).toHaveText(TAG);
  // A value already stored (cloud or cache) never passed the import check.
  await seed(page, [entry('r', at(1), { servings: TAG })]);
  await open();
  await expect(page.locator('#dash-history .dash-history-meta')).toContainText(TAG);
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(page.locator('#dash-history img')).toHaveCount(0);
});
