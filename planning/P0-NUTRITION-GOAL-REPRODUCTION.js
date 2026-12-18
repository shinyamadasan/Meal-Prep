// Evidence only: unchanged failing candidate/production reproduction; owner-deferred2026-12-18.
// Original harness helpers reside in tests/pantry-sync-recheck5-20261216.spec.js.
test('Option A shared round 19 #5: reconnect preserves the newer nutrition goal', async ({ context }) => {
  const a = await openLocal(context, sinCloud(), true);
  await signIn(a);
  await a.evaluate(r => { window.syncOffline = true; AppState.recipes.push(r); return saveData(); }, recipe('r-offline', 'Offline soup'));
  await cloudRenames(a, 'Garlic rice', 2101);
  await a.evaluate(() => { window.syncOffline = false; window.dispatchEvent(new Event('online')); });
  await settle(a);
  expect(await a.evaluate(() => window.syncCloud.nutritionGoals.calories)).toBe(2101);
});
