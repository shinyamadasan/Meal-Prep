const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// AP-MP-20261224-082: phone-sized controls in the Price Book. All data is synthetic.

const STORES = ['Market', 'SM', 'Puregold', 'Neighbourhood sari-sari store', 'S&R'];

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

async function openPriceBook(page) {
  await page.evaluate(stores => {
    AppState.myStores = stores;
    AppState.userIngredients = [{ id: 'ui_test', name: 'Test ube', unit: 'kg', category: 'Vegetable' }];
    showTab('ingredients');
  }, STORES);
  await expect(page.locator('.ingcat-store-remove')).toHaveCount(STORES.length);
}

const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const width of [360, 390]) {
  test(`store remove buttons have separate 44px hit areas (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page);
    await openPriceBook(page);
    const result = await page.evaluate(() => {
      document.querySelector('.ingcat-stores-bar').scrollIntoView({ block: 'center' });
      const removes = [...document.querySelectorAll('.ingcat-store-remove')];
      const add = document.querySelector('.ingcat-stores-bar > button');
      const boxes = removes.map(el => el.getBoundingClientRect());
      const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return {
        sizes: boxes.map(b => [b.width, b.height]),
        // Every corner and the centre must land on the button itself.
        hits: removes.map((el, i) => {
          const b = boxes[i];
          return [[b.left + 2, b.top + 2], [b.right - 2, b.top + 2], [b.left + 2, b.bottom - 2],
            [b.right - 2, b.bottom - 2], [b.left + b.width / 2, b.top + b.height / 2]]
            .every(([x, y]) => document.elementFromPoint(x, y) === el);
        }),
        overlapping: boxes.some((a, i) => overlaps(a, add.getBoundingClientRect()) ||
          boxes.some((b, j) => i !== j && overlaps(a, b)))
      };
    });
    for (const [w, h] of result.sizes) {
      expect(w).toBeGreaterThanOrEqual(43.5);
      expect(h).toBeGreaterThanOrEqual(43.5);
    }
    expect(result.hits).toEqual(STORES.map(() => true));
    expect(result.overlapping).toBe(false);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test(`price and unit fields are 44px high with 16px text (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await load(page);
    await openPriceBook(page);
    const fields = await page.locator('.ingcat-price-input, .ingcat-unit-select').evaluateAll(els => els.map(el => ({
      height: el.getBoundingClientRect().height,
      font: parseFloat(getComputedStyle(el).fontSize)
    })));
    expect(fields.length).toBeGreaterThan(STORES.length);
    expect(Math.min(...fields.map(f => f.height))).toBeGreaterThanOrEqual(43.5);
    expect(Math.min(...fields.map(f => f.font))).toBeGreaterThanOrEqual(16);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test('desktop keeps the compact table controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await load(page);
  await openPriceBook(page);
  await expect(page.locator('.ingcat-header-row').first()).toBeVisible();
  const input = await page.locator('.ingcat-price-input').first().boundingBox();
  const remove = await page.locator('.ingcat-store-remove').first().boundingBox();
  expect(input.height).toBeLessThan(30);
  expect(remove.width).toBeLessThan(20);
});

test('saving a price and removing a store persist after reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  await openPriceBook(page);

  const input = page.locator('.ingcat-row[data-name="Test ube"] .ingcat-col-store[data-store="SM"] input');
  await input.fill('₱150');
  await input.blur();
  await page.getByRole('button', { name: '×' }).first().click({ position: { x: 3, y: 3 } });
  await expect(page.locator('.ingcat-store-remove')).toHaveCount(STORES.length - 1);

  await page.reload();
  await waitForRestored(page, n => AppState.myStores.length === n, STORES.length - 1);
  const saved = await page.evaluate(() => ({ stores: AppState.myStores, price: AppState.ingredientPrices['Test ube'] }));
  expect(saved.stores).toEqual(STORES.slice(1));
  expect(saved.price.prices.SM).toBe('₱150');
});
