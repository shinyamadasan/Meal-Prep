// AP-MP-20261224-081: the cooked-meal Fridge/Freezer segments were 22px high and
// save on a single tap, so a mis-tap could turn "2d left" into "89d left".
const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

async function load(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(() => {
    const meal = (id, name, storage, extra) => ({
      id, name, storage, cookedDate: todayISO(), fridgeLife: 4, freezerLife: 90, ...extra
    });
    AppState.cookedMeals = [
      meal('m1', 'Chicken Adobo', 'fridge', { portionsRemaining: 3, source: 'leftovers' }),
      meal('m2', 'Extra long takeout pancit canton with vegetables', 'fridge', { source: 'takeout' }),
      meal('m3', 'Pork Sinigang', 'freezer', { portionsRemaining: 2 })
    ];
    showTab('fridge');
    openKitchenSection('ready');
  });
  await expect(page.locator('#cooked-meals-list .cooked-card')).toHaveCount(3);
}

// Per card: toggle button sizes, anything that intersects the toggle, and whether
// each button is what a finger lands on at its top, centre and bottom.
function measure(page) {
  return page.locator('#cooked-meals-list .cooked-card').evaluateAll(cards => cards.map(card => {
    const box = el => el.getBoundingClientRect();
    const toggle = card.querySelector('.cooked-storage-toggle');
    const t = box(toggle);
    const overlaps = [...card.querySelectorAll('input[type="date"], select, .cooked-use-one, .cooked-remove')]
      .filter(el => {
        const b = box(el);
        return b.left < t.right - 0.5 && b.right > t.left + 0.5 && b.top < t.bottom - 0.5 && b.bottom > t.top + 0.5;
      })
      .map(el => el.className || el.tagName);
    toggle.scrollIntoView({ block: 'center' });
    const c = box(card);
    const buttons = [...toggle.querySelectorAll('button')].map(el => {
      const b = box(el);
      const x = b.left + b.width / 2;
      return {
        height: b.height,
        inside: b.left >= c.left - 0.5 && b.right <= c.right + 0.5,
        clipped: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
        hit: [b.top + 2, b.top + b.height / 2, b.bottom - 2].every(y => el.contains(document.elementFromPoint(x, y)))
      };
    });
    return { overlaps, buttons };
  }));
}

const pageOverflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const textSize of ['100%', '200%']) {
  test(`cooked storage toggle is 44px high and clear of its neighbours at 390px, ${textSize} text`, async ({ page }) => {
    await load(page, 390, 844);
    await page.evaluate(size => { document.documentElement.style.fontSize = size; }, textSize);
    for (const [i, card] of (await measure(page)).entries()) {
      expect(card.overlaps, `card ${i}`).toEqual([]);
      expect(card.buttons).toHaveLength(2);
      for (const b of card.buttons) {
        expect(b.height, `card ${i}`).toBeGreaterThanOrEqual(44);
        expect(b, `card ${i}`).toMatchObject({ inside: true, clipped: false, hit: true });
      }
    }
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
  });
}

test('tapping a segment still saves that storage and moves the active state', async ({ page }) => {
  await load(page, 390, 844);
  const card = page.locator('#cooked-meals-list .cooked-card', { hasText: 'Chicken Adobo' });
  const saved = () => page.evaluate(() => AppState.cookedMeals.find(m => m.id === 'm1').storage);
  for (const [label, storage] of [['Freezer', 'freezer'], ['Fridge', 'fridge']]) {
    await card.locator('.cooked-storage-toggle button', { hasText: label }).click();
    expect(await saved()).toBe(storage);
    await expect(card.locator('.cooked-storage-toggle button.active')).toHaveText(new RegExp(label));
  }
});

test('desktop toggle keeps its compact size', async ({ page }) => {
  await load(page, 1280, 800);
  for (const card of await measure(page)) {
    for (const b of card.buttons) expect(b.height).toBeLessThan(30);
  }
});
