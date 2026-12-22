// PERF-20261222-RENDER: Recipes and Kitchen keep unchanged list DOM and let off-screen rows
// skip layout. Every case compares what is shown with a forced full rebuild of the same state,
// so a reused list can never be stale, short, reordered or left half-edited.
const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

const TODAY = '2026-12-22';
test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Manila' });

test.beforeEach(async ({ page }) => {
  const { householdFixture } = await import('../tools/perf/household-fixture.mjs');
  await page.clock.setFixedTime(new Date(TODAY + 'T12:00:00+08:00'));
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.addInitScript(() => {
    for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(key, '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(household => {
    window.seedHousehold = next => {
      for (const key of ['pantry', 'groceryList', 'flavors', 'preparedFlavors', 'cookedMeals', 'plannedBatches', 'weeklyPlan']) {
        AppState[key] = structuredClone(next[key]);
      }
      AppState.recipes = normalizeRecipes(structuredClone(next.recipes));
      // One recipe without stored nutrition takes the uncached fallback path.
      delete AppState.recipes[5].nutritionPerServing;
    };
    window.household = household;
    seedHousehold(household);
    const lists = { recipes: ['recipes-grid', () => renderRecipes()], fridge: ['pantry-list', () => renderPantry()] };
    window.shown = tab => document.getElementById(lists[tab][0]).innerHTML;
    // Fresh recipe objects miss the template cache; the emptied list cannot be reused.
    window.rebuilt = tab => {
      AppState.recipes = AppState.recipes.map(recipe => ({ ...recipe }));
      document.getElementById(lists[tab][0]).replaceChildren();
      lists[tab][1]();
      return shown(tab);
    };
    showTab('dashboard');
  }, householdFixture(TODAY));
});

// Text and order as a person sees them, compared with a forced rebuild of the same state.
async function expectCurrent(page, tab) {
  const { now, fresh } = await page.evaluate(name => ({ now: shown(name), fresh: rebuilt(name) }), tab);
  expect(now.length).toBeGreaterThan(0);
  expect(now === fresh, tab + ' list equals a full rebuild').toBe(true);
}

for (const [tab, row, count] of [['recipes', '#recipes-grid > .recipe-card', 77], ['fridge', '#pantry-list .pi-item', 97]]) {
  test(`${tab}: re-entering an unchanged tab keeps every row and its DOM`, async ({ page }) => {
    const result = await page.evaluate(({ tab, row }) => {
      showTab(tab);
      const before = [...document.querySelectorAll(row)];
      showTab('dashboard');
      showTab(tab);
      const after = [...document.querySelectorAll(row)];
      return { count: after.length, same: after.every((node, i) => node === before[i]) };
    }, { tab, row });
    expect(result).toEqual({ count, same: true });
    await expectCurrent(page, tab);
  });

  test(`${tab}: off-screen rows skip layout yet stay reachable by scroll, text and keyboard`, async ({ page }) => {
    await page.evaluate(name => showTab(name), tab);
    const rows = page.locator(row);
    expect(await rows.last().evaluate(el => getComputedStyle(el).contentVisibility)).toBe('auto');
    await expect.poll(() => rows.last().evaluate(el => el.firstElementChild.checkVisibility({ contentVisibilityAuto: true }))).toBe(false);
    const name = tab === 'recipes' ? '.recipe-title' : '.pi-name';
    // Skipped rows remain in the accessibility tree, not just in the markup.
    const last = await rows.last().locator(name).textContent();
    await expect(page.locator(row).filter({ has: page.getByText(last, { exact: true }) }).last()).toMatchAriaSnapshot('- text: /./');
    await rows.last().scrollIntoViewIfNeeded();
    await expect(rows.last().locator(name)).toBeInViewport();

    // Tab from the last control of one off-screen card into the next one.
    if (tab === 'recipes') {
      await page.evaluate(() => window.scrollTo(0, 0));
      await rows.nth(30).getByRole('button', { name: 'Delete' }).focus();
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(selector => [...document.querySelectorAll(selector)]
        .indexOf(document.activeElement.closest('.recipe-card')), row);
      expect(focused).toBe(31);
    }
  });
}

test('recipes: edits, favourites, servings, deletes, filters and search always show current cards', async ({ page }) => {
  await page.evaluate(() => showTab('recipes'));
  const steps = {
    'rename in place': () => { AppState.recipes[3].name = 'Renamed in place'; renderRecipes(); },
    'favourite': () => toggleFavorite(AppState.recipes[4].id),
    'servings': () => updateServingSize(AppState.recipes[6].id, 8),
    'fallback nutrition recipe': () => { AppState.recipes[5].name = 'Fallback renamed'; renderRecipes(); },
    'reorder': () => { AppState.recipes.reverse(); renderRecipes(); },
    'delete while away': () => { showTab('dashboard'); AppState.recipes.splice(10, 1); showTab('recipes'); },
    'add while away': () => { showTab('fridge'); AppState.recipes.push({ ...AppState.recipes[0], id: 'new-id', name: 'Added away' }); showTab('recipes'); },
    'search': () => { document.getElementById('recipe-search').value = 'stew'; filterRecipes(); },
    'no match': () => { document.getElementById('recipe-search').value = 'zzz'; filterRecipes(); },
    'search cleared': () => { document.getElementById('recipe-search').value = ''; filterRecipes(); },
    'quick filter': () => setRecipeQuickFilter('pan'),
    'quick filter cleared': () => setRecipeQuickFilter('')
  };
  for (const [name, step] of Object.entries(steps)) {
    await test.step(name, async () => {
      await page.evaluate(step);
      await expectCurrent(page, 'recipes');
    });
  }
  const grid = page.locator('#recipes-grid');
  await expect(grid.locator('.recipe-card')).toHaveCount(77);
  await expect(grid).toContainText('Renamed in place');
  await expect(grid).toContainText('Added away');
});

test('kitchen: stock, dates, storage, removal, search and a new day always show current rows', async ({ page }) => {
  await page.evaluate(() => showTab('fridge'));
  const steps = {
    'quantity': () => { AppState.pantry[0].quantity = 42; renderPantry(); },
    'staple level': () => document.querySelector('#pantry-list .pt-level').click(),
    'storage': () => setPantryStorage(AppState.pantry[1].id, 'freezer'),
    'add while away': () => { showTab('dashboard'); AppState.pantry.push({ ...AppState.pantry[1], id: 'new-lot', name: 'Added lot' }); showTab('fridge'); },
    'remove while away': () => { showTab('recipes'); AppState.pantry.splice(2, 1); showTab('fridge'); },
    'search': () => { document.getElementById('pantry-search').value = 'on'; renderPantry(); },
    'no match': () => { document.getElementById('pantry-search').value = 'zzz'; renderPantry(); },
    'search cleared': () => { document.getElementById('pantry-search').value = ''; renderPantry(); },
    'select mode': () => togglePantrySelectMode(),
    'select mode off': () => togglePantrySelectMode()
  };
  for (const [name, step] of Object.entries(steps)) {
    await test.step(name, async () => {
      await page.evaluate(step);
      await expectCurrent(page, 'fridge');
    });
  }
  await expect(page.locator('#pantry-list')).toContainText('Added lot');

  const badges = () => page.locator('#pantry-list .pantry-fresh-badge').allTextContents();
  const before = await badges();
  await page.evaluate(() => showTab('dashboard'));
  await page.clock.setFixedTime(new Date('2026-12-25T12:00:00+08:00'));
  await page.evaluate(() => showTab('fridge'));
  expect(await badges()).not.toEqual(before);
  await expectCurrent(page, 'fridge');
});

for (const tab of ['recipes', 'fridge']) {
  test(`${tab}: replacing the household from the cloud refreshes the open and the reopened tab`, async ({ page }) => {
    const apply = suffix => page.evaluate(({ suffix }) => {
      const next = structuredClone(household);
      next.recipes[0].name += suffix;
      next.pantry[0].name += suffix;
      next.recipes.pop();
      next.pantry.pop();
      seedHousehold(next);
      renderHouseholdViews(); // what the realtime listener calls once it has accepted a copy
    }, { suffix });
    const list = page.locator(tab === 'recipes' ? '#recipes-grid' : '#pantry-list');
    await page.evaluate(name => showTab(name), tab);
    await apply(' cloud one');
    await expect(list).toContainText('cloud one');
    await expectCurrent(page, tab);
    await page.evaluate(() => showTab('dashboard'));
    await apply(' cloud two');
    await page.evaluate(name => showTab(name), tab);
    await expect(list).toContainText('cloud two');
    await expect(list).not.toContainText('cloud one');
    await expectCurrent(page, tab);
  });
}

test('a render still resets opened panels, browse-only servings and uncommitted values', async ({ page }) => {
  await page.evaluate(() => showTab('recipes'));
  const card = page.locator('#recipes-grid > .recipe-card').first();
  await card.locator('.recipe-details-toggle').click();
  await card.locator('.detail-scaler-btn').last().click();
  await expect(card.locator('.recipe-instructions')).toBeVisible();
  await expect(card.locator('.detail-serving-count')).toHaveText('5');
  await page.evaluate(() => { showTab('dashboard'); showTab('recipes'); });
  await expect(card.locator('.recipe-instructions')).toBeHidden();
  await expect(card.locator('.detail-serving-count')).toHaveText('4');
  // The same edit and render inside one task, before any observer callback can run.
  expect(await page.evaluate(() => {
    document.querySelector('#recipes-grid .recipe-details-toggle').click();
    renderRecipes();
    return document.querySelector('#recipes-grid .recipe-instructions').classList.contains('hidden');
  })).toBe(true);

  await page.evaluate(() => showTab('fridge'));
  const item = page.locator('#pantry-list .pi-item').filter({ has: page.locator('.pt-stock') }).first();
  await item.locator('.pi-row').click();
  const quantity = item.locator('.pt-stock');
  const saved = await quantity.inputValue();
  // Typed but not committed: 'input' without the 'change' that would save it.
  await quantity.evaluate(el => { el.value = '77'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.evaluate(() => { document.querySelectorAll('.pi-expand').forEach(el => el.classList.add('hidden')); });
  await page.evaluate(() => renderPantry());
  expect(await quantity.inputValue()).toBe(saved);
  await expect(item.locator('.pi-expand')).toBeHidden();
});

test('opening a recipe from Home centres its card although the cards above were never laid out', async ({ page }) => {
  for (const index of [76, 40]) {
    const id = await page.evaluate(i => { showTab('dashboard'); const id = AppState.recipes[i].id; openRecipeFromHome(id); return id; }, index);
    const card = page.locator(`#recipes-grid > [data-recipe-id="${id}"]`);
    await expect.poll(async () => {
      const box = await card.boundingBox();
      return Math.abs(box.y + box.height / 2 - 844 / 2);
    }, { message: 'distance between card centre and screen centre' }).toBeLessThanOrEqual(2);
  }
});

for (const [tab, row, act] of [
  ['recipes', '#recipes-grid > .recipe-card', el => el.querySelector('.recipe-fav-btn').click()],
  ['fridge', '#pantry-list .pi-item', () => { AppState.pantry[0].quantity = 42; renderPantryKeepOpen(); }]
]) {
  for (const how of ['scrolling down', 'jumping']) {
    test(`${tab}: a refresh after ${how} deep into the list does not move the page`, async ({ page }) => {
      await page.evaluate(name => showTab(name), tab);
      const target = await page.evaluate(how => {
        const end = document.documentElement.scrollHeight * 0.6;
        return new Promise(resolve => {
          let y = how === 'jumping' ? end : 0;
          const step = () => { window.scrollTo(0, y); if (y >= end) return setTimeout(resolve, 100); y += 500; requestAnimationFrame(step); };
          step();
        });
      }, how).then(() => page.locator(row).evaluateAll(els => els.findIndex(el => el.getBoundingClientRect().top > 50)));
      const at = () => page.locator(row).nth(target).evaluate(el => el.getBoundingClientRect().top);
      const before = await at();
      await page.locator(row).nth(target).evaluate(act);
      await page.waitForTimeout(100);
      expect(Math.abs(await at() - before)).toBeLessThanOrEqual(1);
      await expectCurrent(page, tab);
    });
  }
}

for (const scale of [1, 2]) {
  test(`360px at ${scale * 100}% text: no horizontal overflow in Recipes or Kitchen`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const tab of ['recipes', 'fridge']) {
      await page.evaluate(({ tab, scale }) => {
        document.documentElement.style.fontSize = 16 * scale + 'px';
        showTab(tab);
      }, { tab, scale });
      await page.locator(tab === 'recipes' ? '.recipe-card' : '.pi-item').last().scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });
}
