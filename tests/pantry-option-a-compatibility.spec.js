const { test, expect } = require('@playwright/test');

test('Option A: recipe editor persistence retains production timestamps and separate photo payload', async ({ page }) => {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof persistRecipe === 'function');
  await page.setViewportSize({ width: 390, height: 844 });
  const result = await page.evaluate(async () => {
    AppState.currentUser = null;
    const row = { id: 'option-a-recipe', name: 'Soup', baseIngredients: [], baseServings: 1,
      currentServings: 1, updatedAt: '2026-12-01T00:00:00.000Z', photo: 'data:image/png;base64,AA==' };
    persistRecipe(row);
    row.name = 'Renamed soup';
    persistRecipe(row);
    toggleFavorite(row.id);
    return { stamp: row.updatedAt, cloudPhoto: buildFirestorePayload().recipes.find(r => r.id === row.id).photo,
      cached: JSON.parse(localStorage.getItem('mealPrepAppData')).recipes.find(r => r.id === row.id) };
  });
  expect(result.stamp).toBe('2026-12-01T00:00:00.000Z');
  expect(result.cloudPhoto).toBeUndefined();
  expect(result.cached.name).toBe('Renamed soup');
  expect(result.cached.favorite).toBe(true);
  await page.reload();
  await page.waitForFunction(() => typeof AppState !== 'undefined' && AppState.recipes.some(r => r.id === 'option-a-recipe'));
  expect(await page.evaluate(() => AppState.recipes.find(r => r.id === 'option-a-recipe').name)).toBe('Renamed soup');
});
