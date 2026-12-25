const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

/**
 * Browse Ingredients: the × on a highlighted chip used to delete the pantry lot
 * (and tombstone it for every device) in one tap. It now asks first.
 * Synthetic data only, local server, Firebase blocked.
 */

async function openBrowser(page, size = { width: 390, height: 844 }) {
  await page.setViewportSize(size);
  await page.route('**/firebasejs/**', (r) => r.abort());
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.evaluate(() => {
    const lot = (id, name, extra) => Object.assign({
      id, name, category: 'Protein', storage: 'fridge', purchaseDate: todayISO(),
      shelfLifeDays: 3, unit: 'g', quantity: 500, staple: false, stockLevel: 'ok',
      updatedAt: new Date().toISOString()
    }, extra);
    const staple = INGREDIENT_DB.filter((i) => i.isStaple)
      .sort((a, b) => b.name.length - a.name.length)[0];
    const fresh = INGREDIENT_DB.filter((i) => !i.isStaple)
      .sort((a, b) => b.name.length - a.name.length)[0];
    AppState.deletions = {};
    AppState.pantry = [
      lot('lot_a', fresh.name, { expiryDate: '2099-01-02', dateMode: 'expiry' }),
      lot('lot_b', fresh.name, { quantity: 250, storage: 'freezer' }),
      lot('lot_s', staple.name, { category: 'Pantry', storage: 'pantry', staple: true, quantity: null })
    ];
    saveData();
    openIngredientBrowser();
  });
}

const snapshot = (page) => page.evaluate(() => ({
  pantry: JSON.stringify(AppState.pantry),
  ids: AppState.pantry.map((p) => p.id),
  tombstones: Object.keys((AppState.deletions || {}).pantry || {})
}));

const freshRemove = (page) =>
  page.locator('#ib-content .ib-chip--active:has(.ib-qty) .ib-remove');

for (const size of [{ width: 390, height: 844 }, { width: 320, height: 640 }]) {
  test(`remove targets are 44px, clear of other controls, no overflow at ${size.width}px`, async ({ page }) => {
    await openBrowser(page, size);
    const found = await page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect();
      const body = document.querySelector('.ib-modal-body');
      const bounds = box(body);
      return {
        overflow: body.scrollWidth - body.clientWidth,
        chips: Array.from(document.querySelectorAll('#ib-content .ib-chip--active')).map((chip) => {
          const r = box(chip.querySelector('.ib-remove'));
          const others = Array.from(chip.querySelectorAll('.ib-qty, .ib-level'));
          return {
            width: r.width,
            height: r.height,
            inside: r.left >= bounds.left && r.right <= bounds.right,
            others: others.length,
            overlaps: others.filter((o) => {
              const b = box(o);
              return r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom;
            }).length
          };
        })
      };
    });
    expect(found.chips).toHaveLength(2);
    for (const chip of found.chips) {
      expect(chip.width).toBeGreaterThanOrEqual(44);
      expect(chip.height).toBeGreaterThanOrEqual(44);
      expect(chip.others).toBeGreaterThan(0);
      expect(chip.overlaps).toBe(0);
      expect(chip.inside).toBe(true);
    }
    expect(found.overflow).toBeLessThanOrEqual(0);
  });
}

test('tapping × asks first; keeping the lot changes nothing and leaves no tombstone', async ({ page }) => {
  await openBrowser(page);
  await expect(page.locator('.ib-hint')).toHaveText('Tap to add · Tap × to remove');
  const before = await snapshot(page);
  const name = await page.evaluate(() => AppState.pantry[0].name);

  await freshRemove(page).click();
  const dialog = page.locator('.confirm-dialog');
  await expect(dialog.locator('.confirm-title')).toHaveText(`Remove ${name}?`);
  await expect(dialog).toContainText('You have 2 lots');
  await expect(dialog).toContainText('Quantity: 500 g');
  await expect(dialog).toContainText('Stored: fridge');
  await expect(dialog).toContainText('Use by: 2099-01-02');
  expect(await snapshot(page)).toEqual(before);

  await dialog.getByRole('button', { name: 'Keep' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await snapshot(page)).toEqual(before);

  // Tapping outside the dialog is also a cancel.
  await freshRemove(page).click();
  await page.locator('.confirm-overlay').click({ position: { x: 5, y: 5 } });
  await expect(dialog).toHaveCount(0);
  expect(await snapshot(page)).toEqual(before);
});

test('with 200% text on a small phone the dialog scrolls to its buttons', async ({ page }) => {
  await openBrowser(page, { width: 320, height: 640 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await freshRemove(page).click();
  const box = await page.locator('.confirm-dialog').boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
  await page.locator('.confirm-ok-btn').scrollIntoViewIfNeeded();
  await expect(page.locator('.confirm-ok-btn')).toBeInViewport({ ratio: 1 });
});

test('confirming removes only the described lot and tombstones it', async ({ page }) => {
  await openBrowser(page);
  await freshRemove(page).click();
  await page.locator('.confirm-ok-btn').click();

  const after = await snapshot(page);
  expect(after.ids).toEqual(['lot_b', 'lot_s']);
  expect(after.tombstones).toEqual(['lot_a']);
  await expect(page.locator('#ib-content .ib-qty')).toHaveValue('250');

  await freshRemove(page).click();
  await expect(page.locator('.confirm-dialog')).toContainText('Quantity: 250 g');
  await expect(page.locator('.confirm-dialog')).not.toContainText('lots of');
});

test('a staple asks first and shows its stock level', async ({ page }) => {
  await openBrowser(page);
  await page.locator('#ib-content .ib-chip--active:has(.ib-level) .ib-remove').click();
  await expect(page.locator('.confirm-dialog')).toContainText('Stock level: ok');
  await page.locator('.confirm-ok-btn').click();

  const after = await snapshot(page);
  expect(after.ids).toEqual(['lot_a', 'lot_b']);
  expect(after.tombstones).toEqual(['lot_s']);
});
