const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261224-092: at 200% text the quantity and freshness badge took the whole
// Kitchen row and the ingredient name collapsed to zero width.

async function loadKitchen(page, { textSize, select = false }) {
  await page.route('**/firebasejs/**', (r) => r.abort());
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.evaluate(([size, selectMode]) => {
    const day = (n) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    };
    const item = (id, name, extra) => Object.assign({ id, name, quantity: 2, unit: 'pcs', storage: 'fridge', purchaseDate: day(0) }, extra);
    AppState.pantry = [
      item('t1', 'Eggs', { quantity: 12, expiryDate: day(20), dateMode: 'expiry' }),
      item('t2', 'Champignoncremesuppe mit Pilzen und Kräutern', { quantity: 1.5, unit: 'containers', expiryDate: day(3), dateMode: 'expiry' }),
      item('t3', 'Ground beef', { quantity: 500, unit: 'g', purchaseDate: day(-10) }),
      item('t4', 'Spinach', { purchaseDate: day(-30) }),
      item('t5', 'Rice', { storage: 'counter', isStaple: true, stockLevel: 'low', quantity: null, unit: '' })
    ];
    document.documentElement.style.fontSize = size;
    showTab('fridge');
    if (selectMode) { pantrySelectMode = true; renderPantry(); }
  }, [textSize, select]);
  await expect(page.locator('#pantry-list .pi-row')).toHaveCount(5);
}

function measure(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('#pantry-list .pi-row')].map((row) => {
      row.scrollIntoView();
      const r = row.getBoundingClientRect();
      const name = row.querySelector('.pi-name');
      const n = name.getBoundingClientRect();
      const inside = (el) => {
        const b = el.getBoundingClientRect();
        return b.width > 0 && b.left >= r.left - 0.5 && b.right <= r.right + 0.5;
      };
      const texts = [...row.querySelectorAll('.pi-name, .pi-date, .pi-qty, .pt-level, .pantry-fresh-badge')];
      const badges = row.querySelector('.pi-badges').getBoundingClientRect();
      return {
        name: name.textContent,
        nameWidth: n.width,
        clipped: texts.filter((el) => !inside(el) || el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map((el) => el.className),
        hasQty: !!row.querySelector('.pi-qty, .pt-level'),
        height: r.height,
        badgesBesideName: badges.top < n.bottom && badges.bottom > n.top && badges.left >= n.right - 0.5,
        nameSingleLine: getComputedStyle(name).whiteSpace
      };
    });
    return { rows, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
}

for (const width of [360, 390]) {
  for (const select of [false, true]) {
    test(`${width}px at 200% text keeps every name, quantity and badge readable${select ? ' while selecting' : ''}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await loadKitchen(page, { textSize: '200%', select });
      const { rows, overflow } = await measure(page);
      expect(overflow).toBeLessThanOrEqual(0);
      for (const row of rows) {
        expect(row.nameWidth, row.name).toBeGreaterThan(100);
        expect(row.clipped, row.name).toEqual([]);
        expect(row.hasQty, row.name).toBe(true);
        expect(row.height, row.name).toBeGreaterThanOrEqual(44);
      }
      await expect(page.locator('#pantry-list .pantry-fresh-badge').first()).toBeVisible();
    });
  }
}

for (const width of [360, 390, 1280]) {
  test(`${width}px at 100% text keeps the single-line row`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await loadKitchen(page, { textSize: '' });
    const { rows, overflow } = await measure(page);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const row of rows) {
      expect(row.badgesBesideName, row.name).toBe(true);
      expect(row.height, row.name).toBeGreaterThanOrEqual(44);
    }
  });
}
