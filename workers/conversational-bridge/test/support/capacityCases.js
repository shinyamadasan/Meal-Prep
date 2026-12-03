// Deterministic synthetic cases. Oracle digests were produced from accepted 895022f,
// not regenerated from the implementation under test; no Git history needed in CI.
export const capacityDays = ['2026-11-27', '2026-12-31', '2028-02-29', '2026-02-30'];

export function capacityCases() {
  const names = ['Chicken Breast', 'Pork mince', 'Ground liver', 'Cooked minced liver', 'Minced garlic',
    'Leftover salmon sashimi', 'Canned chicken', 'Raw chicken (jarred sauce)', 'Chickeń thighs',
    'vegan ground beef', 'Coconut meat', 'Salt', 'Tuna flakes', 'Fresh basil', 'Tocino', 'Unknown mix'];
  const dates = ['2026-11-27', '2026-11-25', '2026-11-23', '2026-12-31', '2028-02-29', '2026-02-30', '', null];
  const storages = ['fridge', 'freezer', 'counter', ' Fridge ', null];
  const records = [null, [], 4, 'not a record', {}, { id: 'bad', name: {} }, { id: 'bad', category: 3 }];
  let state = 111;
  const next = n => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor(state / 0x100000000 * n); };
  for (let i = 0; i < 2048; i++) {
    const p = { id: 'synthetic-' + i, name: names[next(names.length)], category: ['Protein', 'Pantry', 'Vegetable', '', null][next(5)],
      storage: storages[next(storages.length)], quantity: [1, 0, -1, null, '1'][next(5)], unit: 'kg', purchaseDate: dates[next(dates.length)] };
    if (next(3) === 0) { p.dateMode = 'expiry'; p.expiryDate = dates[next(dates.length)]; p.printedDateKind = ['use-by', 'best-before', null][next(3)]; }
    if (next(2) === 0) p.foodType = ['raw-meat', 'raw-poultry', 'raw-seafood', 'cured-meat', 'cooked',
      'produce', 'dairy', 'eggs', 'bread-grain', 'pantry', 'condiment', null][next(12)];
    if (next(2) === 0) p.fridgeDaysUsed = [0, 1, 2, 4, -1, '2', null][next(7)];
    if (next(2) === 0) p.fridgeSince = dates[next(dates.length)];
    if (next(2) === 0) p.frozenOn = dates[next(dates.length)];
    if (next(2) === 0) p.historyPurchaseDate = dates[next(dates.length)];
    if (next(2) === 0) p.thawMethod = ['fridge', 'cold-water', 'microwave', 'unknown', null][next(5)];
    if (next(3) === 0) p.stockLevel = ['empty', 'full', 'low', null][next(4)];
    if (next(3) === 0) p.shelfLifeDays = [0, 2, 7, '3', null, 1e20][next(6)];
    if (next(3) === 0) p.staple = next(2) === 0;
    records.push(p);
  }
  return records;
}

export function capacityResult(foodSafety, inventory, record, today) {
  const capture = fn => { try { return { value: fn() }; } catch (error) { return { error: error.name, message: error.message }; } };
  return {
    signal: capture(() => foodSafety.pantryDateSignal(record, today)),
    available: capture(() => foodSafety.pantryLotAvailable(record, today)),
    fridge: capture(() => foodSafety.pantryFridgeSafety(record, today)),
    registration: capture(() => foodSafety.pantryRegistrationGuardAvailable(record, today)),
    registrationFridge: capture(() => foodSafety.pantryRegistrationFridgeSafety(record, today)),
    safety: capture(() => inventory.pantrySafety(record, today)),
    items: capture(() => inventory.listInventoryWithSafety([record], today))
  };
}
