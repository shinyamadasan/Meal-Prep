const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

test.describe('Kitchen staple level pills (AP-MP-20261224-064)', () => {
  // Synthetic staples at every stock level, one with a long name and one with a date line.
  async function load(page) {
    await page.route('**/firebasejs/**', r => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem('mealPrepHelpSeen', '1');
      localStorage.setItem('pantryOnboardingDone', '1');
      localStorage.setItem('mealPrepStartDone', '1');
    });
    await page.goto('/index.html');
    await waitForAppReady(page);
    await page.evaluate(() => {
      const row = (id, name, stockLevel, extra) => ({ id, name, category: 'Condiment', stockLevel, staple: true, ...extra });
      AppState.pantry = [
        row('s1', 'Salt', 'empty'),
        row('s2', 'Soy Sauce', 'low'),
        row('s3', 'Vinegar', 'ok'),
        row('s4', 'Cooking Oil', 'full'),
        row('s5', 'Extra long native cane vinegar with garlic and chili', 'ok'),
        row('s6', 'Fish Sauce', 'low', { dateMode: 'expiry', expiryDate: '2099-01-01' })
      ];
      showTab('fridge');
    });
    await expect(page.locator('#pantry-list button.pt-level')).toHaveCount(6);
  }

  test('staple level pills have a 44x44 tap area at 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await load(page);
    const pills = page.locator('#pantry-list button.pt-level');
    for (let i = 0; i < await pills.count(); i++) {
      const r = await pills.nth(i).evaluate(el => {
        el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect();
        const x = b.left + b.width / 2;
        const y = b.top + b.height / 2;
        // Corners of a 44x44 square around the pill must all land on the pill.
        const misses = [[-21.5, -21.5], [21.5, -21.5], [-21.5, 21.5], [21.5, 21.5], [0, 0]]
          .filter(([dx, dy]) => document.elementFromPoint(x + dx, y + dy) !== el);
        return { misses: misses.length, visibleHeight: b.height };
      });
      expect(r.misses, `pill ${i}`).toBe(0);
      expect(r.visibleHeight, `pill ${i} look`).toBeLessThan(30);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test('a tap just above the pill cycles the level without expanding the row', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await load(page);
    const pill = page.locator('#pantry-list button.pt-level').first();
    await pill.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const b = await pill.boundingBox();
    const before = await pill.textContent();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2 - 20);
    await expect(pill).not.toHaveText(before);
    await expect(page.locator('#pantry-list .pi-expand:not(.hidden)')).toHaveCount(0);
  });

  test('desktop pill sizing has no enlarged tap area', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await load(page);
    const r = await page.locator('#pantry-list button.pt-level').first().evaluate(el => ({
      after: getComputedStyle(el, '::after').content,
      height: el.getBoundingClientRect().height
    }));
    expect(r.after).toBe('none');
    expect(r.height).toBeLessThan(30);
  });
});

test.describe('Home "Cook this" rows (AP-MP-20261224-065)', () => {
  // AP-MP-20261224-065: the Home "Cook this" recipe rows were 14px high on phones.

  async function boot(page, width, height) {
    await page.setViewportSize({ width, height });
    await page.route('**/firebasejs/**', r => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem('mealPrepHelpSeen', '1');
      localStorage.setItem('mealPrepStartDone', '1');
      localStorage.setItem('pantryOnboardingDone', '1');
    });
    await page.goto('/index.html');
    await waitForAppReady(page);
    await page.evaluate(() => {
      AppState.pantry = ['Rice', 'Eggs', 'Onion'].map((name, i) => (
        { id: 'p' + i, name, quantity: 5, unit: 'pcs', storage: 'pantry' }));
      const recipe = (id, name, ingredients) => (
        { id, name, baseIngredients: ingredients.map(n => ({ name: n, amount: 1, unit: 'pcs' })), servings: 2, category: 'Dinner' });
      AppState.recipes = [
        recipe('r1', 'Egg Rice', ['Rice', 'Eggs']),
        recipe('r2', 'Onion Omelette', ['Eggs', 'Onion']),
        recipe('r3', 'Tofu Rice', ['Rice', 'Tofu']),
        recipe('r4', 'Kimchi Fried Rice', ['Rice', 'Eggs', 'Kimchi']),
        recipe('r5', 'Salmon Bowl', ['Rice', 'Salmon', 'Avocado'])
      ];
      renderDashboard();
    });
    await expect(page.locator('.dash-cook-item').first()).toBeVisible();
  }

  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  test('Cook this rows are 44px tap targets at 390px and Buy links stay separate', async ({ page }) => {
    await boot(page, 390, 844);
    const items = page.locator('.dash-cook-item');
    expect(await items.count()).toBeGreaterThanOrEqual(4);
    for (const item of await items.all()) {
      const box = await item.boundingBox();
      expect(box.height, await item.textContent()).toBeGreaterThanOrEqual(44);
    }
    // Row padding is absorbed by the button, not added on top of it.
    const row = await page.locator('.dash-cook-tier--ready .dash-cook-row').last().boundingBox();
    expect(row.height).toBeLessThanOrEqual(46);

    const buys = page.locator('.dash-buy-it-btn');
    expect(await buys.count()).toBeGreaterThan(0);
    for (const buy of await buys.all()) {
      await buy.scrollIntoViewIfNeeded();
      const item = await buy.locator('..').locator('.dash-cook-item').boundingBox();
      const box = await buy.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y).toBeGreaterThanOrEqual(item.y + item.height - 0.5);
      // Each control is the topmost element at its own near edge.
      const hits = await buy.evaluate(el => {
        const b = el.getBoundingClientRect();
        const i = el.parentElement.querySelector('.dash-cook-item').getBoundingClientRect();
        const at = (x, y) => document.elementFromPoint(x, y)?.closest('button')?.className;
        return [at(b.left + 5, b.top + 2), at(i.left + 5, i.bottom - 2)];
      });
      expect(hits[0]).toContain('dash-buy-it-btn');
      expect(hits[1]).toContain('dash-cook-item');
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('Tapping near the edge of a Cook this row opens the recipe', async ({ page }) => {
    await boot(page, 390, 844);
    await page.evaluate(() => { window.openedRecipe = null; window.openRecipeFromHome = id => { window.openedRecipe = id; }; });
    const item = page.locator('.dash-cook-item').first();
    await item.click({ position: { x: 20, y: 40 } });
    expect(await page.evaluate(() => window.openedRecipe)).toBeTruthy();
  });

  test('Desktop Cook this sizing is unchanged', async ({ page }) => {
    await boot(page, 1280, 800);
    const styles = await page.locator('.dash-cook-item').first().evaluate(el => ({
      min: getComputedStyle(el).minHeight,
      height: el.getBoundingClientRect().height,
      rowPadding: getComputedStyle(el.parentElement).paddingTop
    }));
    expect(styles.height).toBeLessThan(30);
    expect(styles.min).not.toBe('44px');
    expect(styles.rowPadding).toBe('5.6px');
  });
});

test.describe('Recipe card quick-serving pills (AP-MP-20261224-066)', () => {
  // Synthetic recipes only. The second is scaled, so its card also shows the Reset button.
  async function load(page) {
    await page.route('**/firebasejs/**', r => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem('mealPrepHelpSeen', '1');
      localStorage.setItem('pantryOnboardingDone', '1');
      localStorage.setItem('mealPrepStartDone', '1');
    });
    await page.goto('/index.html');
    await waitForAppReady(page);
    await page.evaluate(() => {
      const recipe = (id, name, currentServings) => ({
        id, name, category: 'Dinner', baseServings: 4, currentServings, prepTime: 10, cookTime: 20,
        ingredients: [{ name: 'Onion', quantity: 1, unit: 'pcs' }], instructions: 'Cook.'
      });
      AppState.recipes = [recipe('synthetic-a', 'Test stew', 4), recipe('synthetic-b', 'Extra long native sweet potato leaves soup', 6)];
      patchMissingNutrition(AppState.recipes);
      showTab('recipes');
      renderRecipes();
    });
    await expect(page.locator('#recipes-grid .quick-serving-btn')).toHaveCount(10);
  }

  const measure = page => page.locator('#recipes-grid .recipe-card').evaluateAll(cards => cards.map(card => {
    card.scrollIntoView({ block: 'start' });
    const row = card.querySelector('.quick-servings');
    row.scrollIntoView({ block: 'center' });
    const c = card.getBoundingClientRect();
    return {
      gap: getComputedStyle(row).columnGap,
      pills: Array.from(row.querySelectorAll('.quick-serving-btn'), el => {
        const b = el.getBoundingClientRect();
        const points = [[b.left + 3, b.top + 3], [b.right - 3, b.bottom - 3], [b.left + b.width / 2, b.top + b.height / 2]];
        return {
          width: b.width, height: b.height, top: b.top, left: b.left, right: b.right,
          insideCard: b.left >= c.left && b.right <= c.right,
          hits: points.every(([x, y]) => document.elementFromPoint(x, y) === el)
        };
      })
    };
  }));

  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  for (const width of [360, 390]) {
    test(`Recipe card quick-serving pills are 44px targets on one row (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await load(page);
      for (const { gap, pills } of await measure(page)) {
        expect(gap).toBe('8px');
        expect(pills).toHaveLength(5);
        for (const p of pills) {
          expect(p.width).toBeGreaterThanOrEqual(43.5);
          expect(p.height).toBeGreaterThanOrEqual(43.5);
          expect(Math.abs(p.top - pills[0].top)).toBeLessThan(0.5);
          expect(p.insideCard).toBe(true);
          expect(p.hits).toBe(true);
        }
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test('tapping the corner of a pill sets that serving size without opening the editor', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await load(page);
    const card = page.locator('.recipe-card[data-recipe-id="synthetic-a"]');
    await card.locator('.quick-serving-btn', { hasText: '8' }).click({ position: { x: 3, y: 3 } });
    await expect(card.locator('.current-servings')).toHaveText('8 servings');
    await expect(page.locator('#recipe-modal')).toBeHidden();
  });

  test('desktop keeps the compact pills (1280px)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await load(page);
    for (const { gap, pills } of await measure(page)) {
      expect(gap).toBe('4px');
      for (const p of pills) {
        expect(p.width).toBeLessThan(32);
        expect(p.height).toBeLessThan(24);
      }
    }
  });
});

test.describe('Plan "By day" Cooked button (AP-MP-20261224-103)', () => {
  // Synthetic recipe in two adjacent slots of every day.
  async function load(page) {
    await page.route('**/firebasejs/**', r => r.abort());
    await page.addInitScript(() => {
      localStorage.setItem('mealPrepHelpSeen', '1');
      localStorage.setItem('pantryOnboardingDone', '1');
      localStorage.setItem('mealPrepStartDone', '1');
    });
    await page.goto('/index.html');
    await waitForAppReady(page);
    await page.evaluate(() => {
      AppState.recipes = [{
        id: 'synthetic-a', name: 'Extra long native sweet potato leaves soup', category: 'Dinner',
        baseServings: 4, currentServings: 4, prepTime: 10, cookTime: 20,
        ingredients: [{ name: 'Onion', quantity: 1, unit: 'pcs' }], instructions: 'Cook.'
      }];
      patchMissingNutrition(AppState.recipes);
      const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
      AppState.weeklyPlan = Object.fromEntries(days.map(d => [d, { breakfast: null, lunch: 'synthetic-a', dinner: 'synthetic-a', snacks: [] }]));
      showTab('planner');
      document.querySelector('.plan-by-day-title').closest('details').open = true;
      renderWeeklyPlanner();
    });
    await expect(page.locator('.slot-cooked-btn')).toHaveCount(14);
  }

  test('every Cooked button is a 44px target clear of the remove button and next slot (390px)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await load(page);
    const results = await page.locator('.slot-cooked-btn').evaluateAll(buttons => buttons.map(el => {
      el.scrollIntoView({ block: 'center' });
      const slot = el.closest('.meal-slot');
      const remove = slot.querySelector('.remove-recipe');
      // The remove button is hover-only; show it so its box can be measured.
      remove.style.display = 'flex';
      const b = el.getBoundingClientRect();
      const r = remove.getBoundingClientRect();
      const s = slot.getBoundingClientRect();
      const next = slot.nextElementSibling?.getBoundingClientRect();
      const hits = [[b.left + 6, b.top + 2], [b.right - 6, b.top + 2], [b.left + 6, b.bottom - 2],
        [b.right - 6, b.bottom - 2], [b.left + b.width / 2, b.top + b.height / 2]]
        .every(([x, y]) => document.elementFromPoint(x, y) === el);
      remove.style.display = '';
      return {
        width: b.width, height: b.height, hits,
        clearOfRemove: r.bottom <= b.top || r.top >= b.bottom || r.right <= b.left || r.left >= b.right,
        insideSlot: b.top >= s.top && b.bottom <= s.bottom,
        clearOfNext: !next || b.bottom <= next.top
      };
    }));
    for (const r of results) {
      expect(r.height).toBeGreaterThanOrEqual(43.5);
      expect(r.width).toBeGreaterThanOrEqual(43.5);
      expect(r).toMatchObject({ hits: true, clearOfRemove: true, insideSlot: true, clearOfNext: true });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  for (const hold of [0, 150, 250, 400]) {
    test(`a ${hold}ms press near any edge opens the portions dialog, not the recipe picker`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await load(page);
      const button = page.locator('.slot-cooked-btn').first();
      for (const edge of ['top', 'bottom']) {
        await button.evaluate(el => el.scrollIntoView({ block: 'center' }));
        const box = await button.boundingBox();
        await button.click({ position: { x: 8, y: edge === 'top' ? 4 : box.height - 4 }, delay: hold });
        await expect(page.locator('.confirm-overlay')).toContainText('portions');
        await expect(page.locator('#recipe-selection-modal')).toBeHidden();
        await page.locator('.confirm-overlay').getByRole('button', { name: 'Cancel' }).click();
        await expect(page.locator('.confirm-overlay')).toHaveCount(0);
      }
    });
  }

  test('desktop keeps the compact button (1280px)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await load(page);
    const r = await page.locator('.slot-cooked-btn').first().evaluate(el => ({
      min: getComputedStyle(el).minHeight, height: el.getBoundingClientRect().height
    }));
    expect(r.min).not.toBe('44px');
    expect(r.height).toBeLessThan(30);
  });
});

test.describe('Ready Food card protein selector (AP-MP-20261225-133)', () => {
  // Synthetic batches: one with a pinned protein, one long quoted name with none.
  const longName = 'Extra long native "sweet potato leaves" soup with garlic & chili';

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
    await page.evaluate(name => {
      const meal = (id, n, extra) => ({ id, name: n, storage: 'fridge', cookedDate: todayISO(),
        initialPortions: 4, portionsRemaining: 4, ...extra });
      AppState.cookedMeals = [meal('m1', 'Test stew', { proteinType: 'chicken' }), meal('m2', name)];
      showTab('fridge');
      renderCookedMeals();
    }, longName);
    await expect(page.locator('.cooked-protein-field select')).toHaveCount(2);
  }

  for (const width of [320, 390]) {
    test(`is named and 44px high without overflow (${width}px)`, async ({ page }) => {
      await load(page, width, 844);
      for (const name of ['Test stew', longName]) {
        const select = page.getByRole('combobox', { name: `Protein for ${name}`, exact: true });
        await select.evaluate(el => el.scrollIntoView({ block: 'center' }));
        const r = await select.evaluate(el => {
          const b = el.getBoundingClientRect();
          const x = b.left + b.width / 2;
          return {
            height: b.height,
            hits: [b.top + 2, b.bottom - 2].every(y => document.elementFromPoint(x, y) === el),
            insideCard: b.right <= el.closest('.cooked-card').getBoundingClientRect().right
          };
        });
        expect(r.height).toBeGreaterThanOrEqual(43.5);
        expect(r).toMatchObject({ hits: true, insideCard: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test('choosing a protein still stores proteinType, and the blank option clears it', async ({ page }) => {
    await load(page, 390, 844);
    const select = page.getByRole('combobox', { name: 'Protein for Test stew', exact: true });
    const stored = () => page.evaluate(() => AppState.cookedMeals.find(m => m.id === 'm1').proteinType);
    await expect(select).toHaveValue('chicken');
    await select.selectOption('pork');
    expect(await stored()).toBe('pork');
    await select.selectOption('');
    expect(await stored()).toBeUndefined();
  });

  test('desktop keeps the compact selector (1280px)', async ({ page }) => {
    await load(page, 1280, 800);
    const box = await page.locator('.cooked-protein-field select').first().boundingBox();
    expect(box.height).toBeLessThan(32);
  });
});
