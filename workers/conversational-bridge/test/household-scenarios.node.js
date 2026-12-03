// TASK-104 / D-094: household stories through the real MCP router, synthetic Firestore only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { testEnv } from './support/fixtures.js';
import { createFakeFirestore } from './support/fakeFirestore.js';
import '../../../shared/foodSafety.js';

const Safety = globalThis.MealPrepFoodSafety;
const AUTH_NOW = 1_800_000_000;
const START = Date.parse('2026-11-27T03:04:05.678Z'); // 11:04 in the configured Manila household.
const DAY_MS = 86400000;
const day = (offset) => new Date(START + offset * DAY_MS).toISOString().slice(0, 10);
let sequence = 0;
const requestId = () => 'household-' + String(++sequence).padStart(6, '0');
const line = (ingredientId, quantity, expectedUnit) => ({ ingredientId, quantity, expectedUnit });
const op = (tool, args) => ({ tool, args });
const lot = (id, name, extra = {}) => ({ id, name, quantity: 1, unit: 'kg', staple: false,
  category: 'Protein', storage: 'fridge', purchaseDate: day(0), shelfLifeDays: 2, ...extra });

function ok(message) {
  assert.equal(message.result?.isError, undefined, message.result?.content?.[0]?.text);
  return message.result.structuredContent;
}

function household(t, pantry = []) {
  t.mock.timers.enable({ apis: ['Date'], now: START });
  const sentinels = { recipes: Array.from({ length: 77 }, (_, id) => ({ id: 'synthetic-recipe-' + id, name: 'Synthetic recipe' })), flavors: Array.from({ length: 12 }, (_, id) => ({ id: 'synthetic-flavor-' + id })), householdOther: { untouched: true } };
  const fake = createFakeFirestore({ fields: { ...sentinels, version: 5, pantry, cookedMeals: [], mealConsumptions: [],
    deletions: { pantry: {}, cookedMeals: {} } } });
  let offset = 0;
  let commits = 0;
  let draws = 0;
  let ledger = [];
  const deps = { nowSeconds: AUTH_NOW, now: () => START + offset * DAY_MS,
    random: () => (++draws / 101) % 1, cryptoImpl: globalThis.crypto,
    fetchImpl: (url, init) => {
      if (new URL(url).pathname.endsWith('/documents:commit')) commits++;
      return fake.fetch(url, init);
    } };
  const context = {
    auth: { token: 'synthetic-household-token', audience: MCP_RESOURCE, expiresAt: AUTH_NOW + 300,
      scope: [MCP_SCOPE, MCP_WRITE_SCOPE], userId: 'test-owner-subject', clientId: 'https://chatgpt.com/oauth/client.json' },
    props: { ownerSubject: 'test-owner-subject', issuer: MCP_ISSUER, resource: MCP_RESOURCE, notBefore: AUTH_NOW - 1 }
  };
  const raw = async (name, args, { method = 'tools/call', scope = [MCP_SCOPE, MCP_WRITE_SCOPE] } = {}) => {
    const response = await routeRequest(new Request('https://localhost/mcp', { method: 'POST',
      headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: method === 'tools/list' ? {} : { name, arguments: args } })
    }), testEnv(), deps, { ...context, auth: { ...context.auth, scope } });
    const body = await response.text();
    return JSON.parse(body.startsWith('event:') || body.startsWith('data:')
      ? body.split(/\r?\n/).find((s) => s.startsWith('data: ')).slice(6) : body);
  };
  const fields = () => fake.store.fields;
  const snapshot = () => JSON.stringify({ store: fake.store, requests: [...fake.requests] });

  // Independent app-side evaluation: no bridge safety/readback helper is used as an oracle.
  // Compare the complete decision (status, days left, usability); wording is presentation only.
  async function check() {
    for (const key of Object.keys(sentinels)) assert.deepEqual(fields()[key], sentinels[key]);
    const beforeRead = snapshot();
    const writesBeforeRead = commits;
    const inventory = ok(await raw('get_inventory', {}));
    const ready = ok(await raw('get_ready_food', {}));
    assert.equal(snapshot(), beforeRead, 'both safety reads preserve the document and request ledger');
    assert.equal(commits, writesBeforeRead);
    assert.equal(inventory.items.length, fields().pantry.length);
    assert.equal(ready.items.length, fields().cookedMeals.length);
    for (const [records, items, cooked] of [[fields().pantry, inventory.items, false], [fields().cookedMeals, ready.items, true]]) {
      for (const record of records) {
        const signal = cooked ? Safety.cookedDateSignal(record, day(offset)) : Safety.pantryDateSignal(record, day(offset));
        const fridge = cooked ? null : Safety.pantryFridgeSafety(record, day(offset));
        let daysLeft = signal.daysLeft ?? null;
        if (fridge && Number.isFinite(fridge.daysLeft)) daysLeft = daysLeft == null ? fridge.daysLeft : Math.min(daysLeft, fridge.daysLeft);
        const kind = signal.kind || (daysLeft != null && daysLeft < 0 ? 'check' :
          daysLeft != null && daysLeft <= Safety.FRESHNESS_WARN_DAYS ? 'use-soon' : 'ok');
        const usable = (cooked ? Safety.cookedMealAvailable(record, day(offset)) : Safety.pantryLotAvailable(record, day(offset))) &&
          !['expired', 'unknown'].includes(kind);
        const actual = items.find((i) => (cooked ? i.cookedMealId : i.ingredientId) === String(record.id));
        assert.ok(actual, record.name);
        assert.deepEqual({ status: actual.safety.status, daysLeft: actual.safety.daysLeft, usable: actual.safety.usable },
          { status: kind, daysLeft, usable }, record.name + ' on ' + day(offset));
        assert.equal(typeof actual.safety.reason, 'string');
        assert.ok(actual.safety.label.length > 0);
      }
    }
    // ChronaSense closed six-field facts are append-only, even on undo/refusal/replay.
    assert.deepEqual(fields().mealConsumptions.slice(0, ledger.length), ledger);
    for (const fact of fields().mealConsumptions) {
      assert.deepEqual(Object.keys(fact).sort(), ['id', 'cookedMealId', 'recipeId', 'mealName', 'portionsConsumed', 'consumedAt'].sort());
      assert.match(fact.id, /^mc_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      assert.equal(typeof fact.cookedMealId, 'string');
      assert.ok(fact.recipeId === null || typeof fact.recipeId === 'string');
      assert.equal(typeof fact.mealName, 'string');
      assert.ok(Number.isInteger(fact.portionsConsumed) && fact.portionsConsumed > 0);
      assert.equal(new Date(fact.consumedAt).toISOString(), fact.consumedAt);
    }
    for (const meal of fields().cookedMeals) {
      assert.match(meal.id, /^cm_/);
      assert.ok(meal.recipeId === null || typeof meal.recipeId === 'string');
      assert.equal(typeof meal.name, 'string');
      assert.match(meal.cookedDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(Number.isInteger(meal.initialPortions) && meal.initialPortions > 0);
      assert.ok(Number.isInteger(meal.portionsRemaining) && meal.portionsRemaining >= 0 && meal.portionsRemaining <= meal.initialPortions);
    }
    ledger = structuredClone(fields().mealConsumptions);
    return { inventory: inventory.items, ready: ready.items };
  }
  async function step(name, args = {}, refusal) {
    const before = snapshot();
    const writes = commits;
    const revision = fields().version;
    const previousFacts = structuredClone(fields().mealConsumptions);
    const mealBefore = fields().cookedMeals.find((m) => m.id === args.cookedMealId);
    const envelope = { requestId: requestId(), expectedRevision: fields().version, ...args };
    const message = await raw(name, envelope);
    let result;
    if (refusal) {
      assert.equal(message.result.isError, true);
      assert.match(message.result.content[0].text, refusal);
      assert.equal(snapshot(), before, name + ': refused without writes');
      assert.equal(commits, writes);
    } else {
      result = ok(message);
      if (name !== 'consume_ready_food') assert.deepEqual(fields().mealConsumptions, previousFacts);
      if (name === 'consume_ready_food' && !result.replayed) {
        assert.equal(fields().mealConsumptions.length, previousFacts.length + 1);
        const fact = fields().mealConsumptions.at(-1);
        assert.equal(fact.cookedMealId, args.cookedMealId);
        assert.equal(fact.recipeId, mealBefore.recipeId);
        assert.equal(fact.mealName, mealBefore.name);
        assert.equal(fact.portionsConsumed, args.servings);
        assert.equal(fact.consumedAt, new Date(START + offset * DAY_MS).toISOString());
      }
      if (args.dryRun || result.replayed) {
        assert.equal(snapshot(), before);
        assert.equal(commits, writes);
      } else if (!result.unchanged) {
        assert.equal(commits, writes + 1, name + ': exactly one atomic commit');
        assert.equal(fields().version, revision + 1);
      }
    }
    await check();
    return result;
  }
  return { fields, step, check, snapshot, raw, fake, commits: () => commits,
    pantry: (id) => fields().pantry.find((p) => p.id === id),
    advance: async (n) => { assert.ok(n >= offset, 'household time only advances'); offset = n;
      t.mock.timers.setTime(START + offset * DAY_MS); return check(); } };
}

test('weekly groceries, raw preparation, family dinner and expiring leftovers across household days', async (t) => {
  const b = household(t, [
    lot('old-onions', 'Onion', { category: 'Vegetable', storage: 'counter', quantity: 1, unit: 'pcs', shelfLifeDays: 30 }),
    lot('old-carrots', 'Carrot', { category: 'Vegetable', quantity: 1, unit: 'pcs', shelfLifeDays: 14 }),
    lot('soy', 'Soy Sauce', { staple: true, stockLevel: 'low', category: 'Pantry', storage: 'counter', quantity: 500, unit: 'ml', shelfLifeDays: 365 })
  ]);
  await b.check();
  const operations = [op('mark_out_of_stock', { ingredientId: 'old-onions' }), op('mark_out_of_stock', { ingredientId: 'old-carrots' }),
    op('mark_in_stock', { ingredientId: 'soy' }),
    op('add_pantry_item', { name: 'Chicken Breast', foodType: 'raw-poultry', storage: 'fridge', boughtDate: day(0), quantity: 1000, unit: 'g' }),
    op('add_pantry_item', { name: 'Garlic', foodType: 'produce', storage: 'counter', boughtDate: day(0), quantity: 12, unit: 'pcs' })];
  await b.step('apply_changes', { operations }, /^confirmation_required:/);
  const preview = await b.step('apply_changes', { operations, dryRun: true });
  assert.equal(preview.removedCount, 2);
  const haulId = requestId();
  const haul = await b.step('apply_changes', { requestId: haulId, operations, confirmToken: preview.confirmToken });
  assert.equal(b.commits(), 1);
  assert.equal(b.fields().pantry.length, 3);
  assert.equal(b.pantry('soy').stockLevel, 'full');
  const chicken = haul.operations[3].result.item.ingredientId;
  const garlic = haul.operations[4].result.item.ingredientId;
  assert.equal(b.pantry(chicken).quantity, 1000);
  assert.equal(b.pantry(garlic).quantity, 12);
  const reads = await b.check();
  assert.deepEqual(reads.inventory.find((i) => i.ingredientId === chicken).safety.daysLeft, 2);
  await b.step('apply_changes', { requestId: haulId, expectedRevision: preview.revision, operations, confirmToken: preview.confirmToken });
  await b.step('update_pantry_item', { ingredientId: chicken, storage: 'freezer' });
  assert.equal(b.pantry(chicken).purchaseDate, day(0));
  assert.equal(b.pantry(chicken).fridgeDaysUsed, 0);
  assert.equal(b.pantry(chicken).frozenOn, day(0));
  await b.advance(5);
  await b.step('update_pantry_item', { ingredientId: chicken, storage: 'fridge', thawedToday: true, thawMethod: 'fridge' });
  assert.equal(b.pantry(chicken).fridgeSince, day(5));
  assert.equal(b.pantry(chicken).purchaseDate, day(0));
  await b.advance(6);
  const prepared = await b.step('convert_stock', { consume: [line(chicken, 1000, 'g'), line(garlic, 2, 'pcs')],
    produce: { name: 'Marinated chicken', foodType: 'raw-poultry', prepared: true, storage: 'fridge', quantity: 1000, unit: 'g' } });
  const marinade = prepared.produced.item.ingredientId;
  assert.equal(b.pantry(chicken), undefined);
  assert.equal(b.pantry(garlic).quantity, 10);
  assert.equal(prepared.produced.prepared, true);
  assert.equal(b.pantry(marinade).foodType, 'raw-poultry');
  assert.equal(b.pantry(marinade).purchaseDate, day(6), 'new prepared lot date; carried history prevents a safety reset');
  assert.equal(b.pantry(marinade).fridgeDaysUsed, 1);
  assert.equal(b.pantry(marinade).fridgeSince, day(6));
  assert.equal((await b.check()).inventory.find((i) => i.ingredientId === marinade).safety.daysLeft, 1);
  const dinner = await b.step('record_ready_food', { name: 'Chicken adobo', recipeId: null, servings: 4, source: 'leftovers', storage: 'fridge',
    cookedDate: day(6), consume: [line(marinade, 1000, 'g')] });
  const mealId = dinner.item.cookedMealId;
  assert.equal(b.pantry(marinade), undefined);
  assert.deepEqual(b.fields().cookedMeals.map((m) => [m.recipeId, m.fridgeLife, m.freezerLife, m.initialPortions, m.portionsRemaining]), [[null, 3, 90, 4, 4]]);
  const eatId = requestId();
  const oldRevision = b.fields().version;
  await b.step('consume_ready_food', { requestId: eatId, cookedMealId: mealId, servings: 2 });
  assert.equal(b.fields().cookedMeals[0].portionsRemaining, 2);
  await b.step('consume_ready_food', { requestId: eatId, expectedRevision: oldRevision, cookedMealId: mealId, servings: 2 });
  assert.equal(b.fields().mealConsumptions.length, 1);
  await b.advance(7);
  await b.step('consume_ready_food', { cookedMealId: mealId, servings: 1 });
  assert.equal(b.fields().cookedMeals[0].portionsRemaining, 1);
  assert.equal(b.fields().mealConsumptions.length, 2);
  const lastDay = await b.advance(9);
  assert.deepEqual(lastDay.ready[0].safety.daysLeft, 0);
  assert.equal(lastDay.ready[0].safety.usable, true);
  const expired = await b.advance(10);
  assert.deepEqual([expired.ready[0].safety.status, expired.ready[0].safety.daysLeft, expired.ready[0].safety.usable], ['expired', -1, false]);
});

test('cold-water thaw is usable today, refuses raw refreeze, and expires tomorrow', async (t) => {
  const b = household(t);
  const added = await b.step('add_pantry_item', { name: 'Chicken Breast', foodType: 'raw-poultry', quantity: 1, unit: 'kg', storage: 'freezer', boughtDate: day(0) });
  const id = added.item.ingredientId;
  await b.advance(4);
  await b.step('update_pantry_item', { ingredientId: id, storage: 'fridge', thawedToday: true, thawMethod: 'cold-water' });
  const today = (await b.check()).inventory[0].safety;
  assert.deepEqual([today.status, today.daysLeft, today.usable], ['use-soon', 0, true]);
  await b.step('update_pantry_item', { ingredientId: id, storage: 'freezer' }, /^cook_before_refreezing:/);
  const tomorrow = (await b.advance(5)).inventory[0].safety;
  assert.deepEqual([tomorrow.status, tomorrow.daysLeft, tomorrow.usable], ['expired', -1, false]);
  await b.step('update_pantry_item', { ingredientId: id, storage: 'freezer' }, /^expired_cannot_freeze:/);
  assert.equal(b.pantry(id).purchaseDate, day(0));
  assert.equal(b.fields().mealConsumptions.length, 0);
});

test('legacy cooked pantry food moves without renewing its cook date or inventing eaten portions', async (t) => {
  const b = household(t, [lot('stew', 'Leftover Adobo', { category: '', foodType: 'cooked', purchaseDate: day(-1), shelfLifeDays: 4 })]);
  await b.check();
  const args = { name: 'Leftover Adobo', servings: 2, source: 'leftovers', storage: 'fridge', consume: [line('stew', 1, 'kg')] };
  await b.step('record_ready_food', { ...args, cookedDate: day(0) }, /^later_cooked_date:/);
  await b.step('record_ready_food', { ...args, cookedDate: day(-1) });
  assert.equal(b.fields().pantry.length, 0);
  assert.equal(b.fields().cookedMeals[0].cookedDate, day(-1));
  assert.equal(b.fields().mealConsumptions.length, 0);
  const last = await b.advance(2);
  assert.deepEqual([last.ready[0].safety.daysLeft, last.ready[0].safety.usable], [0, true]);
  assert.equal((await b.advance(3)).ready[0].safety.status, 'expired');
});

test('correcting shopping mistakes preserves safety, undo restores stock, replay and stale revisions write nothing', async (t) => {
  const b = household(t);
  const added = await b.step('add_pantry_item', { name: 'Chicken Breast', foodType: 'raw-poultry', storage: 'freezer', boughtDate: day(0), quantity: 1, unit: 'kg' });
  const id = added.item.ingredientId;
  await b.step('update_pantry_item', { ingredientId: id, boughtDate: day(-3) }, /^needs_storage_history:/);
  await b.step('update_pantry_item', { ingredientId: id, boughtDate: day(-3), fridgeDaysBeforeFreeze: 0 });
  assert.equal(b.pantry(id).purchaseDate, day(-3));
  assert.equal(b.pantry(id).fridgeDaysUsed, 0);
  await b.step('update_pantry_item', { ingredientId: id, boughtDate: day(0) }, /^later_bought_date:/);
  await b.step('update_pantry_item', { ingredientId: id, storage: 'counter' }, /^unsafe_storage:/);
  await b.step('update_pantry_item', { ingredientId: id, foodType: 'produce' }, /^food_type_conflict:/);
  await b.step('update_pantry_item', { ingredientId: id, storage: 'fridge', thawedToday: true, thawMethod: 'fridge' });
  assert.equal(b.pantry(id).storage, 'fridge');
  assert.equal((await b.check()).inventory[0].safety.daysLeft, 2);
  const mistake = requestId();
  const revision = b.fields().version;
  await b.step('consume_stock', { requestId: mistake, ingredientId: id, quantity: 0.25, expectedUnit: 'kg' });
  assert.equal(b.pantry(id).quantity, 0.75);
  await b.step('consume_stock', { requestId: mistake, expectedRevision: revision, ingredientId: id, quantity: 0.25, expectedUnit: 'kg' });
  await b.step('undo_request', { requestId: mistake, undoRequestId: requestId() });
  assert.equal(b.pantry(id).quantity, 1);
  await b.step('consume_stock', { ingredientId: id, expectedRevision: revision, quantity: 0.25, expectedUnit: 'kg' }, /revision_conflict|conflict/);
  assert.equal(b.pantry(id).quantity, 1);
  assert.equal(b.fields().mealConsumptions.length, 0);
});

// Synthetic tool transcripts through the MCP SDK, not an LLM conversation.
test('V2 owner inventory examples preserve household records, mass and cooking facts', async (t) => {
  const b = household(t, [lot('soy', 'Soy Sauce', { staple: true, stockLevel: 'ok', storage: 'counter', quantity: null, unit: null, shelfLifeDays: 365 })]);
  const buy = async (name, quantity, unit, foodType, storage) => (await b.step('add_pantry_item', { name, quantity, unit, foodType, storage, boughtDate: day(0) })).item.ingredientId;
  const chicken = await buy('Chicken Breast', 1000, 'g', 'raw-poultry', 'fridge');
  const eggs = await buy('Eggs', 12, 'pcs', 'eggs', 'fridge');
  const broccoli = await buy('Broccoli', 500, 'g', 'produce', 'fridge');
  const garlic = await buy('Garlic', 500, 'g', 'produce', 'counter');
  await b.step('mark_out_of_stock', { ingredientId: eggs });
  await b.step('set_stock_level', { ingredientId: 'soy', level: 'low' });
  assert.equal(b.pantry('soy').quantity, null);
  const minced = await b.step('convert_stock', { consume: [line(garlic, 250, 'g')], produce: { name: 'Minced garlic', quantity: 250, unit: 'g', foodType: 'produce', prepared: true, storage: 'freezer' } });
  assert.equal(b.pantry(garlic).quantity, 250);
  assert.equal(minced.produced.item.storage, 'freezer');
  const original = structuredClone(b.pantry(chicken));
  const splitId = requestId();
  const split = await b.step('split_stock', { ingredientId: chicken, portions: 4, requestId: splitId });
  assert.deepEqual(split.items.map(i => i.quantity), [250, 250, 250, 250]);
  for (const i of split.items) {
    const row = b.pantry(i.ingredientId);
    assert.equal(row.purchaseDate, original.purchaseDate);
    assert.equal(row.foodType, original.foodType);
    assert.equal(row.prepared, original.prepared);
  }
  const replay = await b.step('split_stock', { ingredientId: chicken, portions: 4, requestId: splitId });
  assert.deepEqual(replay.items, split.items);
  await b.step('split_stock', { ingredientId: chicken, portions: 2, requestId: splitId }, /^request_id_reused:/);
  await b.step('undo_request', { requestId: splitId, undoRequestId: requestId() });
  // Undo stamps restored rows, while all business fields remain exact.
  const restored = b.pantry(chicken);
  for (const key of Object.keys(original).filter(k => !['updatedAt', 'historyAt'].includes(k))) assert.deepEqual(restored[key], original[key]);
  assert.ok(split.items.every(i => !b.pantry(i.ingredientId)));
  const second = requestId();
  const portions = await b.step('split_stock', { ingredientId: chicken, portions: 4, requestId: second });
  await b.step('consume_stock', { ingredientId: portions.items[0].ingredientId, quantity: 200, expectedUnit: 'g' });
  await b.step('undo_request', { requestId: second, undoRequestId: requestId() }, /^changed_since:/);
  const meal = await b.step('record_ready_food', { name: 'Taco beef', servings: 6, storage: 'fridge', cookedDate: day(0) });
  const id = meal.item.cookedMealId;
  await b.step('consume_ready_food', { cookedMealId: id, servings: 2 });
  const freezeId = requestId();
  const freeze = await b.step('set_ready_food_storage', { cookedMealId: id, storage: 'freezer', requestId: freezeId });
  assert.equal(freeze.item.servingsRemaining, 4);
  assert.equal(freeze.item.cookedDate, day(0));
  assert.equal(b.fields().cookedMeals.find(m => m.id === id).initialPortions, 6);
  assert.equal(b.fields().mealConsumptions[0].portionsConsumed, 2);
  await b.step('set_ready_food_storage', { cookedMealId: id, storage: 'freezer', requestId: freezeId });
  await b.step('set_ready_food_storage', { cookedMealId: id, storage: 'freezer' });
  await b.step('consume_stock', { ingredientId: broccoli, quantity: 200, expectedUnit: 'g' });
  assert.equal(b.pantry(broccoli).quantity, 300);
  await b.step('set_inventory_quantity', { ingredientId: broccoli, quantity: 500, expectedUnit: 'g' });
  assert.equal(b.pantry(broccoli).quantity, 500);
  await b.advance(5);
  const undoId = requestId();
  await b.step('undo_request', { requestId: freezeId, undoRequestId: undoId }, /^unsafe_restore:/);
  assert.equal(b.fake.requests.has(undoId), false);
  await b.step('set_ready_food_storage', { cookedMealId: id, storage: 'fridge' }, /^storage_not_usable:/);
});

test('V2 split and storage CAS conflicts and validation spend no IDs', async (t) => {
  const b = household(t, [lot('chicken', 'Chicken Breast', { quantity: 1000, unit: 'g', foodType: 'raw-poultry' })]);
  const invalidId = requestId();
  await b.step('split_stock', { ingredientId: 'missing', portions: 4, requestId: invalidId }, /^not_found:/);
  assert.equal(b.fake.requests.has(invalidId), false);
  // Simulate an app write after the read but before Firestore checks its precondition.
  const fetch = b.fake.fetch;
  let armed = true;
  b.fake.fetch = (url, init) => {
    if (armed && new URL(url).pathname.endsWith('/documents:commit')) {
      armed = false;
      b.fake.store.updateTime = '2026-11-27T04:00:00.000000Z';
    }
    return fetch(url, init);
  };
  const before = structuredClone(b.fields());
  const id = requestId();
  const refused = await b.raw('split_stock', { ingredientId: 'chicken', portions: 4, requestId: id, expectedRevision: b.fields().version });
  assert.match(refused.result.content[0].text, /^revision_conflict:/);
  assert.deepEqual(b.fields(), before);
  assert.equal(b.fake.requests.has(id), false);
});

test('V2 tools publish strict schemas and write scopes; safe undo and storage CAS are atomic', async (t) => {
  const b = household(t);
  const discovery = await b.raw('', {}, { method: 'tools/list' });
  for (const name of ['split_stock', 'set_ready_food_storage']) {
    const tool = discovery.result.tools.find(t => t.name === name);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(tool.outputSchema.additionalProperties, false);
    assert.deepEqual(tool.securitySchemes, [{ type: 'oauth2', scopes: [MCP_WRITE_SCOPE] }]);
    assert.deepEqual(tool._meta.securitySchemes, tool.securitySchemes);
    assert.equal(tool.annotations.readOnlyHint, false);
    const before = b.snapshot();
    const args = name === 'split_stock' ? { ingredientId: 'absent', portions: 4 } : { cookedMealId: 'absent', storage: 'freezer' };
    const envelope = { ...args, requestId: requestId(), expectedRevision: b.fields().version };
    const denied = await b.raw(name, envelope, { scope: [MCP_SCOPE] });
    assert.equal(denied.result.isError, true);
    const invalid = await b.raw(name, { ...envelope, path: 'users/elsewhere' });
    assert.ok(invalid.error || invalid.result?.isError);
    assert.equal(b.snapshot(), before);
  }
  const meal = await b.step('record_ready_food', { name: 'Taco beef', servings: 6, cookedDate: day(0), storage: 'fridge' });
  const cookedMealId = meal.item.cookedMealId;
  const id = requestId();
  await b.step('set_ready_food_storage', { cookedMealId, storage: 'freezer', requestId: id });
  await b.step('set_ready_food_storage', { cookedMealId, storage: 'fridge', requestId: id }, /^request_id_reused:/);
  await b.step('undo_request', { requestId: id, undoRequestId: requestId() });
  assert.equal(b.fields().cookedMeals[0].storage, 'fridge');
  assert.equal(b.fields().cookedMeals[0].initialPortions, 6);
  const fetch = b.fake.fetch;
  b.fake.fetch = (url, init) => {
    if (new URL(url).pathname.endsWith('/documents:commit')) b.fake.store.updateTime = '2026-11-27T05:00:00.000000Z';
    return fetch(url, init);
  };
  const before = structuredClone(b.fields());
  const request = requestId();
  const refused = await b.raw('set_ready_food_storage', { cookedMealId, storage: 'freezer', requestId: request, expectedRevision: b.fields().version });
  assert.match(refused.result.content[0].text, /^revision_conflict:/);
  assert.deepEqual(b.fields(), before);
  assert.equal(b.fake.requests.has(request), false);
});
