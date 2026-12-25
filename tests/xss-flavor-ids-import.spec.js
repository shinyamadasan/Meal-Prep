const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// AP-MP-20261224-076: imported flavor and prepared-flavor ids reach the inline handlers on the
// flavor cards. Every value here is synthetic.

// One id breaks out of the attribute with a double quote. The other has no quote character at
// all and relies on the browser decoding the entity before the handler is compiled.
const QUOTE = 'a" onmouseover="window.__xss=1" x="';
const ENTITY = 'b&#39;);window.__xss=1;//';
const FLAVOR_IDS = ['flv-' + QUOTE, 'flv-' + ENTITY];
const PREPARED_IDS = ['pfl-' + QUOTE, 'pfl-' + ENTITY];
const LISTS = '#flavor-list, #prepared-flavors-list, #fridge-prepared-flavors-list';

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

async function importFile(page, data) {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => importData());
  await (await chooser).setFiles({
    name: 'flavors.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data))
  });
  await page.locator('.confirm-overlay').getByRole('button', { name: 'Import', exact: true }).click();
}

const records = (flavorIds, preparedIds) => ({
  flavors: flavorIds.map((id, i) => ({ id, name: 'Sauce ' + i })),
  preparedFlavors: preparedIds.map((id, i) => ({
    id, flavorId: flavorIds[i], portionsInitial: 4, portionsRemaining: 4, storage: 'fridge'
  }))
});

const storedIds = page => page.evaluate(() => ({
  flavors: AppState.flavors.map(f => f.id).sort(),
  prepared: AppState.preparedFlavors.map(p => [p.id, p.flavorId]).sort()
}));

// Runs every inline handler on the three card lists once, with the targets replaced by
// recorders, so a breakout would run and the arguments can be compared.
async function fireHandlers(page) {
  return page.evaluate(selector => {
    const errors = [];
    const onError = e => errors.push(String(e.message));
    window.addEventListener('error', onError);
    const names = ['toggleFlavorDetail', 'openPrepareFlavorDialog', 'openEditFlavorModal', 'deleteFlavor',
      'useOnePreparedFlavor'];
    const real = {};
    const calls = [];
    names.forEach(n => { real[n] = window[n]; window[n] = (...args) => calls.push([n, ...args.map(String)]); });
    document.querySelectorAll(selector).forEach(list => list.querySelectorAll('*').forEach(el => {
      ['onclick', 'onmouseover'].forEach(prop => { if (el[prop]) el[prop].call(el, new Event(prop.slice(2))); });
    }));
    names.forEach(n => { window[n] = real[n]; });
    window.removeEventListener('error', onError);
    return { errors, calls };
  }, LISTS);
}

test('imported flavor ids run no script on either card surface, before or after reload', async ({ page }) => {
  await load(page);
  await importFile(page, records(FLAVOR_IDS, PREPARED_IDS));
  await page.waitForFunction(() => AppState.preparedFlavors.length === 2);
  const expected = {
    flavors: [...FLAVOR_IDS].sort(),
    prepared: PREPARED_IDS.map((id, i) => [id, FLAVOR_IDS[i]]).sort()
  };
  expect(await storedIds(page)).toEqual(expected);

  for (const pass of ['first open', 'after reload']) {
    if (pass === 'after reload') {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForRestored(page, () => AppState.preparedFlavors.length === 2);
    }
    for (const [tab, list] of [['flavors', '#flavor-list'], ['flavors', '#prepared-flavors-list'],
      ['fridge', '#fridge-prepared-flavors-list']]) {
      await page.evaluate(t => showTab(t), tab);
      await expect(page.locator(list + ' > *')).toHaveCount(2);
    }
    await expect(page.locator('[onmouseover]')).toHaveCount(0);
    const fired = await fireHandlers(page);
    expect(fired.errors).toEqual([]);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    // Each handler receives the id exactly as stored.
    for (const id of FLAVOR_IDS) {
      for (const name of ['toggleFlavorDetail', 'openPrepareFlavorDialog', 'openEditFlavorModal', 'deleteFlavor']) {
        expect(fired.calls).toContainEqual([name, id]);
      }
    }
    for (const id of PREPARED_IDS) {
      expect(fired.calls.filter(c => c[0] === 'useOnePreparedFlavor' && c[1] === id)).toHaveLength(2);
    }
    expect(await storedIds(page)).toEqual(expected);
  }
});

for (const [label, suffix] of [['an apostrophe', "lola's"], ['a double quote', QUOTE]]) {
  test(`every flavor card control works for ids containing ${label}`, async ({ page }) => {
    await load(page);
    const flavorId = 'flv-' + suffix;
    const preparedId = 'pfl-' + suffix;
    await importFile(page, records([flavorId], [preparedId]));
    await page.waitForFunction(() => AppState.preparedFlavors.length === 1);
    await page.evaluate(() => showTab('flavors'));
    const card = page.locator('#flavor-list .flavor-card');
    const detail = card.locator('.flavor-detail');

    await expect(detail).toBeHidden();
    await card.locator('.flavor-head').click();
    await expect(detail).toBeVisible();
    await card.locator('.flavor-head').click();
    await expect(detail).toBeHidden();
    await card.locator('.flavor-head').click();

    const remaining = () => page.evaluate(() => AppState.preparedFlavors.map(p => [p.id, p.portionsRemaining]));
    await page.locator('#prepared-flavors-list .prepared-flavor-use').click();
    expect(await remaining()).toEqual([[preparedId, 3]]);
    await page.evaluate(() => showTab('fridge'));
    await page.locator('#fridge-prepared-flavors-list .prepared-flavor-use').click();
    expect(await remaining()).toEqual([[preparedId, 2]]);
    await page.evaluate(() => showTab('flavors'));

    // Replace batch keeps the stored id; with no batch the same button reads I made this.
    await card.locator('.flavor-head').click();
    if (await detail.isHidden()) await card.locator('.flavor-head').click();
    await card.getByRole('button', { name: 'Replace batch' }).click();
    await page.locator('#prepared-flavor-portions').fill('5');
    await page.locator('.confirm-ok-btn').click();
    expect(await remaining()).toEqual([[preparedId, 5]]);

    await page.evaluate(() => { AppState.preparedFlavors = []; renderPreparedFlavors(); renderFlavors(); });
    await card.locator('.flavor-head').click();
    await card.getByRole('button', { name: 'I made this' }).click();
    await page.locator('#prepared-flavor-portions').fill('2');
    await page.locator('.confirm-ok-btn').click();
    expect(await page.evaluate(() => AppState.preparedFlavors.map(p => [p.flavorId, p.portionsRemaining])))
      .toEqual([[flavorId, 2]]);

    await card.locator('.flavor-head').click();
    await card.getByRole('button', { name: 'Edit' }).click();
    await expect(page.locator('#flavor-name')).toHaveValue('Sauce 0');
    await page.evaluate(() => closeFlavorModal());

    await card.getByRole('button', { name: 'Delete' }).click();
    await page.locator('.confirm-ok-btn').click();
    await expect(card).toHaveCount(0);
    expect(await page.evaluate(() => AppState.flavors.length)).toBe(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
}
