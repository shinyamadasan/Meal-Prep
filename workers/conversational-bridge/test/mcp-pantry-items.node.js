// TASK-099 (PROP-041 P2-1 + P2-2): add_pantry_item registers a new lot shaped like the app's own
// Add; update_pantry_item corrects storage and dates. Both are undoable and state back safety.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import * as pantryItems from '../src/operations/pantryItems.js';
import { testEnv } from './support/fixtures.js';
import { createFakeFirestore } from './support/fakeFirestore.js';
import '../../../shared/foodSafety.js';
import '../../../shared/readyFoodContract.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const READY = globalThis.MealPrepReadyFoodContract;
const NOW = 1_800_000_000;
// 03:04 UTC = 11:04 in Asia/Manila: the household day is 2026-11-27.
const CLOCK_MS = Date.parse('2026-11-27T03:04:05.678Z');
const CLOCK_ISO = new Date(CLOCK_MS).toISOString();
const TODAY = '2026-11-27';
const RANDOM = 0.123456789;
const NEW_ID = 'buy_' + CLOCK_MS + '_' + RANDOM.toString(36).slice(2, 7);
const OWNER = 'test-owner-subject';

const EGGS = { id: 'eggs-1', name: 'Eggs', quantity: 6, unit: 'pieces', category: 'Protein', staple: false, storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 35, updatedAt: '2026-11-20T00:00:00.000Z' };
const FROZEN_CHICKEN = { id: 'chicken-1', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'freezer', purchaseDate: '2026-10-01', shelfLifeDays: 2, updatedAt: '2026-10-01T00:00:00.000Z' };
const SAUCE = { id: 'sauce-1', name: 'Soy Sauce', unit: 'ml', quantity: 500, category: 'Pantry', storage: 'counter', purchaseDate: '2026-11-01', dateMode: 'expiry', expiryDate: '2027-06-01', printedDateKind: 'best-before', updatedAt: '2026-11-01T00:00:00.000Z' };
const BROKEN = { id: 'broken-1', name: 'Broken', quantity: 'lots', unit: 'g', storage: 'fridge' };

function seed() {
  return {
    version: 5,
    pantry: [structuredClone(EGGS), structuredClone(FROZEN_CHICKEN), structuredClone(SAUCE), structuredClone(BROKEN)],
    cookedMeals: [],
    mealConsumptions: [],
    deletions: { pantry: {}, cookedMeals: {} }
  };
}

function context() {
  return {
    auth: { token: 'not-a-real-token', audience: MCP_RESOURCE, expiresAt: NOW + 300, scope: [MCP_SCOPE, MCP_WRITE_SCOPE], userId: OWNER, clientId: 'https://chatgpt.com/oauth/client.json' },
    props: { ownerSubject: OWNER, issuer: MCP_ISSUER, resource: MCP_RESOURCE, notBefore: NOW - 1 }
  };
}

function rpc(method, params) {
  return new Request('https://localhost/mcp', {
    method: 'POST',
    headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  });
}

async function messageOf(response) {
  const raw = await response.text();
  if ((response.headers.get('Content-Type') || '').includes('text/event-stream')) {
    return JSON.parse(raw.split(/\r?\n/).find((line) => line.startsWith('data: ')).slice(6));
  }
  return JSON.parse(raw);
}

let ids = 0;
function nextId(prefix = 'pantry-item') {
  ids += 1;
  return prefix + '-' + String(ids).padStart(5, '0');
}

function bridge(fields = seed()) {
  const fake = createFakeFirestore({ fields });
  let commits = 0;
  const fetchImpl = async (url, init = {}) => {
    if (new URL(url).pathname.endsWith('/documents:commit')) commits += 1;
    return fake.fetch(url, init);
  };
  // The first lot a bridge mints is NEW_ID; later lots get other ids (the clock is fixed).
  let draws = 0;
  const random = () => { draws += 1; return draws === 1 ? RANDOM : (RANDOM + draws / 100) % 1; };
  const deps = { nowSeconds: NOW, now: () => CLOCK_MS, random, fetchImpl, cryptoImpl: globalThis.crypto };
  const raw = (name, args) => routeRequest(rpc('tools/call', { name, arguments: args }), testEnv(), deps, context()).then(messageOf);
  const call = (name, args) => raw(name, Object.assign({ requestId: nextId(), expectedRevision: fake.store.fields.version }, args));
  const snapshot = () => JSON.stringify({ store: fake.store, requests: [...fake.requests.entries()] });
  return { fake, deps, raw, call, snapshot, commits: () => commits };
}

function text(message) {
  return message.result.content && message.result.content[0] && message.result.content[0].text;
}

function ok(message, label = '') {
  assert.equal(message.result.isError, undefined, label + ': ' + text(message));
  return message.result.structuredContent;
}

async function refused(b, promise, code) {
  const before = b.snapshot();
  const commits = b.commits();
  const message = await promise;
  assert.equal(message.result.isError, true, 'expected a refusal: ' + JSON.stringify(message.result));
  assert.match(text(message), new RegExp('^' + code + ': '));
  assert.equal(b.commits(), commits, code + ': no commit');
  assert.equal(b.snapshot(), before, code + ': nothing written');
  return text(message);
}

function stored(b, id) {
  return b.fake.store.fields.pantry.find((p) => String(p.id) === id);
}

// D-093: a name the ingredient list does not know (by name or alias) must declare its foodType.
function isKnownName(name) {
  return FoodSafety.stockIngredientEntry(String(name).trim().toLowerCase()) != null;
}

function typed(name, foodType = 'raw-meat') {
  return isKnownName(name) ? {} : { foodType };
}

// The name word lists' job after D-093: an unknown name that reads as raw meat, poultry, fish or
// cured meat is refused with no type (needs_food_type) and with a non-safety type
// (food_type_conflict) - both with zero writes.
async function assertNeedsSafetyType(b, name) {
  if (isKnownName(name)) return;
  await refused(b, b.call('add_pantry_item', { name, storage: 'freezer', boughtDate: TODAY }), 'needs_food_type');
  for (const foodType of ['pantry', 'produce']) {
    await refused(b, b.call('add_pantry_item', { name, foodType, storage: 'freezer', boughtDate: TODAY }), 'food_type_conflict');
  }
}

// ...and a name the bridge does not read as meat takes a non-safety type (no conflict).
async function assertTakesNonSafetyType(name, storage = 'fridge', foodType = 'condiment') {
  const b = bridge();
  const result = ok(await b.call('add_pantry_item', { name, foodType, storage }), name);
  assert.equal(result.item.storage, storage, name);
  return stored(b, NEW_ID);
}

async function inventoryItem(b, id) {
  const read = ok(await b.raw('get_inventory', {}), 'get_inventory');
  return read.items.find((item) => item.ingredientId === id);
}

// ── Public contract ──────────────────────────────────────────────────────────────────────────

test('tools/list: add_pantry_item and update_pantry_item have strict schemas, write scope and honest annotations', async () => {
  const response = await routeRequest(rpc('tools/list', {}), testEnv(), { nowSeconds: NOW }, context());
  const tools = (await messageOf(response)).result.tools;
  const add = tools.find((t) => t.name === 'add_pantry_item');
  const update = tools.find((t) => t.name === 'update_pantry_item');
  // TASK-103 (D-094): fridgeDaysBeforeFreeze on add; thawedOn, thawMethod and fridgeDaysBeforeFreeze on update.
  assert.deepEqual(Object.keys(add.inputSchema.properties).sort(), ['boughtDate', 'confirmNewLot', 'expectedRevision', 'foodType',
    'fridgeDaysBeforeFreeze', 'level', 'name', 'prepared', 'printedDate', 'printedDateKind', 'quantity', 'requestId', 'staple', 'storage', 'unit']);
  assert.deepEqual(add.inputSchema.required.slice().sort(), ['expectedRevision', 'name', 'requestId']);
  assert.deepEqual(Object.keys(update.inputSchema.properties).sort(), ['boughtDate', 'expectedRevision', 'foodType', 'fridgeDaysBeforeFreeze',
    'ingredientId', 'printedDate', 'printedDateKind', 'requestId', 'storage', 'thawMethod', 'thawedOn', 'thawedToday']);
  assert.deepEqual(update.inputSchema.properties.thawMethod.enum, ['fridge', 'cold-water', 'microwave']);
  const FOOD_TYPES = ['raw-meat', 'raw-poultry', 'raw-seafood', 'cured-meat', 'cooked', 'produce', 'dairy', 'eggs', 'bread-grain', 'pantry', 'condiment'];
  assert.deepEqual(add.inputSchema.properties.foodType.enum, FOOD_TYPES);
  assert.deepEqual(update.inputSchema.properties.foodType.enum, FOOD_TYPES);
  assert.match(add.description, /needs_food_type/);
  assert.match(add.description, /food_type_conflict/);
  assert.match(add.description, /never guess/);
  assert.match(add.description, /record_ready_food/);
  assert.match(update.description, /food_type_conflict/);
  assert.deepEqual(update.inputSchema.required.slice().sort(), ['expectedRevision', 'ingredientId', 'requestId']);
  for (const tool of [add, update]) {
    assert.equal(tool.inputSchema.additionalProperties, false, tool.name);
    assert.deepEqual(tool.inputSchema.properties.storage.enum, ['fridge', 'freezer', 'counter'], tool.name);
    assert.deepEqual(tool.securitySchemes, [{ type: 'oauth2', scopes: ['mealprep:write'] }], tool.name);
    assert.deepEqual(tool._meta.securitySchemes, [{ type: 'oauth2', scopes: ['mealprep:write'] }], tool.name);
    assert.match(tool.description, /requestId is required/, tool.name);
    assert.ok('safety' in tool.outputSchema.properties.item.properties, tool.name + ': states back safety');
  }
  assert.deepEqual(add.annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });
  assert.deepEqual(update.annotations, { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false });
  assert.match(add.description, /needs_storage/);
  assert.match(add.description, /does NOT deduct/);
  assert.match(add.description, /confirmNewLot/);
  assert.match(update.description, /needs_thaw_date/);
  assert.match(add.description, /unsafe_storage/);
  assert.match(add.description, /needs_storage_history/);
  for (const code of ['unsafe_storage', 'past_safety_limit', 'unknown_bought_date', 'later_bought_date', 'unrecognized_food',
    'expired_cannot_freeze', 'cook_before_refreezing', 'needs_thaw_method', 'bought_date_not_thaw', 'needs_storage_history']) {
    assert.match(update.description, new RegExp(code), 'update_pantry_item names ' + code);
  }
  assert.match(update.description, /get_inventory/);
});

test('malformed arguments are refused before any Firestore access', async () => {
  const cases = [
    ['add_pantry_item', { name: '  ' }],
    ['add_pantry_item', { name: 'Eggs', quantity: 0 }],
    ['add_pantry_item', { name: 'Eggs', storage: 'Fridge' }],
    ['add_pantry_item', { name: 'Eggs', boughtDate: '2026-11-28' }],
    ['add_pantry_item', { name: 'Eggs', boughtDate: '2026-02-30' }],
    ['add_pantry_item', { name: 'Eggs', printedDateKind: 'best-before' }],
    ['add_pantry_item', { name: 'Minced Garlic', prepared: true }],
    ['add_pantry_item', { name: 'Minced Garlic', prepared: true, storage: 'counter' }],
    ['add_pantry_item', { name: 'Eggs', uid: 'someone-else' }],
    ['update_pantry_item', { ingredientId: 'eggs-1' }],
    ['update_pantry_item', { ingredientId: 'eggs-1', thawedToday: false }],
    ['update_pantry_item', { ingredientId: 'chicken-1', thawedToday: true }],
    ['update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawedToday: true, boughtDate: TODAY }],
    ['update_pantry_item', { ingredientId: 'eggs-1', printedDate: null, printedDateKind: 'use-by' }],
    ['update_pantry_item', { ingredientId: 'eggs-1', boughtDate: '2026-12-01' }],
    ['update_pantry_item', { ingredientId: 'eggs-1', storage: 'garage' }],
    // TASK-103 (D-094): thaw fields go with storage fridge; thawedOn is a real, past day; one thaw day.
    ['update_pantry_item', { ingredientId: 'chicken-1', thawMethod: 'fridge' }],
    ['update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'sun' }],
    ['update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedOn: '2026-11-28' }],
    ['update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedOn: '2026-02-30' }],
    ['update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedOn: TODAY, thawedToday: true }],
    ['update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: -1 }],
    ['update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 1.5 }],
    ['update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedOn: TODAY, boughtDate: TODAY }],
    ['add_pantry_item', { name: 'Chicken Breast', storage: 'fridge', boughtDate: TODAY, fridgeDaysBeforeFreeze: 0 }],
    // TASK-103 review 3 (should-fix 1): bought yesterday, from 0 to 2 (both days can count), so 3 is too many.
    ['add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: '2026-11-26', fridgeDaysBeforeFreeze: 3 }]
  ];
  for (const [name, args] of cases) {
    const calls = { fetch: 0 };
    const deps = { nowSeconds: NOW, now: () => CLOCK_MS, fetchImpl: async () => { calls.fetch += 1; throw new Error('fetch reached'); }, cryptoImpl: globalThis.crypto };
    const message = await messageOf(await routeRequest(rpc('tools/call', { name, arguments: Object.assign({ requestId: nextId(), expectedRevision: 5 }, args) }), testEnv(), deps, context()));
    assert.equal(message.result.isError, true, name + ' ' + JSON.stringify(args));
    assert.equal(calls.fetch, 0, name + ' ' + JSON.stringify(args) + ': no Firestore access');
  }
});

// ── add_pantry_item: the app's record shape ─────────────────────────────────────────────────

test('a known grocery item gets the app Add record shape, inferred storage stated back, and get_inventory safety', async () => {
  const b = bridge();
  const result = ok(await b.call('add_pantry_item', { name: '  Tomato (Kamatis) ', quantity: 2 }), 'add tomato');
  const entry = FoodSafety.INGREDIENT_DB.find((i) => i.name === 'Tomato (Kamatis)');
  assert.ok(entry, 'fixture: Tomato (Kamatis) is in INGREDIENT_DB');
  const expected = {
    id: NEW_ID,
    name: 'Tomato (Kamatis)',
    category: entry.category,
    purchaseDate: TODAY,
    shelfLifeDays: entry.shelfLifeDays,
    storage: entry.storage,
    quantity: 2,
    unit: entry.unit,
    staple: !!entry.isStaple,
    updatedAt: CLOCK_ISO
  };
  assert.deepEqual(stored(b, NEW_ID), expected);
  assert.equal(b.fake.store.fields.version, 6);
  assert.equal(result.revision, 6);
  assert.equal(result.storageSource, 'inferred');
  assert.equal(result.prepared, false);
  const read = await inventoryItem(b, NEW_ID);
  assert.deepEqual(result.item, Object.assign({}, read, { shelfLifeDays: entry.shelfLifeDays, foodType: null, storageHistory: null }), 'same item and safety as get_inventory');
  assert.equal('foodType' in stored(b, NEW_ID), false, 'a known name needs no foodType and stores none');
  assert.equal(result.item.safety.usable, true);
  assert.equal(result.item.purchaseDate, TODAY);
});

test('D-093: a name the ingredient list does not know needs foodType, then gets the type category and shelf life, and asks for storage', async () => {
  const b = bridge();
  const needs = await refused(b, b.call('add_pantry_item', { name: 'Grandma Jam', storage: 'counter' }), 'needs_food_type');
  assert.match(needs, /Ask the user what kind of food it is/);
  assert.match(needs, /raw-meat, raw-poultry, raw-seafood, cured-meat, cooked, produce, dairy, eggs, bread-grain, pantry, condiment/);
  const why = await refused(b, b.call('add_pantry_item', { name: 'Grandma Jam', foodType: 'condiment' }), 'needs_storage');
  assert.match(why, /fridge, the freezer or on the counter/);
  const result = ok(await b.call('add_pantry_item', { name: 'Grandma Jam', foodType: 'condiment', storage: 'counter', unit: 'jar', quantity: 1 }));
  assert.deepEqual(stored(b, NEW_ID), {
    id: NEW_ID, name: 'Grandma Jam', category: 'Pantry', purchaseDate: TODAY, shelfLifeDays: FoodSafety.categoryShelfLife('Pantry'),
    storage: 'counter', quantity: 1, unit: 'jar', foodType: 'condiment', staple: false, updatedAt: CLOCK_ISO
  });
  assert.equal(result.storageSource, 'given');
  assert.equal(result.item.tracking, 'quantity', 'category Pantry with staple:false stays counted');
  assert.equal(result.item.foodType, 'condiment');
});

test('staples: the DB flag or an explicit staple sets stockLevel; level without a staple is refused', async () => {
  const b = bridge();
  const salt = ok(await b.call('add_pantry_item', { name: 'Salt', storage: 'counter' }));
  assert.equal(salt.item.staple, true);
  assert.equal(salt.item.stockLevel, 'full');
  assert.equal(salt.item.tracking, 'level');
  assert.equal(stored(b, NEW_ID).staple, true);

  const b2 = bridge();
  const jam = ok(await b2.call('add_pantry_item', { name: 'House Chili Oil', foodType: 'condiment', storage: 'counter', staple: true, level: 'low' }));
  assert.equal(jam.item.stockLevel, 'low');
  assert.equal(stored(b2, NEW_ID).staple, true);

  const b3 = bridge();
  const before = b3.snapshot();
  const levelOnly = await b3.call('add_pantry_item', { name: 'Grandma Jam', foodType: 'condiment', storage: 'counter', level: 'low' });
  assert.equal(levelOnly.result.isError, true);
  assert.match(text(levelOnly), /^level is only for staples/);
  assert.equal(b3.snapshot(), before);
});

test('printed dates: best-before is stored, use-by is the default and stores no kind', async () => {
  const b = bridge();
  ok(await b.call('add_pantry_item', { name: 'Grandma Jam', foodType: 'condiment', storage: 'counter', printedDate: '2027-01-31', printedDateKind: 'best-before' }));
  const jam = stored(b, NEW_ID);
  assert.equal(jam.expiryDate, '2027-01-31');
  assert.equal(jam.dateMode, 'expiry');
  assert.equal(jam.printedDateKind, 'best-before');

  const b2 = bridge();
  const milk = ok(await b2.call('add_pantry_item', { name: 'Oat Milk', foodType: 'dairy', storage: 'fridge', printedDate: '2026-12-02', printedDateKind: 'use-by' }));
  assert.equal(stored(b2, NEW_ID).dateMode, 'expiry');
  assert.equal('printedDateKind' in stored(b2, NEW_ID), false);
  assert.equal(milk.item.expiryDate, '2026-12-02');
  assert.equal(milk.item.safety.daysLeft, 5);
});

// ── D3: raw meat, poultry, fish ─────────────────────────────────────────────────────────────

test('raw meat, poultry and fish never get a guessed storage or bought date', async () => {
  const b = bridge();
  await refused(b, b.call('add_pantry_item', { name: 'Chicken Breast', quantity: 1, unit: 'kg' }), 'needs_storage');
  await refused(b, b.call('add_pantry_item', { name: 'Salmon', storage: 'fridge' }), 'needs_bought_date');
  await refused(b, b.call('add_pantry_item', { name: 'Ground Pork', storage: 'freezer' }), 'needs_bought_date');
  const fresh = ok(await b.call('add_pantry_item', { name: 'Chicken Breast', quantity: 1, unit: 'kg', storage: 'fridge', boughtDate: TODAY }));
  assert.equal(fresh.storageSource, 'given');
  assert.equal(fresh.item.purchaseDate, TODAY);
  assert.equal(fresh.item.safety.daysLeft, 2, 'poultry 2-day fridge limit from today');
  assert.equal(fresh.item.safety.status, 'use-soon');
});

test('a fridge lot already past its fridge safety limit is refused; the same lot in the freezer is recorded', async () => {
  const b = bridge();
  const why = await refused(b, b.call('add_pantry_item', { name: 'Chicken Breast', storage: 'fridge', boughtDate: '2026-11-24' }), 'past_safety_limit');
  assert.match(why, /2-day fridge safety limit/);
  assert.match(why, /fridgeDaysBeforeFreeze/);
  // TASK-103 (D-094, changed expectation): bought on an earlier day, the freezer lot now needs the fridge
  // days it used before it was frozen (needs_storage_history), then records them with frozenOn = today.
  await refused(b, b.call('add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: '2026-11-24', quantity: 1, unit: 'kg' }), 'needs_storage_history');
  const frozen = ok(await b.call('add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: '2026-11-24', quantity: 1, unit: 'kg', fridgeDaysBeforeFreeze: 1 }));
  assert.equal(frozen.item.storage, 'freezer');
  assert.equal(frozen.item.safety.usable, true);
  assert.deepEqual(frozen.item.storageHistory, { fridgeDaysUsed: 1, fridgeSince: null, frozenOn: TODAY, thawMethod: null });
  assert.equal(stored(b, frozen.item.ingredientId).purchaseDate, '2026-11-24', 'the bought date is kept');
});

test('a meat or fish name the ingredient list does not know is not given the 7-day default in the fridge', async () => {
  const b = bridge();
  await refused(b, b.call('add_pantry_item', { name: 'Cod fillet', storage: 'fridge', boughtDate: TODAY }), 'needs_food_type');
  await refused(b, b.call('add_pantry_item', { name: 'Cod fillet', foodType: 'raw-seafood' }), 'needs_storage');
  await refused(b, b.call('add_pantry_item', { name: 'Cod fillet', foodType: 'pantry', storage: 'counter' }), 'food_type_conflict');
  // D-093 (behaviour change): with a declared raw-seafood type the fridge has a limit (2 days), so the
  // lot is recorded (before D-093: unrecognized_food). The bridge read applies the type clock.
  const cod = ok(await b.call('add_pantry_item', { name: 'Cod fillet', foodType: 'raw-seafood', storage: 'fridge', boughtDate: TODAY }));
  assert.equal(stored(b, NEW_ID).category, 'Protein');
  assert.equal(stored(b, NEW_ID).shelfLifeDays, 2);
  assert.equal(stored(b, NEW_ID).foodType, 'raw-seafood');
  assert.equal(cod.item.safety.daysLeft, 2);
  // Known by alias: the shared rules apply the poultry limit, so it is accepted with no foodType.
  ok(await b.call('add_pantry_item', { name: 'chicken fillet', storage: 'fridge', boughtDate: TODAY }));
  // Freezer: no fridge clock is at stake.
  ok(await b.call('add_pantry_item', { name: 'Cod fillet', foodType: 'raw-seafood', storage: 'freezer', boughtDate: TODAY }));
  // SF2: an unknown name the shared rule places once it is Protein is stored, with the 3-day limit.
  const b2 = bridge();
  const venison = ok(await b2.call('add_pantry_item', { name: 'Venison Steak', foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY }));
  assert.equal(stored(b2, NEW_ID).category, 'Protein');
  assert.equal(venison.item.safety.daysLeft, 3);
});

// ── Prepared ingredients ────────────────────────────────────────────────────────────────────

test('prepared ingredients: the freezer keeps the ready-food freezer life; the fridge never exceeds the raw item; nothing is deducted', async () => {
  const b = bridge();
  const pantryBefore = structuredClone(b.fake.store.fields.pantry);
  const paste = ok(await b.call('add_pantry_item', { name: 'Frozen Minced Garlic', foodType: 'produce', storage: 'freezer', quantity: 200, unit: 'g', prepared: true }));
  assert.equal(paste.prepared, true);
  assert.equal(paste.item.name, 'Frozen Minced Garlic', 'name used as given');
  assert.equal(stored(b, NEW_ID).shelfLifeDays, READY.defaultFreezerLife, 'frozen prepared food: ready-food freezer life, not the raw 7-day cap');
  assert.deepEqual(b.fake.store.fields.pantry.slice(0, pantryBefore.length), pantryBefore, 'raw lots untouched (D2)');

  const b2 = bridge();
  ok(await b2.call('add_pantry_item', { name: 'Garlic (Bawang)', storage: 'freezer', prepared: true }));
  assert.equal(stored(b2, NEW_ID).shelfLifeDays, READY.defaultFreezerLife);
  // A printed date drives the verdict, and the stored life stays the prepared 90-day signature (review 3 MF-B).
  const b5 = bridge();
  ok(await b5.call('add_pantry_item', { name: 'Frozen Minced Garlic', foodType: 'produce', storage: 'freezer', prepared: true, printedDate: '2027-03-01' }));
  assert.equal(stored(b5, NEW_ID).shelfLifeDays, READY.defaultFreezerLife);

  const b3 = bridge();
  ok(await b3.call('add_pantry_item', { name: 'Chopped Onions', foodType: 'produce', storage: 'fridge', prepared: true }));
  assert.equal(stored(b3, NEW_ID).shelfLifeDays, READY.defaultFridgeLife);

  const b4 = bridge();
  ok(await b4.call('add_pantry_item', { name: 'Chicken Breast', storage: 'fridge', boughtDate: TODAY, prepared: true }));
  assert.equal(stored(b4, NEW_ID).shelfLifeDays, 2, 'raw chicken breast life (2) is shorter than the ready-food fridge life');
});

// ── Duplicate guard ─────────────────────────────────────────────────────────────────────────

test('same name, bought day and storage is ambiguous; confirmNewLot adds; a different day or storage adds without asking', async () => {
  const b = bridge();
  const why = await refused(b, b.call('add_pantry_item', { name: ' eggs ', quantity: 12 }), 'ambiguous');
  assert.match(why, /"eggs-1"/);
  assert.match(why, /add_stock/);
  assert.match(why, /confirmNewLot: true/);
  ok(await b.call('add_pantry_item', { name: 'Eggs', quantity: 12, confirmNewLot: true }));
  assert.equal(b.fake.store.fields.pantry.filter((p) => p.name === 'Eggs').length, 2);

  const b2 = bridge();
  ok(await b2.call('add_pantry_item', { name: 'Eggs', quantity: 12, boughtDate: '2026-11-26' }));
  const b3 = bridge();
  ok(await b3.call('add_pantry_item', { name: 'Eggs', quantity: 12, storage: 'counter' }));
});

// ── Replay and undo of an added lot ─────────────────────────────────────────────────────────

test('a retried add_pantry_item replays and never adds twice; undo removes the lot with a tombstone', async () => {
  const b = bridge();
  const requestId = 'add-eggs-once-001';
  const first = ok(await b.raw('add_pantry_item', { requestId, expectedRevision: 5, name: 'Tofu', storage: 'fridge' }));
  const again = ok(await b.raw('add_pantry_item', { requestId, expectedRevision: 6, name: 'Tofu', storage: 'fridge' }));
  assert.equal(again.replayed, true);
  assert.deepEqual(Object.assign({}, again, { replayed: undefined }), Object.assign({}, first, { replayed: undefined }));
  assert.equal(b.fake.store.fields.pantry.filter((p) => p.name === 'Tofu').length, 1);

  const record = b.fake.requests.get(requestId);
  assert.ok(record, 'request record kept');
  const undo = ok(await b.raw('undo_request', { requestId, undoRequestId: 'undo-add-tofu-01', expectedRevision: 6 }));
  assert.deepEqual(undo.removed, [{ collection: 'pantry', id: NEW_ID }]);
  assert.deepEqual(undo.restored, []);
  assert.equal(stored(b, NEW_ID), undefined);
  assert.equal(b.fake.store.fields.deletions.pantry[NEW_ID], CLOCK_ISO, 'removed with a tombstone');
  assert.equal(b.fake.store.fields.pantry.length, seed().pantry.length);
});

// ── update_pantry_item ──────────────────────────────────────────────────────────────────────

test('update_pantry_item corrects storage and dates and states back the recomputed safety', async () => {
  const b = bridge();
  const moved = ok(await b.call('update_pantry_item', { ingredientId: 'eggs-1', storage: 'counter', boughtDate: '2026-11-25' }));
  assert.equal(moved.unchanged, false);
  assert.equal(moved.storageSource, 'given');
  assert.equal(moved.thawed, false);
  assert.deepEqual(stored(b, 'eggs-1'), Object.assign({}, EGGS, { storage: 'counter', purchaseDate: '2026-11-25', updatedAt: CLOCK_ISO }));
  assert.deepEqual(moved.item, Object.assign({}, await inventoryItem(b, 'eggs-1'), { shelfLifeDays: 35, foodType: null, storageHistory: null }));

  const dated = ok(await b.call('update_pantry_item', { ingredientId: 'eggs-1', printedDate: '2026-12-10', printedDateKind: 'best-before' }));
  assert.equal(dated.storageSource, 'recorded');
  assert.equal(stored(b, 'eggs-1').dateMode, 'expiry');
  assert.equal(stored(b, 'eggs-1').printedDateKind, 'best-before');
  assert.equal(dated.item.safety.daysLeft, 13);

  // A new printed date without a kind is a use-by (the stricter default).
  ok(await b.call('update_pantry_item', { ingredientId: 'sauce-1', printedDate: '2027-07-01' }));
  assert.equal('printedDateKind' in stored(b, 'sauce-1'), false);
  // null clears the printed date.
  ok(await b.call('update_pantry_item', { ingredientId: 'eggs-1', printedDate: null }));
  const cleared = stored(b, 'eggs-1');
  assert.equal('expiryDate' in cleared || 'dateMode' in cleared || 'printedDateKind' in cleared, false);
  assert.equal(cleared.name, 'Eggs');
  assert.equal(cleared.quantity, 6, 'amount never changed here');
});

// TASK-103 (D-094, changed expectations): a thaw needs the method, the thaw day and (for a lot frozen
// in the app, like this fixture) the fridge days used before freezing; it never moves the bought date
// (was: thawedToday set purchaseDate to today; a boughtDate served as the thaw day).
test('moving raw poultry from the freezer to the fridge needs the thaw method, day and storage history', async () => {
  const b = bridge();
  let why = await refused(b, b.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge' }), 'needs_thaw_method');
  assert.match(why, /cold-water/);
  why = await refused(b, b.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge' }), 'needs_thaw_date');
  assert.match(why, /thaw reminder/);
  why = await refused(b, b.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }), 'needs_storage_history');
  assert.match(why, /fridgeDaysBeforeFreeze/);
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 0 }));
  assert.equal(thawed.thawed, true);
  assert.equal(stored(b, 'chicken-1').purchaseDate, FROZEN_CHICKEN.purchaseDate, 'the bought date never moves');
  assert.deepEqual(thawed.item.storageHistory, { fridgeDaysUsed: 0, fridgeSince: TODAY, frozenOn: null, thawMethod: 'fridge' });
  assert.equal(thawed.item.safety.daysLeft, 2);
  assert.match(thawed.item.safety.label, /in the fridge since 2026-11-27 after 0 fridge days before freezing/);

  const b2 = bridge();
  await refused(b2, b2.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', boughtDate: '2026-11-26' }), 'bought_date_not_thaw');
  const dated = ok(await b2.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawMethod: 'fridge', thawedOn: '2026-11-26', fridgeDaysBeforeFreeze: 0 }));
  assert.equal(stored(b2, 'chicken-1').purchaseDate, FROZEN_CHICKEN.purchaseDate);
  assert.equal(dated.item.safety.daysLeft, 1);
  // Non-protein lots move freely.
  ok(await b2.call('update_pantry_item', { ingredientId: 'eggs-1', storage: 'freezer' }));
  ok(await b2.call('update_pantry_item', { ingredientId: 'eggs-1', storage: 'fridge' }));
});

test('update_pantry_item refuses unknown and invalid records, and an unchanged value writes nothing to the user document', async () => {
  const b = bridge();
  await refused(b, b.call('update_pantry_item', { ingredientId: 'nope', storage: 'fridge' }), 'not_found');
  await refused(b, b.call('update_pantry_item', { ingredientId: 'broken-1', storage: 'freezer' }), 'invalid_record');
  const userBefore = JSON.stringify(b.fake.store);
  const same = ok(await b.call('update_pantry_item', { ingredientId: 'eggs-1', storage: 'fridge' }));
  assert.equal(same.unchanged, true);
  assert.equal(same.revision, 5);
  assert.equal(JSON.stringify(b.fake.store), userBefore);
});

test('undo_request restores an edited lot exactly, and refuses once it changed again', async () => {
  const b = bridge();
  const requestId = 'edit-chicken-0001';
  ok(await b.raw('update_pantry_item', { requestId, expectedRevision: 5, ingredientId: 'chicken-1', storage: 'fridge', thawedToday: true, thawMethod: 'fridge', fridgeDaysBeforeFreeze: 1 }));
  assert.equal(stored(b, 'chicken-1').storage, 'fridge');
  assert.equal(stored(b, 'chicken-1').fridgeDaysUsed, 1);
  const undo = ok(await b.raw('undo_request', { requestId, undoRequestId: 'undo-edit-chick-1', expectedRevision: 6 }));
  assert.deepEqual(undo.restored, [{ collection: 'pantry', id: 'chicken-1' }]);
  assert.deepEqual(stored(b, 'chicken-1'), Object.assign({}, FROZEN_CHICKEN, { updatedAt: CLOCK_ISO }));

  const b2 = bridge();
  const second = 'edit-eggs-000001';
  ok(await b2.raw('update_pantry_item', { requestId: second, expectedRevision: 5, ingredientId: 'eggs-1', storage: 'counter' }));
  ok(await b2.call('update_pantry_item', { ingredientId: 'eggs-1', boughtDate: '2026-11-26' }));
  const message = await b2.raw('undo_request', { requestId: second, undoRequestId: 'undo-edit-eggs-01', expectedRevision: 7 });
  assert.match(text(message), /^changed_since: /);
});

// ── Pure operation ──────────────────────────────────────────────────────────────────────────

test('addPantryItem never mutates its input and mints a fresh id that avoids existing ids and tombstones', () => {
  const pantry = [{ id: NEW_ID, name: 'Old' }];
  const frozen = structuredClone(pantry);
  let calls = 0;
  const random = () => { calls += 1; return calls === 1 ? RANDOM : 0.987654321; };
  const r = pantryItems.addPantryItem(pantry, {}, { name: 'Tofu', storage: 'fridge' }, { today: TODAY, nowMs: CLOCK_MS, random });
  assert.deepEqual(pantry, frozen);
  assert.notEqual(r.record.id, NEW_ID);
  assert.match(r.record.id, /^buy_\d+_[0-9a-z]{1,5}$/);
  assert.equal(r.pantry.length, 2);
});

// ── Review fixes (STRICT review of TASK-099): edits never make unsafe protein read as safe ───

const OLD_CHICKEN = { id: 'old-chicken-1', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'fridge', purchaseDate: '2026-11-20', shelfLifeDays: 2, updatedAt: '2026-11-20T00:00:00.000Z' };

function seedWith(...extra) {
  const fields = seed();
  fields.pantry.push(...extra.map((p) => structuredClone(p)));
  return fields;
}

test('M1: unknown raw protein never enters the fridge by an edit (freezer -> fridge, counter -> fridge)', async () => {
  // A freezer lot of a meat name the shared rules cannot place, stored with no foodType (app-created).
  const codLegacy = { id: 'cod-1', name: 'Cod fillet', quantity: 1, unit: 'kg', category: 'Protein', storage: 'freezer', purchaseDate: '2026-11-01', shelfLifeDays: 3 };
  const b = bridge(seedWith(codLegacy));
  const why = await refused(b, b.call('update_pantry_item', { ingredientId: 'cod-1', storage: 'fridge', thawedToday: true }), 'unrecognized_food');
  assert.match(why, /check the item in the app/);
  // TASK-103 (changed): the thaw day is thawedOn, never boughtDate (bought_date_not_thaw).
  await refused(b, b.call('update_pantry_item', { ingredientId: 'cod-1', storage: 'fridge', boughtDate: TODAY }), 'bought_date_not_thaw');
  await refused(b, b.call('update_pantry_item', { ingredientId: 'cod-1', storage: 'fridge', thawedOn: TODAY }), 'unrecognized_food');
  // D-093 (behaviour change): the same lot with a declared raw-seafood type has a fridge limit, so the
  // thaw is made and the read carries the 2-day type clock (TASK-103: with method and storage history).
  const typed = ok(await b.call('update_pantry_item', { ingredientId: 'cod-1', storage: 'fridge', thawedToday: true, thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0, foodType: 'raw-seafood' }));
  assert.equal(typed.item.safety.daysLeft, 2);
  assert.equal(stored(b, 'cod-1').foodType, 'raw-seafood');
  assert.equal(stored(b, 'cod-1').shelfLifeDays, 2);

  // The reviewer's repro on a lot stored the old way (category ''): refused.
  const legacy = { id: 'thighs-1', name: 'Chicken Thighs', quantity: 1, unit: 'kg', category: '', storage: 'freezer', purchaseDate: '2026-11-01', shelfLifeDays: 7 };
  const b2 = bridge(seedWith(legacy));
  await refused(b2, b2.call('update_pantry_item', { ingredientId: 'thighs-1', storage: 'fridge', thawedToday: true }), 'unrecognized_food');

  // Counter -> fridge.
  const counter = { id: 'venison-2', name: 'Venison Steak', quantity: 1, unit: 'kg', category: '', storage: 'counter', purchaseDate: TODAY, shelfLifeDays: 7 };
  const b3 = bridge(seedWith(counter));
  await refused(b3, b3.call('update_pantry_item', { ingredientId: 'venison-2', storage: 'fridge' }), 'unrecognized_food');

  // The same repro through add_pantry_item now stores Protein (a name that reads as raw meat,
  // poultry or fish), so the thawed lot carries the 2-day poultry limit, never 7 days.
  const b4 = bridge();
  ok(await b4.call('add_pantry_item', { name: 'Chicken Thighs', foodType: 'raw-poultry', storage: 'freezer', boughtDate: '2026-11-01', fridgeDaysBeforeFreeze: 0 }));
  assert.equal(stored(b4, NEW_ID).category, 'Protein');
  const thawed = ok(await b4.call('update_pantry_item', { ingredientId: NEW_ID, storage: 'fridge', thawedToday: true, thawMethod: 'fridge' }));
  assert.equal(thawed.item.safety.daysLeft, 2);
  assert.equal(thawed.item.safety.status, 'use-soon');
});

test('M2a: raw meat, poultry, fish and unknown protein are never stored on the counter (add and update)', async () => {
  const b = bridge();
  for (const args of [
    { name: 'Chicken Breast', storage: 'counter', boughtDate: TODAY },
    { name: 'Chicken Breast', storage: 'counter', boughtDate: '2026-11-20' },
    { name: 'Salmon', storage: 'counter' },
    { name: 'Venison Steak', foodType: 'raw-meat', storage: 'counter', boughtDate: TODAY },
    { name: 'Mystery roll', foodType: 'cured-meat', storage: 'counter', boughtDate: TODAY }
  ]) {
    const why = await refused(b, b.call('add_pantry_item', args), 'unsafe_storage');
    assert.match(why, /check the item in the app/);
  }
  // TASK-100 (D-094 item 6): cooked food is never a new pantry lot, wherever it would be kept.
  await refused(b, b.call('add_pantry_item', { name: 'Mystery roll', foodType: 'cooked', storage: 'counter', boughtDate: TODAY }), 'use_ready_food');
  const b2 = bridge(seedWith(OLD_CHICKEN));
  await refused(b2, b2.call('update_pantry_item', { ingredientId: 'old-chicken-1', storage: 'counter' }), 'unsafe_storage');
  await refused(b2, b2.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'counter' }), 'unsafe_storage');
});

test('M2b-c: an expired fridge lot cannot be hidden by freezing it, moving it, or a later bought date', async () => {
  const b = bridge(seedWith(OLD_CHICKEN));
  const before = await inventoryItem(b, 'old-chicken-1');
  assert.equal(before.safety.status, 'expired', 'fixture: past the 2-day fridge limit');
  // TASK-103 (D-094, changed code): freezing an expired lot is expired_cannot_freeze (was past_safety_limit).
  const frozen = await refused(b, b.call('update_pantry_item', { ingredientId: 'old-chicken-1', storage: 'freezer' }), 'expired_cannot_freeze');
  assert.match(frozen, /does not make it safe/);
  assert.match(frozen, /check the item in the app/);
  await refused(b, b.call('update_pantry_item', { ingredientId: 'old-chicken-1', storage: 'freezer', boughtDate: '2026-11-19' }), 'expired_cannot_freeze');
  const later = await refused(b, b.call('update_pantry_item', { ingredientId: 'old-chicken-1', boughtDate: '2026-11-27' }), 'later_bought_date');
  assert.match(later, /check the item in the app/);
  // An earlier day is allowed (it can only make the lot read less safe).
  const earlier = ok(await b.call('update_pantry_item', { ingredientId: 'old-chicken-1', boughtDate: '2026-11-19' }));
  assert.equal(earlier.item.safety.status, 'expired');

  // A lot within its limit may be frozen; a later bought date on a frozen lot is still refused.
  const fresh = Object.assign({}, OLD_CHICKEN, { id: 'fresh-chicken-1', purchaseDate: TODAY });
  const b2 = bridge(seedWith(fresh));
  const moved = ok(await b2.call('update_pantry_item', { ingredientId: 'fresh-chicken-1', storage: 'freezer' }));
  assert.equal(moved.item.storage, 'freezer');
  assert.deepEqual(moved.item.storageHistory, { fridgeDaysUsed: 0, fridgeSince: null, frozenOn: TODAY, thawMethod: null });
  assert.equal(stored(b2, 'fresh-chicken-1').purchaseDate, TODAY);
  await refused(b2, b2.call('update_pantry_item', { ingredientId: 'chicken-1', boughtDate: '2026-10-05' }), 'later_bought_date');
  // TASK-103 (D-094, changed): there is no thaw exception any more - a thaw never moves the bought date.
  await refused(b2, b2.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', boughtDate: '2026-11-26' }), 'bought_date_not_thaw');
  ok(await b2.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawedOn: '2026-11-26', thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0 }));
  assert.equal(stored(b2, 'chicken-1').purchaseDate, FROZEN_CHICKEN.purchaseDate);
});

test('M2b: a fridge lot with no known bought date cannot be frozen or given a bought date from chat', async () => {
  const undated = { id: 'undated-1', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', shelfLifeDays: 2 };
  const b = bridge(seedWith(undated));
  const read = await inventoryItem(b, 'undated-1');
  assert.equal(read.safety.usable, false, 'fixture: an unknown date is never usable');
  const why = await refused(b, b.call('update_pantry_item', { ingredientId: 'undated-1', storage: 'freezer' }), 'unknown_bought_date');
  assert.match(why, /check the item in the app/);
  await refused(b, b.call('update_pantry_item', { ingredientId: 'undated-1', boughtDate: TODAY }), 'unknown_bought_date');
});

test('a refused edit leaves its requestId unspent: the same requestId then applies a valid change', async () => {
  const b = bridge(seedWith(OLD_CHICKEN));
  const requestId = 'refused-then-ok-01';
  await refused(b, b.raw('update_pantry_item', { requestId, expectedRevision: 5, ingredientId: 'old-chicken-1', storage: 'freezer' }), 'expired_cannot_freeze');
  assert.equal(b.fake.requests.has(requestId), false);
  const applied = ok(await b.raw('update_pantry_item', { requestId, expectedRevision: 5, ingredientId: 'eggs-1', storage: 'counter' }));
  assert.notEqual(applied.replayed, true, 'applied, not replayed');
  assert.equal(stored(b, 'eggs-1').storage, 'counter');
});

test('should-fix 1: a frozen prepared lot (or any long-life frozen lot) needs the thaw day and is capped at its fridge life', async () => {
  const b = bridge();
  ok(await b.call('add_pantry_item', { name: 'Frozen Minced Garlic', foodType: 'produce', storage: 'freezer', prepared: true, boughtDate: '2026-09-01' }));
  assert.equal(stored(b, NEW_ID).shelfLifeDays, READY.defaultFreezerLife);
  const why = await refused(b, b.call('update_pantry_item', { ingredientId: NEW_ID, storage: 'fridge' }), 'needs_thaw_date');
  assert.match(why, /freezer shelf life/);
  await refused(b, b.call('update_pantry_item', { ingredientId: NEW_ID, storage: 'counter' }), 'unsafe_storage');
  const requestId = 'thaw-garlic-00001';
  const thawed = ok(await b.raw('update_pantry_item', { requestId, expectedRevision: 6, ingredientId: NEW_ID, storage: 'fridge', thawedToday: true }));
  assert.equal(thawed.thawed, true);
  // TASK-103 (D-094, changed): the bought date stays (was: set to the thaw day). Review 3 (should-fix
  // 3): the shelf life is the fridge life, never stretched by the days frozen, so the quality estimate
  // is the bought date (2026-09-01, 87 days ago) + the fridge life: past, check it.
  const fridgeLife = Math.min(READY.defaultFridgeLife, FoodSafety.categoryShelfLife('Vegetable'));
  assert.equal(stored(b, NEW_ID).shelfLifeDays, fridgeLife);
  assert.equal(stored(b, NEW_ID).purchaseDate, '2026-09-01');
  assert.equal('fridgeSince' in stored(b, NEW_ID), false, 'not a safety lot: no storage history');
  assert.equal(thawed.item.safety.daysLeft, fridgeLife - 87);
  assert.equal(thawed.item.safety.status, 'check');
  assert.equal(thawed.item.safety.reason, 'estimate-passed');
  // Undo would give the lot its 90-day freezer life back and drop the warning: refused, nothing written.
  const undo = await b.raw('undo_request', { requestId, undoRequestId: 'undo-thaw-garlic1', expectedRevision: 7 });
  assert.equal(undo.result.isError, true, JSON.stringify(undo.result));
  assert.equal(stored(b, NEW_ID).shelfLifeDays, fridgeLife);
  assert.equal(stored(b, NEW_ID).storage, 'fridge');

  // Not prepared: a frozen lot whose shelf life was lengthened is capped at the app shelf life.
  const jam = { id: 'jam-1', name: 'Grandma Jam', quantity: 1, unit: 'jar', category: '', storage: 'freezer', purchaseDate: '2026-08-01', shelfLifeDays: 120 };
  const b2 = bridge(seedWith(jam));
  await refused(b2, b2.call('update_pantry_item', { ingredientId: 'jam-1', storage: 'fridge' }), 'needs_thaw_date');
  // TASK-103 (changed): the thaw day is thawedOn (boughtDate is bought_date_not_thaw); the bought date stays.
  await refused(b2, b2.call('update_pantry_item', { ingredientId: 'jam-1', storage: 'fridge', boughtDate: '2026-11-25' }), 'bought_date_not_thaw');
  const jamThawed = ok(await b2.call('update_pantry_item', { ingredientId: 'jam-1', storage: 'fridge', thawedOn: '2026-11-25' }));
  assert.equal(stored(b2, 'jam-1').shelfLifeDays, FoodSafety.categoryShelfLife(''));
  assert.equal(stored(b2, 'jam-1').purchaseDate, '2026-08-01');
  assert.equal(jamThawed.item.safety.daysLeft, FoodSafety.categoryShelfLife('') - 118);
});

test('should-fix 2: printed dates split lots; a same-date printed lot offers only confirmNewLot', async () => {
  const printed = { id: 'milk-1', name: 'Oat Milk', quantity: 1, unit: 'L', category: '', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 7, dateMode: 'expiry', expiryDate: '2026-12-05' };
  const b = bridge(seedWith(printed));
  const why = await refused(b, b.call('add_pantry_item', { name: 'oat milk', foodType: 'dairy', storage: 'fridge', printedDate: '2026-12-05' }), 'ambiguous');
  assert.match(why, /"milk-1"/);
  assert.match(why, /confirmNewLot: true/);
  assert.doesNotMatch(why, /add_stock with/);
  ok(await b.call('add_pantry_item', { name: 'Oat Milk', foodType: 'dairy', storage: 'fridge', printedDate: '2026-12-09' }), 'different printed date = new lot');
  // SF1: a printed date missing on either side is unknown, not different: still asked, and only a
  // separate lot is offered (add_stock has no printed-date input).
  const b2 = bridge(seedWith(printed));
  const missing = await refused(b2, b2.call('add_pantry_item', { name: 'Oat Milk', foodType: 'dairy', storage: 'fridge' }), 'ambiguous');
  assert.match(missing, /confirmNewLot: true/);
  assert.doesNotMatch(missing, /add_stock with/);
  ok(await b2.call('add_pantry_item', { name: 'Oat Milk', foodType: 'dairy', storage: 'fridge', confirmNewLot: true }));
  const b3 = bridge();
  const undated = await refused(b3, b3.call('add_pantry_item', { name: 'Eggs', printedDate: '2026-12-20' }), 'ambiguous');
  assert.doesNotMatch(undated, /add_stock with/);
});

test('should-fix 3: non-meat foods that contain a meat or fish word are not refused; neutral wording', async () => {
  // D-093: each needs a foodType; a non-safety type is not a conflict, so it is recorded with that
  // type's category (Fish balls are typed cooked, a safety type: bought date needed).
  const names = [['Goat cheese', 'dairy'], ['Lamb’s lettuce', 'produce'], ["Lamb's lettuce", 'produce'], ['Steak sauce', 'condiment'],
    ['Oyster mushrooms', 'produce'], ['Tuna mayo', 'condiment'], ['Fish balls', 'cooked'], ['Artichoke hearts', 'produce'], ['Hearts of palm', 'produce']];
  for (const [name, foodType] of names) {
    const b = bridge();
    await refused(b, b.call('add_pantry_item', { name, storage: 'fridge' }), 'needs_food_type');
    // TASK-100 (D-094 item 6): cooked (Fish balls) goes to ready food, never a new pantry lot.
    if (foodType === 'cooked') {
      await refused(b, b.call('add_pantry_item', { name, foodType, storage: 'fridge', boughtDate: TODAY }), 'use_ready_food');
      continue;
    }
    const result = ok(await b.call('add_pantry_item', { name, foodType, storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(result.item.storage, 'fridge', name);
    assert.equal(stored(b, NEW_ID).category, pantryItems.FOOD_TYPE_CATEGORY[foodType], name + ': the type category');
    assert.equal(stored(b, NEW_ID).foodType, foodType, name);
  }
  for (const name of ['Pork giniling', 'Hamburger patties', 'Stew meat', 'Giniling']) {
    const b = bridge();
    // "Pork giniling" is an INGREDIENT_DB alias (Ground Pork): no foodType needed, a looser one refused.
    // Its shared class is ground meat (2 days), so raw-meat (3 days) is looser: refused, and the
    // refusal says foodType can be left out for a known name.
    const known = FoodSafety.stockIngredientEntry(name.toLowerCase()) != null;
    if (known) {
      const looser = await refused(b, b.call('add_pantry_item', { name, foodType: 'raw-meat', storage: 'freezer', boughtDate: TODAY }), 'food_type_conflict');
      assert.match(looser, /leave foodType out/);
    } else {
      await refused(b, b.call('add_pantry_item', { name }), 'needs_food_type');
    }
    await refused(b, b.call('add_pantry_item', { name, foodType: 'pantry', storage: 'freezer' }), 'food_type_conflict');
    const typed = known ? {} : { foodType: 'raw-meat' };
    const why = await refused(b, b.call('add_pantry_item', Object.assign({ name }, typed)), 'needs_storage');
    assert.match(why, /looks like raw meat, poultry or fish, or a food the bridge cannot classify/);
    await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'fridge' }, typed)), 'needs_bought_date');
  }
  // In the fridge: stored with the 2-day ground-meat limit (the name tightens raw-meat's 3 days),
  // never the 7-day default.
  for (const name of ['Hamburger patties', 'Stew meat', 'Giniling']) {
    const b = bridge();
    const result = ok(await b.call('add_pantry_item', { name, foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(result.item.safety.daysLeft, 2, name + ': fridge limit applied');
    assert.equal(stored(b, NEW_ID).shelfLifeDays, 2, name);
  }
  // "minced" alone is not a meat word.
  const b = bridge();
  ok(await b.call('add_pantry_item', { name: 'Minced Onion', foodType: 'produce', storage: 'fridge' }));
});

test('should-fix 4: a name known only by an INGREDIENT_DB alias takes the alias entry category', async () => {
  const b = bridge();
  ok(await b.call('add_pantry_item', { name: 'chicken fillet', storage: 'fridge', boughtDate: TODAY }));
  assert.equal(stored(b, NEW_ID).category, 'Protein');
  const item = await inventoryItem(b, NEW_ID);
  assert.equal(item.safety.daysLeft, 2, 'poultry limit applies on the stored record');
  const b2 = bridge();
  ok(await b2.call('add_pantry_item', { name: 'itlog', storage: 'fridge' }));
  assert.equal(stored(b2, NEW_ID).category, 'Protein');
});

// ── STRICT re-review round 2 (MF1, MF2, SF1-SF3) ─────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;

async function undoRefused(b, requestId, undoRequestId, expectedRevision) {
  const why = await refused(b, b.raw('undo_request', { requestId, undoRequestId, expectedRevision }), 'unsafe_restore');
  assert.match(why, /check the item in the app/);
  assert.equal(b.fake.requests.has(undoRequestId), false, 'undoRequestId unspent');
  assert.equal(b.fake.requestRecord(requestId).undoneBy, undefined, 'original request not marked undone');
  return why;
}

test('MF1: undo of a thaw is refused once the thawed lot is past its fridge limit (no write, ids unspent)', async () => {
  const b = bridge();
  b.deps.now = () => CLOCK_MS - 7 * DAY_MS; // household day 2026-11-20
  const r1 = 'thaw-chicken-r1-001';
  ok(await b.raw('update_pantry_item', { requestId: r1, expectedRevision: 5, ingredientId: 'chicken-1', storage: 'fridge', thawedToday: true, thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0 }));
  // TASK-103 (changed): the thaw day is fridgeSince; the bought date stays.
  assert.equal(stored(b, 'chicken-1').fridgeSince, '2026-11-20');
  assert.equal(stored(b, 'chicken-1').purchaseDate, FROZEN_CHICKEN.purchaseDate);
  b.deps.now = () => CLOCK_MS; // 2026-11-27: the thawed chicken is 5 days past its 2-day limit
  const why = await undoRefused(b, r1, 'undo-thaw-r1-00001', 6);
  assert.match(why, /past its 2-day fridge safety limit/);
  assert.equal(stored(b, 'chicken-1').storage, 'fridge', 'lot left as it is');
  // The refusal left the undo id unspent: the same undo id then undoes another, safe request.
  const r2 = 'eggs-counter-r2-001';
  ok(await b.raw('update_pantry_item', { requestId: r2, expectedRevision: 6, ingredientId: 'eggs-1', storage: 'counter' }));
  const undo = ok(await b.raw('undo_request', { requestId: r2, undoRequestId: 'undo-thaw-r1-00001', expectedRevision: 7 }));
  assert.deepEqual(undo.restored, [{ collection: 'pantry', id: 'eggs-1' }]);
});

test('MF1: undo that would move a fridge-limited bought date later is refused', async () => {
  const fresh = { id: 'chick-26', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: '2026-11-26', shelfLifeDays: 2 };
  const b = bridge(seedWith(fresh));
  const r1 = 'date-fix-chicken-01';
  const fixed = ok(await b.raw('update_pantry_item', { requestId: r1, expectedRevision: 5, ingredientId: 'chick-26', boughtDate: '2026-11-20' }));
  assert.equal(fixed.item.safety.usable, false);
  const why = await undoRefused(b, r1, 'undo-date-fix-0001', 6);
  assert.match(why, /later bought date/);
  assert.equal(stored(b, 'chick-26').purchaseDate, '2026-11-20');
});

test('MF1: undo of a prepared thaw is refused once the thawed lot is not usable (the general rule)', async () => {
  const b = bridge();
  ok(await b.call('add_pantry_item', { name: 'Frozen Minced Garlic', foodType: 'produce', storage: 'freezer', prepared: true, boughtDate: '2026-09-01' }));
  b.deps.now = () => CLOCK_MS - 7 * DAY_MS;
  const r1 = 'thaw-garlic-r1-0001';
  ok(await b.raw('update_pantry_item', { requestId: r1, expectedRevision: 6, ingredientId: NEW_ID, storage: 'fridge', thawedToday: true }));
  b.deps.now = () => CLOCK_MS;
  assert.equal((await inventoryItem(b, NEW_ID)).safety.status, 'check', 'fixture: thawed 7 days ago, 3-day life');
  const why = await undoRefused(b, r1, 'undo-garlic-r1-001', 7);
  assert.match(why, /would make it read as usable/);
});

test('MF1: safe undos still restore exactly; undo of add_pantry_item is unaffected', async () => {
  const b = bridge();
  const r1 = 'eggs-to-counter-01';
  ok(await b.raw('update_pantry_item', { requestId: r1, expectedRevision: 5, ingredientId: 'eggs-1', storage: 'counter' }));
  ok(await b.raw('undo_request', { requestId: r1, undoRequestId: 'undo-eggs-ctr-0001', expectedRevision: 6 }));
  assert.deepEqual(stored(b, 'eggs-1'), Object.assign({}, EGGS, { updatedAt: CLOCK_ISO }));
  // A printed-date correction on an ok item.
  const r2 = 'sauce-printed-0001';
  ok(await b.raw('update_pantry_item', { requestId: r2, expectedRevision: 7, ingredientId: 'sauce-1', printedDate: '2027-05-01' }));
  ok(await b.raw('undo_request', { requestId: r2, undoRequestId: 'undo-sauce-pr-0001', expectedRevision: 8 }));
  assert.deepEqual(stored(b, 'sauce-1'), Object.assign({}, SAUCE, { updatedAt: CLOCK_ISO }));
  // Same-day undo of a mistaken thaw: the thawed lot is within its limit, so it goes back.
  const r3 = 'thaw-same-day-0001';
  ok(await b.raw('update_pantry_item', { requestId: r3, expectedRevision: 9, ingredientId: 'chicken-1', storage: 'fridge', thawedToday: true, thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0 }));
  ok(await b.raw('undo_request', { requestId: r3, undoRequestId: 'undo-thaw-same-001', expectedRevision: 10 }));
  assert.deepEqual(stored(b, 'chicken-1'), Object.assign({}, FROZEN_CHICKEN, { updatedAt: CLOCK_ISO }));
  // Undo of an add (a removal) a week later, even of raw poultry now past its limit.
  const b2 = bridge();
  b2.deps.now = () => CLOCK_MS - 7 * DAY_MS;
  const r4 = 'add-chicken-old-01';
  ok(await b2.raw('add_pantry_item', { requestId: r4, expectedRevision: 5, name: 'Chicken Breast', storage: 'fridge', boughtDate: '2026-11-20' }));
  b2.deps.now = () => CLOCK_MS;
  const removed = ok(await b2.raw('undo_request', { requestId: r4, undoRequestId: 'undo-add-old-00001', expectedRevision: 6 }));
  assert.equal(removed.removed.length, 1);
});

test('MF2: a frozen prepared lot whose raw life is over 90 days still needs the thaw day and gets the fridge life', async () => {
  for (const name of ['Rice', 'Peanut Butter', 'Pasta']) {
    const b = bridge();
    ok(await b.call('add_pantry_item', { name, prepared: true, storage: 'freezer' }), name);
    assert.equal(stored(b, NEW_ID).shelfLifeDays, READY.defaultFreezerLife, name);
    await refused(b, b.call('update_pantry_item', { ingredientId: NEW_ID, storage: 'fridge' }), 'needs_thaw_date');
    const thawed = ok(await b.call('update_pantry_item', { ingredientId: NEW_ID, storage: 'fridge', thawedToday: true }), name);
    assert.equal(stored(b, NEW_ID).shelfLifeDays, READY.defaultFridgeLife, name + ': capped at the ready-food fridge life');
    assert.ok(thawed.item.safety.daysLeft <= READY.defaultFridgeLife, name);
  }
});

test('MF2: a printed-date lot leaving the freezer for the fridge needs the thaw day, then is refused (never invented or cleared)', async () => {
  const b = bridge();
  ok(await b.call('add_pantry_item', { name: 'Chopped onions', foodType: 'produce', prepared: true, storage: 'freezer', printedDate: '2027-02-27' }));
  await refused(b, b.call('update_pantry_item', { ingredientId: NEW_ID, storage: 'fridge' }), 'needs_thaw_date');
  const why = await refused(b, b.call('update_pantry_item', { ingredientId: NEW_ID, storage: 'fridge', thawedToday: true }), 'frozen_printed_date');
  assert.match(why, /check the item in the app/);
  assert.equal(stored(b, NEW_ID).expiryDate, '2027-02-27');
  assert.equal(stored(b, NEW_ID).storage, 'freezer');
});

test('SF1: a printed date on one side only is unknown, not different: ambiguous, offering only confirmNewLot', async () => {
  const milk = { id: 'milk-2', name: 'Milk', quantity: 1, unit: 'L', category: 'Dairy', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 7, dateMode: 'expiry', expiryDate: '2026-12-05' };
  const b = bridge(seedWith(milk));
  const why = await refused(b, b.call('add_pantry_item', { name: 'Milk', storage: 'fridge' }), 'ambiguous');
  assert.match(why, /"milk-2"/);
  assert.match(why, /confirmNewLot: true/);
  assert.doesNotMatch(why, /add_stock with/);
  // Two different printed dates, both present: a new lot without asking.
  ok(await b.call('add_pantry_item', { name: 'Milk', storage: 'fridge', printedDate: '2026-12-09' }));
});

test('SF2: a raw meat, poultry or fish name the ingredient list does not know is stored as Protein with the shared limit', async () => {
  const names = ['Chicken wings', 'Steak', 'Turkey', 'Sausages', 'Lamb chops', 'Chicken liver', 'Rib eye', 'Spare ribs', 'Scallops',
    'Fish fillet', 'Pork mince', 'Chicken sausage'];
  for (const name of names) {
    assert.ok(FoodSafety.pantryFridgeSafety({ name, category: 'Protein', storage: 'fridge', purchaseDate: TODAY }, TODAY), name + ': shared limit');
    const b = bridge();
    await assertNeedsSafetyType(b, name);
    await refused(b, b.call('add_pantry_item', Object.assign({ name }, typed(name))), 'needs_storage');
    await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'counter', boughtDate: TODAY }, typed(name))), 'unsafe_storage');
    await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'fridge' }, typed(name))), 'needs_bought_date');
    const added = ok(await b.call('add_pantry_item', Object.assign({ name, storage: 'fridge', boughtDate: TODAY }, typed(name))), name);
    if (!isKnownName(name)) assert.equal(stored(b, NEW_ID).category, 'Protein', name);
    assert.ok(added.item.safety.daysLeft <= 3, name + ': fridge limit applied, not the 7-day default');
    const yesterday = bridge();
    const late = ok(await yesterday.call('add_pantry_item', Object.assign({ name, storage: 'fridge', boughtDate: '2026-11-26' }, typed(name))), name);
    assert.ok(late.item.safety.daysLeft <= 2, name);
  }
  // "Pork mince" is ground meat: the 2-day limit, not raw-meat's 3 days (the name tightens the type).
  const b = bridge();
  const mince = ok(await b.call('add_pantry_item', { name: 'Pork mince', foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY }));
  assert.equal(mince.item.safety.daysLeft, 2);
  // A name with no shared limit even as Protein: before D-093 refused in the fridge (unrecognized_food);
  // now its declared type gives it a fridge limit, and the name tightens raw-meat to 2 days (raw sausage).
  await assertNeedsSafetyType(b, 'Bratwurst');
  const brat = ok(await b.call('add_pantry_item', { name: 'Bratwurst', foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY }));
  assert.equal(brat.item.safety.daysLeft, 2);
});

test('SF3: more meat and fish words need storage, are never on the counter, and are stored as Protein; non-meat foods pass', async () => {
  const names = ['Meatballs', 'Patties', 'Burger patties', 'Bratwurst', 'Cod', 'Mackerel', 'Sliced ham', 'Ham', 'Salmon', 'Tilapia',
    'Bangus', 'Galunggong', 'Tuna steak', 'Trout fillet', 'Lapu-lapu'];
  for (const name of names) {
    const b = bridge();
    await assertNeedsSafetyType(b, name);
    await refused(b, b.call('add_pantry_item', Object.assign({ name }, typed(name))), 'needs_storage');
    await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'counter', boughtDate: TODAY }, typed(name))), 'unsafe_storage');
    await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'freezer' }, typed(name))), 'needs_bought_date');
    ok(await b.call('add_pantry_item', Object.assign({ name, storage: 'freezer', boughtDate: TODAY }, typed(name))), name);
    assert.equal(stored(b, NEW_ID).category, 'Protein', name);
  }
  for (const name of ['Goat cheese', 'Steak sauce', 'Oyster mushrooms', 'Hamburger buns', 'Fish balls', 'Tuna mayo', 'Chicken stock',
    'Beef broth', 'Veggie burger patties']) {
    assert.notEqual((await assertTakesNonSafetyType(name)).category, 'Protein', name);
  }
});

test('MF1: undo never puts raw protein back on the counter, nor an unplaceable meat name back into the fridge', async () => {
  const counter = { id: 'ctr-chicken-1', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', storage: 'counter', purchaseDate: TODAY, shelfLifeDays: 2 };
  const b = bridge(seedWith(counter));
  const r1 = 'ctr-to-fridge-0001';
  ok(await b.raw('update_pantry_item', { requestId: r1, expectedRevision: 5, ingredientId: 'ctr-chicken-1', storage: 'fridge' }));
  const why = await undoRefused(b, r1, 'undo-ctr-fridge-01', 6);
  assert.match(why, /on the counter/);

  // A legacy lot (category '') whose meat name has no shared fridge limit, frozen from chat.
  const legacy = { id: 'venison-3', name: 'Venison Steak', quantity: 1, unit: 'kg', category: '', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 7 };
  const b2 = bridge(seedWith(legacy));
  const r2 = 'venison-freeze-001';
  ok(await b2.raw('update_pantry_item', { requestId: r2, expectedRevision: 5, ingredientId: 'venison-3', storage: 'freezer' }));
  const why2 = await undoRefused(b2, r2, 'undo-venison-0001', 6);
  assert.match(why2, /no shared fridge safety limit/);
});

// ── STRICT review 3 ─────────────────────────────────────────────────────────────────────────

// A refusal by update_pantry_item with an explicit requestId: zero writes and the requestId unspent.
async function updateRefused(b, args, code) {
  const requestId = nextId('r3-refused');
  const why = await refused(b, b.raw('update_pantry_item', Object.assign({ requestId, expectedRevision: b.fake.store.fields.version }, args)), code);
  assert.equal(b.fake.requests.has(requestId), false, code + ': requestId unspent');
  assert.match(why, /check the item in the app/, code + ': tells chat to have the user check the app');
  return why;
}

const PASSED_BREAST = { id: 'passed-breast-1', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'fridge', purchaseDate: '2026-11-26', shelfLifeDays: 2, dateMode: 'expiry', expiryDate: '2026-11-25', updatedAt: '2026-11-26T00:00:00.000Z' };
const PASSED_THIGH = Object.assign({}, PASSED_BREAST, { id: 'passed-thigh-1', name: 'Chicken Thigh' });

test('MF-A: a passed use-by on raw protein is never cleared, moved later, made a best-before, or frozen', async () => {
  const b = bridge(seedWith(PASSED_BREAST, PASSED_THIGH));
  assert.equal((await inventoryItem(b, 'passed-breast-1')).safety.usable, false, 'fixture: the use-by has passed');
  await updateRefused(b, { ingredientId: 'passed-breast-1', printedDate: null }, 'unsafe_printed_date');
  await updateRefused(b, { ingredientId: 'passed-breast-1', printedDate: '2026-12-20' }, 'unsafe_printed_date');
  await updateRefused(b, { ingredientId: 'passed-breast-1', printedDateKind: 'best-before' }, 'unsafe_printed_date');
  // TASK-103 (D-094, changed code): an expired lot is expired_cannot_freeze (was not_usable).
  const why = await updateRefused(b, { ingredientId: 'passed-thigh-1', storage: 'freezer' }, 'expired_cannot_freeze');
  assert.match(why, /Use-by date passed/);
  assert.equal(stored(b, 'passed-breast-1').expiryDate, '2026-11-25');
  assert.equal(stored(b, 'passed-thigh-1').storage, 'fridge');
});

test('MF-A: a printed date on in-date raw protein can move earlier, or later within its fridge limit, but not past it', async () => {
  // Bought today: the 2-day poultry limit ends 2026-11-29.
  const lot = { id: 'fresh-breast-1', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 2, dateMode: 'expiry', expiryDate: '2026-11-28' };
  const b = bridge(seedWith(lot));
  await updateRefused(b, { ingredientId: 'fresh-breast-1', printedDate: '2026-11-30' }, 'unsafe_printed_date');
  ok(await b.call('update_pantry_item', { ingredientId: 'fresh-breast-1', printedDate: '2026-11-27' }), 'earlier');
  assert.equal(stored(b, 'fresh-breast-1').expiryDate, '2026-11-27');
  const later = ok(await b.call('update_pantry_item', { ingredientId: 'fresh-breast-1', printedDate: '2026-11-29' }), 'later within the limit');
  assert.equal(later.item.safety.usable, true);
  ok(await b.call('update_pantry_item', { ingredientId: 'fresh-breast-1', printedDateKind: 'best-before' }), 'best-before within the limit');
  ok(await b.call('update_pantry_item', { ingredientId: 'fresh-breast-1', printedDate: null }), 'cleared: the fridge limit governs');
  assert.equal((await inventoryItem(b, 'fresh-breast-1')).safety.daysLeft, 2);

  // In the freezer the read has no fridge limit, so a printed date on old raw protein never moves later; nor is it
  // cleared (review 4 SF: clear-then-thaw would get around frozen_printed_date).
  const frozen = Object.assign({}, FROZEN_CHICKEN, { id: 'frozen-printed-1', dateMode: 'expiry', expiryDate: '2027-01-01' });
  const b2 = bridge(seedWith(frozen));
  await updateRefused(b2, { ingredientId: 'frozen-printed-1', printedDate: '2027-02-01' }, 'unsafe_printed_date');
  await updateRefused(b2, { ingredientId: 'frozen-printed-1', printedDate: null }, 'frozen_printed_date');
  assert.equal(stored(b2, 'frozen-printed-1').expiryDate, '2027-01-01');
});

test('MF-A: an edit that would make a lot that is not usable, or carries a warning, read usable or clean is refused (shared with undo)', async () => {
  // Not a fridge-safety lot: a soy sauce past its best-before (check) never loses the warning by a later or cleared printed date.
  const old = Object.assign({}, SAUCE, { id: 'old-sauce-1', expiryDate: '2026-11-01' });
  const b = bridge(seedWith(old));
  assert.equal((await inventoryItem(b, 'old-sauce-1')).safety.status, 'check');
  await updateRefused(b, { ingredientId: 'old-sauce-1', printedDate: '2027-06-01' }, 'unsafe_edit');
  await updateRefused(b, { ingredientId: 'old-sauce-1', printedDate: null }, 'unsafe_edit');
  // An in-date lot still takes the same change.
  ok(await b.call('update_pantry_item', { ingredientId: 'sauce-1', printedDate: '2027-07-01' }), 'in-date sauce');
  // A lot whose storage is not recorded (unknown, not usable) is not given a storage together with a date from chat,
  // nor placed where it would read past its estimate (review 4 SF narrows the storage-only case, see below).
  const mystery = { id: 'mystery-1', name: 'Mystery Relish', quantity: 1, unit: '', category: '', purchaseDate: '2026-11-07', shelfLifeDays: 7, updatedAt: '2026-11-07T00:00:00.000Z' };
  const b3 = bridge(seedWith(mystery));
  assert.equal((await inventoryItem(b3, 'mystery-1')).safety.status, 'unknown', 'fixture: storage not recorded');
  await updateRefused(b3, { ingredientId: 'mystery-1', storage: 'counter' }, 'unsafe_edit');
  await updateRefused(b3, { ingredientId: 'mystery-1', storage: 'fridge' }, 'unsafe_edit');
  await updateRefused(b3, { ingredientId: 'mystery-1', storage: 'fridge', printedDate: '2027-01-01' }, 'unsafe_edit');
  assert.equal(Object.hasOwn(stored(b3, 'mystery-1'), 'storage'), false, 'storage still unset');
  // A frozen lot past only its quality estimate still thaws onto a fresh fridge clock.
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'chicken-1', storage: 'fridge', thawedToday: true, thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0 }), 'thaw');
  assert.equal(thawed.item.safety.usable, true);
});

test('MF-B: a frozen prepared lot keeps its 90-day signature through a printed date, so clearing it then thawing needs the thaw day', async () => {
  const b = bridge();
  ok(await b.call('add_pantry_item', { name: 'Minced garlic', foodType: 'produce', storage: 'freezer', prepared: true, printedDate: '2027-03-01' }));
  assert.equal(stored(b, NEW_ID).shelfLifeDays, READY.defaultFreezerLife);
  ok(await b.call('update_pantry_item', { ingredientId: NEW_ID, printedDate: null }), 'clear the printed date');
  const requestId = nextId('r3-thaw');
  const why = await refused(b, b.raw('update_pantry_item', { requestId, expectedRevision: b.fake.store.fields.version, ingredientId: NEW_ID, storage: 'fridge' }), 'needs_thaw_date');
  assert.equal(b.fake.requests.has(requestId), false, 'requestId unspent');
  assert.match(why, /freezer shelf life/);
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: NEW_ID, storage: 'fridge', thawedToday: true }), 'thaw');
  const raw = FoodSafety.INGREDIENT_DB.find((i) => i.name.toLowerCase() === 'minced garlic');
  const rawLife = raw && raw.shelfLifeDays != null ? raw.shelfLifeDays : FoodSafety.categoryShelfLife(stored(b, NEW_ID).category);
  assert.equal(stored(b, NEW_ID).shelfLifeDays, Math.min(READY.defaultFridgeLife, rawLife));
  assert.equal(stored(b, NEW_ID).purchaseDate, TODAY);
  assert.ok(thawed.item.safety.daysLeft <= READY.defaultFridgeLife);
});

test('SF-2: tocino, tapa, pata, gizzards, oxtail, rabbit, quail, eel and herring follow the name-only raw meat and fish rules', async () => {
  for (const name of ['Tocino', 'Beef tapa', 'Pata', 'Gizzards', 'Gizzard', 'Oxtail', 'Rabbit', 'Quail', 'Eel', 'Smoked herring']) {
    const b = bridge();
    await assertNeedsSafetyType(b, name);
    await refused(b, b.call('add_pantry_item', Object.assign({ name }, typed(name))), 'needs_storage');
    await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'counter', boughtDate: TODAY }, typed(name))), 'unsafe_storage');
    const why = await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'freezer' }, typed(name))), 'needs_bought_date');
    assert.match(why, /has a fridge safety limit \(raw meat, poultry, fish or a cooked leftover\)/);
    // D-093: the declared type gives a fridge limit even where the shared rules have none (before:
    // unrecognized_food), and the name can only tighten it.
    const fridge = ok(await b.call('add_pantry_item', Object.assign({ name, storage: 'fridge', boughtDate: TODAY }, typed(name))), name);
    assert.ok(fridge.item.safety.daysLeft <= 3, name);
    ok(await b.call('add_pantry_item', Object.assign({ name, storage: 'freezer', boughtDate: TODAY }, typed(name))), name);
    assert.equal(stored(b, NEW_ID).category, 'Protein', name);
  }
  for (const name of ['Goat cheese', 'Steak sauce', 'Oyster mushrooms', 'Hamburger buns', 'Fish balls', 'Tuna mayo', 'Chicken stock',
    'Beef broth', 'Veggie burger patties', 'Vegan tocino', 'Meatless tapa', 'Eel sauce', 'Quail eggs']) {
    assert.notEqual((await assertTakesNonSafetyType(name)).category, 'Protein', name);
  }
  // Sardines and anchovies are left out of the name-only words: commonly canned and kept on the counter.
  for (const name of ['Sardines', 'Anchovies', 'Canned sardines']) {
    await assertTakesNonSafetyType(name, 'counter', 'pantry');
  }
});

test('MF-A: unsafeRestoreReason shares the rules: no freezing a lot that is not usable, no restore that reads safer', () => {
  const thigh = structuredClone(PASSED_THIGH);
  assert.match(pantryItems.unsafeRestoreReason(thigh, Object.assign({}, thigh, { storage: 'freezer' }), TODAY), /not safe to use as it is now.*into the freezer/);
  assert.match(pantryItems.unsafeRestoreReason(thigh, Object.assign({}, thigh, { expiryDate: '2026-11-28' }), TODAY), /would make it read as usable/);
  const fresh = Object.assign({}, thigh, { expiryDate: '2026-11-28' });
  assert.equal(pantryItems.unsafeRestoreReason(fresh, Object.assign({}, fresh, { expiryDate: '2026-11-27' }), TODAY), null, 'a stricter restore is safe');
});

// ── STRICT review 4 ─────────────────────────────────────────────────────────────────────────

const T_MINUS = (days) => new Date(Date.parse(TODAY + 'T00:00:00Z') - days * DAY_MS).toISOString().slice(0, 10);

// Raw protein by name: stated storage and bought date, never the counter, and the fridge only within its limit
// (or not at all when the shared rules give the name no fridge limit to read it by).
// D-093: with no type (needs_food_type) or a non-safety type (food_type_conflict) it is refused; with
// raw-meat (3 days) the name's own limit still applies when it is stricter.
async function assertRawProteinByName(name, limitDays) {
  const b = bridge();
  await assertNeedsSafetyType(b, name);
  const t = typed(name);
  await refused(b, b.call('add_pantry_item', Object.assign({ name }, t)), 'needs_storage');
  await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'counter', boughtDate: TODAY }, t)), 'unsafe_storage');
  await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'freezer' }, t)), 'needs_bought_date');
  await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'fridge' }, t)), 'needs_bought_date');
  await refused(b, b.call('add_pantry_item', Object.assign({ name, storage: 'fridge', boughtDate: T_MINUS(limitDays + 1) }, t)), 'past_safety_limit');
  const fresh = ok(await b.call('add_pantry_item', Object.assign({ name, storage: 'fridge', boughtDate: TODAY }, t)), name);
  assert.equal(fresh.item.safety.daysLeft, limitDays, name + ': fridge limit applied');
  assert.equal(stored(b, NEW_ID).category, 'Protein', name);
  assert.equal(stored(b, NEW_ID).shelfLifeDays <= limitDays, true, name);
}

test('R4 MF-1: raw meat named with a sauce or seasoning word is still raw protein', async () => {
  const cases = [['Chicken wings in BBQ sauce', 2], ['Pork chops with rub', 3], ['Chicken thighs in marinade', 2],
    ['Beef strips in oyster sauce', 3], ['Salmon fillet with butter', 2], ['Pork belly with seasoning', 3],
    ['Chicken in black bean sauce', 2], ['Pork chops, rub', 3], ['Chicken & gravy', 2], ['Beef and broth', 3]];
  for (const [name, days] of cases) await assertRawProteinByName(name, days);
  // A false friend that IS the food still clears it, alone or joined to another non-meat food.
  for (const name of ['Goat cheese', 'Steak sauce', 'Oyster mushrooms', 'Hamburger buns', 'Fish balls', 'Tuna mayo', 'Chicken stock',
    'Beef broth', 'Veggie burger patties', 'Vegan tocino', 'Meatless tapa', 'Eel sauce', 'Quail eggs', 'Fish balls in sauce',
    'Goat cheese and crackers', 'Canned tuna in oil', 'Black bean sauce', 'Bread and butter pickles']) {
    assert.notEqual((await assertTakesNonSafetyType(name)).category, 'Protein', name);
  }
});

test('R4 SF: mutton, goose, venison, crayfish, crawfish, carabao and pheasant are raw protein by name; no non-meat regressions', async () => {
  for (const [name, days] of [['Mutton', 3], ['Goose', 2], ['Venison', 3], ['Crayfish', 2], ['Crawfish', 2], ['Carabao meat', 3],
    ['Pheasant', 2], ['Goose breast', 2], ['Venison steak', 3]]) {
    await assertRawProteinByName(name, days);
  }
  for (const name of ['Gooseberries', 'Gooseberry jam', 'Mutton curry paste', 'Crayfish sauce']) {
    assert.notEqual((await assertTakesNonSafetyType(name)).category, 'Protein', name);
  }
});

test('R4 MF-2: minced meat keeps the stricter 2-day limit where the shared rule says 3 (add, freeze, thaw, undo)', async () => {
  for (const name of ['Pork mince', 'Beef patties', 'Lamb mince']) {
    assert.equal(FoodSafety.pantryFridgeSafety({ name, category: 'Protein', storage: 'fridge', purchaseDate: TODAY }, TODAY).limitDays, 3,
      name + ': fixture, the shared rule says 3 days');
    const b = bridge();
    const why = await refused(b, b.call('add_pantry_item', { name, foodType: 'raw-meat', storage: 'fridge', boughtDate: T_MINUS(3) }), 'past_safety_limit');
    assert.match(why, /2-day fridge safety limit \(ground\)/, name);
    const last = ok(await b.call('add_pantry_item', { name, foodType: 'raw-meat', storage: 'fridge', boughtDate: T_MINUS(2) }), name + ': last day');
    assert.equal(last.item.safety.daysLeft, 0, name);
    assert.equal(stored(b, NEW_ID).shelfLifeDays, 2, name);

    // An app-recorded fridge lot bought 3 days ago (the app's 3-day Protein default) is not frozen: a later thaw
    // would give it a fresh, usable fridge clock.
    const lot = { id: 'mince-1', name, quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: T_MINUS(3), shelfLifeDays: 3 };
    const b2 = bridge(seedWith(lot));
    const freeze = await updateRefused(b2, { ingredientId: 'mince-1', storage: 'freezer' }, 'expired_cannot_freeze');
    assert.match(freeze, /2-day fridge safety limit/);
    // Nor kept in the fridge reading usable by another edit (the shared read says "use today").
    assert.equal(FoodSafety.pantryLotAvailable(lot, TODAY), true, name + ': fixture, the shared rules alone call it usable');
    // Review 5 MF-C: the bridge read applies the stricter 2-day clock too.
    const readNow = (await inventoryItem(b2, 'mince-1')).safety;
    assert.equal(readNow.usable, false, name + ': the bridge read');
    assert.equal(readNow.reason, 'past-safety-limit', name);
    await updateRefused(b2, { ingredientId: 'mince-1', printedDate: TODAY }, 'past_safety_limit');
    // A correction the shared read already shows as expired is still made (it reads stricter).
    const earlier = ok(await b2.call('update_pantry_item', { ingredientId: 'mince-1', boughtDate: T_MINUS(4) }), name + ': earlier');
    assert.equal(earlier.item.safety.usable, false);
    assert.equal(stored(b2, 'mince-1').storage, 'fridge');

    // A frozen lot thawed 3 days ago is past the 2-day limit: refused. Thawed today: a fresh clock capped at 2 days.
    const frozen = Object.assign({}, lot, { id: 'mince-2', storage: 'freezer', purchaseDate: '2026-10-01' });
    const b3 = bridge(seedWith(frozen));
    // TASK-103 (changed): the thaw day is thawedOn (a boughtDate is bought_date_not_thaw).
    await updateRefused(b3, { ingredientId: 'mince-2', storage: 'fridge', boughtDate: T_MINUS(3) }, 'bought_date_not_thaw');
    await updateRefused(b3, { ingredientId: 'mince-2', storage: 'fridge', thawedOn: T_MINUS(3), thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0 }, 'past_safety_limit');
    const thawed = ok(await b3.call('update_pantry_item', { ingredientId: 'mince-2', storage: 'fridge', thawedToday: true, thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0 }), name + ': thaw');
    assert.equal(stored(b3, 'mince-2').shelfLifeDays, 2, name + ': thaw cap is the 2-day limit');
    assert.ok(thawed.item.safety.daysLeft <= 2, name);
    b3.deps.now = () => CLOCK_MS + 3 * DAY_MS;
    assert.notEqual((await inventoryItem(b3, 'mince-2')).safety.status, 'ok', name + ': 3 days after the thaw it carries a warning');

    // Freeze on its last fridge day, then undo the next day: refused (the restored fridge lot is past 2 days).
    const fresh = Object.assign({}, lot, { id: 'mince-3', purchaseDate: T_MINUS(3) });
    const b4 = bridge(seedWith(fresh));
    b4.deps.now = () => CLOCK_MS - DAY_MS;
    const r1 = nextId('r4-freeze');
    ok(await b4.raw('update_pantry_item', { requestId: r1, expectedRevision: 5, ingredientId: 'mince-3', storage: 'freezer' }), name + ': freeze in time');
    b4.deps.now = () => CLOCK_MS;
    const undo = await undoRefused(b4, r1, nextId('r4-undo-frz'), 6);
    assert.match(undo, /2-day fridge safety limit/);
  }
});

test('R4 MF-3: a lot that is not usable never becomes usable, even when it keeps a warning (readsSaferThan usable clause)', async () => {
  // Use-by passed yesterday (expired, not usable); without the printed date it would read past its estimate (check, usable).
  const yogurt = { id: 'yogurt-1', name: 'Yogurt', quantity: 1, unit: 'cup', category: 'Dairy', staple: false, storage: 'fridge',
    purchaseDate: T_MINUS(20), shelfLifeDays: 14, dateMode: 'expiry', expiryDate: T_MINUS(1), updatedAt: '2026-11-07T00:00:00.000Z' };
  const b = bridge(seedWith(yogurt));
  const read = (await inventoryItem(b, 'yogurt-1')).safety;
  assert.equal(read.status, 'expired', 'fixture: use-by passed');
  assert.equal(read.usable, false);
  assert.equal(pantryItems.readBackItem(Object.assign({}, yogurt, { dateMode: undefined, expiryDate: undefined }), TODAY).safety.usable, true,
    'fixture: the cleared lot would read usable (past its estimate)');
  await updateRefused(b, { ingredientId: 'yogurt-1', printedDate: null }, 'unsafe_edit');
  await updateRefused(b, { ingredientId: 'yogurt-1', printedDateKind: 'best-before' }, 'unsafe_edit');
  assert.deepEqual(stored(b, 'yogurt-1'), yogurt);

  // Undo: a frozen chicken past its quality estimate (check, usable) given a passed use-by (expired) is not undone.
  const b2 = bridge();
  assert.equal((await inventoryItem(b2, 'chicken-1')).safety.usable, true, 'fixture: frozen, past only its estimate');
  const r1 = nextId('r4-mf3');
  const dated = ok(await b2.raw('update_pantry_item', { requestId: r1, expectedRevision: 5, ingredientId: 'chicken-1', printedDate: T_MINUS(1) }));
  assert.equal(dated.item.safety.usable, false);
  const why = await undoRefused(b2, r1, nextId('r4-mf3-undo'), 6);
  assert.match(why, /would make it read as usable/);
  assert.equal(stored(b2, 'chicken-1').expiryDate, T_MINUS(1));
});

test('R4 SF: a frozen safety lot\'s printed date is not cleared, so clear-then-thaw cannot get around frozen_printed_date', async () => {
  const frozen = Object.assign({}, FROZEN_CHICKEN, { id: 'frozen-dated-1', purchaseDate: T_MINUS(1), dateMode: 'expiry', expiryDate: '2027-01-01' });
  const b = bridge(seedWith(frozen));
  await updateRefused(b, { ingredientId: 'frozen-dated-1', printedDate: null }, 'frozen_printed_date');
  await updateRefused(b, { ingredientId: 'frozen-dated-1', storage: 'fridge', thawedToday: true, thawMethod: 'fridge' }, 'frozen_printed_date');
  assert.deepEqual(stored(b, 'frozen-dated-1'), frozen);
  // A non-safety frozen prepared lot may still clear its printed date (MF-B); its 90-day signature keeps the thaw rule.
  ok(await b.call('add_pantry_item', { name: 'Minced garlic', foodType: 'produce', storage: 'freezer', prepared: true, printedDate: '2027-03-01' }));
  ok(await b.call('update_pantry_item', { ingredientId: NEW_ID, printedDate: null }), 'prepared clear');
});

test('R4 SF: a storage-only change places a lot whose only warning is its unknown storage; every destination stays guarded', async () => {
  // Raw protein with no recorded storage (the shared rules give "Chicken wings" none).
  const wings = (id, extra) => Object.assign({ id, name: 'Chicken wings', quantity: 1, unit: 'kg', category: 'Protein', purchaseDate: TODAY, shelfLifeDays: 2 }, extra);
  const b = bridge(seedWith(wings('w-fridge'), wings('w-freezer'), wings('w-counter'), wings('w-old', { purchaseDate: T_MINUS(5) }),
    wings('w-nodate', { purchaseDate: undefined }), wings('w-useby', { dateMode: 'expiry', expiryDate: T_MINUS(1) })));
  assert.equal((await inventoryItem(b, 'w-fridge')).safety.reason, 'unknown-storage', 'fixture');
  await updateRefused(b, { ingredientId: 'w-counter', storage: 'counter' }, 'unsafe_storage');
  await updateRefused(b, { ingredientId: 'w-counter', storage: 'counter', foodType: 'raw-poultry' }, 'unsafe_storage');
  // D-093: "Chicken wings" is not in the ingredient list, so with no stored foodType the storage-only
  // exception does not place it (unsafe_edit, requestId unspent); with the type in the same call it does.
  await updateRefused(b, { ingredientId: 'w-fridge', storage: 'fridge' }, 'unsafe_edit');
  await updateRefused(b, { ingredientId: 'w-freezer', storage: 'freezer' }, 'unsafe_edit');
  const fridge = ok(await b.call('update_pantry_item', { ingredientId: 'w-fridge', storage: 'fridge', foodType: 'raw-poultry' }), 'fridge');
  assert.equal(fridge.item.safety.usable, true);
  assert.ok(fridge.item.safety.daysLeft <= 2, 'the fridge clock applies');
  assert.equal(stored(b, 'w-fridge').foodType, 'raw-poultry');
  const freezer = ok(await b.call('update_pantry_item', { ingredientId: 'w-freezer', storage: 'freezer', foodType: 'raw-poultry' }), 'freezer');
  assert.equal(freezer.item.storage, 'freezer');
  // A lot that already carries its foodType is placed by storage alone.
  const b0 = bridge(seedWith(wings('w-typed', { foodType: 'raw-poultry' })));
  ok(await b0.call('update_pantry_item', { ingredientId: 'w-typed', storage: 'freezer' }), 'stored foodType: placed');
  // TASK-103 (D-094, changed codes): expired lots are expired_cannot_freeze (was past_safety_limit / not_usable).
  await updateRefused(b, { ingredientId: 'w-old', storage: 'freezer' }, 'expired_cannot_freeze');
  await updateRefused(b, { ingredientId: 'w-nodate', storage: 'freezer' }, 'unknown_bought_date');
  await updateRefused(b, { ingredientId: 'w-nodate', storage: 'counter' }, 'unsafe_storage');
  await updateRefused(b, { ingredientId: 'w-useby', storage: 'freezer' }, 'expired_cannot_freeze');
  // Into the fridge the full fridge clock reads it: past its limit or with no bought date it is recorded, but expired.
  const old = ok(await b.call('update_pantry_item', { ingredientId: 'w-old', storage: 'fridge' }), 'old into fridge');
  assert.equal(old.item.safety.reason, 'past-safety-limit');
  assert.equal(old.item.safety.usable, false);
  const nodate = ok(await b.call('update_pantry_item', { ingredientId: 'w-nodate', storage: 'fridge' }), 'no date into fridge');
  assert.equal(nodate.item.safety.reason, 'no-bought-date');
  assert.equal(nodate.item.safety.usable, false);
  // Storage with a date in the same call is not storage-only: still refused.
  const b1 = bridge(seedWith(wings('w-dated')));
  await updateRefused(b1, { ingredientId: 'w-dated', storage: 'fridge', printedDate: TODAY }, 'unsafe_edit');
  // A name with no shared fridge limit is still not placed in the fridge.
  const b2 = bridge(seedWith(wings('cod-1', { name: 'Cod fillet' })));
  await updateRefused(b2, { ingredientId: 'cod-1', storage: 'fridge' }, 'unrecognized_food');
  // Minced meat placed in the fridge on day 3 is past its 2-day limit.
  const b3 = bridge(seedWith(wings('mince-u', { name: 'Pork mince', purchaseDate: T_MINUS(3), shelfLifeDays: 3 })));
  await updateRefused(b3, { ingredientId: 'mince-u', storage: 'fridge' }, 'past_safety_limit');

  // Not a safety lot: placed on the counter, in the fridge or in the freezer when that read is clean; a lot also past its
  // estimate stays refused (its other warning would be hidden).
  // D-093: only with a stored foodType (an unknown name with no type is never placed).
  const relish = (id, bought, extra) => Object.assign({ id, name: 'Mystery Relish', quantity: 1, unit: '', category: '', purchaseDate: bought, shelfLifeDays: 7, foodType: 'condiment' }, extra);
  const b4 = bridge(seedWith(relish('rel-c', T_MINUS(2)), relish('rel-f', T_MINUS(2)), relish('rel-z', T_MINUS(2)), relish('rel-old', T_MINUS(20)),
    relish('rel-untyped', T_MINUS(2), { foodType: undefined })));
  for (const [id, storage] of [['rel-c', 'counter'], ['rel-f', 'fridge'], ['rel-z', 'freezer']]) {
    const placed = ok(await b4.call('update_pantry_item', { ingredientId: id, storage }), storage);
    assert.equal(placed.item.storage, storage);
    assert.equal(placed.item.safety.usable, true);
  }
  for (const storage of ['counter', 'fridge', 'freezer']) await updateRefused(b4, { ingredientId: 'rel-old', storage }, 'unsafe_edit');
  for (const storage of ['counter', 'fridge', 'freezer']) await updateRefused(b4, { ingredientId: 'rel-untyped', storage }, 'unsafe_edit');
  const typedNow = ok(await b4.call('update_pantry_item', { ingredientId: 'rel-untyped', storage: 'counter', foodType: 'condiment' }), 'typed in the same call');
  assert.equal(typedNow.item.safety.usable, true);
  // A known name needs no foodType to be placed ("Eggs" with no storage).
  const bEggs = bridge(seedWith({ id: 'eggs-u', name: 'Eggs', quantity: 6, unit: 'pieces', category: 'Protein', staple: false, purchaseDate: TODAY, shelfLifeDays: 35, storage: '' }));
  ok(await bEggs.call('update_pantry_item', { ingredientId: 'eggs-u', storage: 'fridge' }), 'known name placed');
});

// ── STRICT review 5 ─────────────────────────────────────────────────────────────────────────

// An add_pantry_item refusal with an explicit requestId: zero writes and the requestId unspent; the
// food-safety refusals also tell chat to have the user check the item in the app.
async function addRefused(b, args, code) {
  const requestId = nextId('r5-add-refused');
  const why = await refused(b, b.raw('add_pantry_item', Object.assign({ requestId, expectedRevision: b.fake.store.fields.version }, args)), code);
  assert.equal(b.fake.requests.has(requestId), false, code + ': requestId unspent');
  if (!/^needs_/.test(code)) assert.match(why, /check the item in the app/, code + ': tells chat to have the user check the app');
  return why;
}

const R5_BYPASS_FORMS = [
  ['Chicken wings w/ BBQ sauce', 2], ['Chicken wings + BBQ sauce', 2], ['Chicken wings/BBQ sauce', 2], ['Chicken wings - BBQ sauce', 2],
  ['Chicken wings; BBQ sauce', 2], ['Chicken wings (BBQ sauce)', 2], ['Chicken wings BBQ sauce', 2], ['BBQ sauce chicken wings', 2],
  ['Chicken wings on BBQ sauce', 2], ['Chicken wings plus marinade', 2], ['Pork chops w/ rub', 3], ['Salmon fillet w/ butter', 2],
  ['Pork belly + seasoning', 3], ['Beef strips (oyster sauce)', 3], ['Chicken thighs marinade', 2], ['Chicken n gravy', 2]
];

test('R5 MF-A: a meat word anywhere in an unknown name is raw protein, whatever joins it to a sauce or seasoning word', async () => {
  // D-093: none of these 16 forms is in the ingredient list, so each now needs a foodType first; a
  // non-safety type is a food_type_conflict (the word lists still read the meat word); with the safety
  // type the D3 refusals follow. Every refusal: zero writes, requestId unspent.
  for (const [name, days] of R5_BYPASS_FORMS) {
    const b = bridge();
    const foodType = name.toLowerCase().includes('chicken') ? 'raw-poultry' : (days === 2 ? 'raw-seafood' : 'raw-meat');
    for (const args of [{ storage: 'counter', boughtDate: TODAY }, { storage: 'freezer' }, { storage: 'fridge', boughtDate: TODAY }, {}]) {
      await addRefused(b, Object.assign({ name }, args), 'needs_food_type');
    }
    for (const other of ['produce', 'dairy', 'eggs', 'bread-grain', 'pantry', 'condiment']) {
      await addRefused(b, { name, foodType: other, storage: 'counter', boughtDate: TODAY }, 'food_type_conflict');
    }
    await addRefused(b, { name, foodType, storage: 'counter', boughtDate: TODAY }, 'unsafe_storage');
    await addRefused(b, { name, foodType, storage: 'freezer' }, 'needs_bought_date');
    await addRefused(b, { name, foodType, storage: 'fridge' }, 'needs_bought_date');
    await addRefused(b, { name, foodType }, 'needs_storage');
    await refused(b, b.call('add_pantry_item', { name, foodType, storage: 'fridge', boughtDate: T_MINUS(days + 1) }), 'past_safety_limit');
    const added = ok(await b.call('add_pantry_item', { name, foodType, storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(added.item.safety.daysLeft, days, name);
    assert.equal(added.item.foodType, foodType, name);
    await assertRawProteinByName(name, days);
  }
});

test('R5 MF-A: the same names through the storage-only exception (unknown storage -> counter or freezer) stay guarded', async () => {
  for (const [name, days] of R5_BYPASS_FORMS) {
    for (const category of ['Protein', '']) {
      const lot = (id, extra) => Object.assign({ id, name, quantity: 1, unit: 'kg', category, purchaseDate: TODAY, shelfLifeDays: 7 }, extra);
      const b = bridge(seedWith(lot('u-counter'), lot('u-nodate', { purchaseDate: undefined }), lot('u-old', { purchaseDate: T_MINUS(days + 1) })));
      await updateRefused(b, { ingredientId: 'u-counter', storage: 'counter' }, 'unsafe_storage');
      await updateRefused(b, { ingredientId: 'u-nodate', storage: 'counter' }, 'unsafe_storage');
      await updateRefused(b, { ingredientId: 'u-nodate', storage: 'freezer' }, 'unknown_bought_date');
      await updateRefused(b, { ingredientId: 'u-old', storage: 'freezer' }, 'expired_cannot_freeze'); // TASK-103: was past_safety_limit
    }
  }
});

test('R5 MF-A: false friends right after the meat word, veggie words right before it, fixed forms and canned packs still pass', async () => {
  for (const name of ['Steak sauce', 'Fish balls', 'Fish sauce', 'Chicken stock', 'Beef broth', 'Goat cheese', 'Oyster mushrooms', 'Oyster sauce',
    'Tuna mayo', 'Chicken-flavored ramen', 'Chicken flavored noodles', 'Hamburger buns', "Lamb's lettuce", 'Lamb’s lettuce', 'Hearts of palm',
    'Artichoke hearts', 'Quail eggs', 'Eel sauce', 'Gooseberries', 'Veggie burger patties', 'Vegan chicken nuggets', 'Plant-based ground beef',
    'Meatless meatballs', 'Vegetarian sausages', 'Shrimp paste', 'Beef bouillon cubes', 'Mutton curry paste', 'Dried Fish (Tuyo)', 'Dried squid',
    'Canned tuna', 'Tinned mackerel', 'Jarred anchovies', 'Canned mackerel in tomato sauce', 'Canned pork and beans', 'Canned Vienna sausage',
    'Canned liver spread']) {
    // D-093: a non-safety type is no conflict for these names.
    const record = await assertTakesNonSafetyType(name, 'counter', 'pantry');
    // A name INGREDIENT_DB knows ("Canned tuna") keeps its own category.
    if (!isKnownName(name)) assert.equal(record.category, 'Pantry', name);
  }
  // ...but only for the meat word they belong to.
  for (const [name, days] of [['Chicken wings with vegan dip', 2], ['Artichoke hearts with chicken', 2], ['Chicken wings with dried herbs', 2],
    ['Beef balls', 3], ['Beef steak sauce', 3], ['Pork rib, oyster sauce', 3], ['Fish sauce chicken', 2]]) {
    await assertRawProteinByName(name, days);
  }
});

test('R5 should-fix: accepted friction - preserved meat or fish named without canned/tinned/jarred is refused on the counter', async () => {
  for (const name of ['Mackerel in tomato sauce', 'Pork and beans', 'Vienna sausage', 'Liver spread']) {
    const b = bridge();
    await addRefused(b, { name, storage: 'counter', boughtDate: TODAY }, 'needs_food_type');
    await addRefused(b, { name, foodType: 'pantry', storage: 'counter', boughtDate: TODAY }, 'food_type_conflict');
    await addRefused(b, { name, foodType: 'cured-meat', storage: 'counter', boughtDate: TODAY }, 'unsafe_storage');
    // The workaround the README documents: say canned (or tinned, jarred) right before the meat word.
    ok(await b.call('add_pantry_item', { name: 'Canned ' + name.toLowerCase(), foodType: 'pantry', storage: 'counter' }), 'canned ' + name);
  }
  // D-093: an unrecognised fish needs its type; with raw-seafood it is recorded in the fridge (2 days).
  await addRefused(bridge(), { name: 'Cod fillet', storage: 'fridge', boughtDate: TODAY }, 'needs_food_type');
  ok(await bridge().call('add_pantry_item', { name: 'Cod fillet', foodType: 'raw-seafood', storage: 'fridge', boughtDate: TODAY }));
});

test('R5 MF-B: a new printed date never runs past the bridge fridge clock where the shared rule is null or looser', async () => {
  const wings = { id: 'bbq-1', name: 'Chicken wings in BBQ sauce', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge',
    purchaseDate: T_MINUS(1), shelfLifeDays: 7, updatedAt: '2026-11-26T00:00:00.000Z' };
  assert.equal(FoodSafety.pantryFridgeSafety(wings, TODAY), null, 'fixture: the shared rules give it no fridge limit');
  const T_PLUS = (days) => T_MINUS(-days);
  const b = bridge(seedWith(wings));
  for (const args of [{ printedDate: T_PLUS(30) }, { printedDate: T_PLUS(30), printedDateKind: 'best-before' }, { printedDate: T_PLUS(2) }]) {
    const why = await updateRefused(b, Object.assign({ ingredientId: 'bbq-1' }, args), 'unsafe_printed_date');
    assert.match(why, /2-day fridge limit/);
  }
  assert.deepEqual(stored(b, 'bbq-1'), wings, 'unchanged');
  // Within the bridge limit (1 day left) a printed date is still recorded.
  const within = ok(await b.call('update_pantry_item', { ingredientId: 'bbq-1', printedDate: T_PLUS(1) }), 'within the limit');
  assert.equal(stored(b, 'bbq-1').expiryDate, T_PLUS(1));
  assert.ok(within.item.safety.daysLeft <= 1);

  // Looser shared rule (Pork mince: shared 3-day whole cut, bridge 2-day ground), on update and on add.
  const mince = { id: 'mince-p', name: 'Pork mince', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: T_MINUS(1), shelfLifeDays: 3 };
  const b2 = bridge(seedWith(mince));
  await updateRefused(b2, { ingredientId: 'mince-p', printedDate: T_PLUS(2) }, 'unsafe_printed_date');
  await updateRefused(b2, { ingredientId: 'mince-p', printedDate: T_PLUS(30), printedDateKind: 'best-before' }, 'unsafe_printed_date');
  ok(await b2.call('update_pantry_item', { ingredientId: 'mince-p', printedDate: T_PLUS(1) }), 'pork mince within the limit');
  const b3 = bridge();
  await addRefused(b3, { name: 'Pork mince', foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY, printedDate: T_PLUS(30) }, 'unsafe_printed_date');
  ok(await b3.call('add_pantry_item', { name: 'Pork mince', foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY, printedDate: T_PLUS(2) }), 'add within the limit');
  // A shared-rule lot is unchanged: the shared read already caps it.
  const breast = Object.assign({}, OLD_CHICKEN, { id: 'breast-p', purchaseDate: TODAY });
  ok(await bridge(seedWith(breast)).call('update_pantry_item', { ingredientId: 'breast-p', printedDate: T_PLUS(30) }), 'shared-rule lot');
});

test('R5 MF-C: get_inventory applies the stricter name clock to fridge lots (stricter only)', async () => {
  const T_PLUS = (days) => T_MINUS(-days);
  for (const name of ['Pork mince', 'Beef mince', 'Lamb mince', 'Beef patties', 'Pork meatballs']) {
    const lots = [
      // Bridge-created and app-shaped (3-day Protein default, and no category).
      { id: 'bridge-' + name, name, quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: T_MINUS(3), shelfLifeDays: 2, updatedAt: CLOCK_ISO },
      { id: 'app-' + name, name, quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: T_MINUS(3), shelfLifeDays: 3 },
      { id: 'app-nocat-' + name, name, quantity: 1, unit: 'kg', category: '', storage: 'fridge', purchaseDate: T_MINUS(3), shelfLifeDays: 7 }
    ];
    const b = bridge(seedWith(...lots));
    for (const lot of lots) {
      const safety = (await inventoryItem(b, lot.id)).safety;
      assert.equal(safety.status, 'expired', lot.id);
      assert.equal(safety.reason, 'past-safety-limit', lot.id);
      assert.equal(safety.usable, false, lot.id);
      assert.match(safety.label, /ground, 2-day limit/, lot.id);
      assert.equal(safety.daysLeft, -1, lot.id);
    }
    // Within the limit: daysLeft is the sooner of the two clocks.
    const fresh = Object.assign({}, lots[1], { id: 'fresh', purchaseDate: T_MINUS(1) });
    const freshRead = (await inventoryItem(bridge(seedWith(fresh)), 'fresh')).safety;
    assert.equal(freshRead.daysLeft, 1, name);
    assert.equal(freshRead.usable, true, name);
    // Outside the fridge the name clock does not apply.
    const frozen = Object.assign({}, lots[1], { id: 'frozen', storage: 'freezer' });
    assert.notEqual((await inventoryItem(bridge(seedWith(frozen)), 'frozen')).safety.reason, 'past-safety-limit', name);
  }
  // Shared rule null: the name clock still reads it (no bought date -> expired; past -> expired; within -> sooner day).
  const wings = (id, extra) => Object.assign({ id, name: 'Chicken wings in BBQ sauce', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', shelfLifeDays: 7 }, extra);
  const b2 = bridge(seedWith(wings('w-nodate'), wings('w-old', { purchaseDate: T_MINUS(3) }), wings('w-new', { purchaseDate: T_MINUS(1) }),
    wings('w-printed', { purchaseDate: T_MINUS(1), dateMode: 'expiry', expiryDate: T_PLUS(30) })));
  assert.equal((await inventoryItem(b2, 'w-nodate')).safety.reason, 'no-bought-date');
  assert.equal((await inventoryItem(b2, 'w-nodate')).safety.usable, false);
  assert.equal((await inventoryItem(b2, 'w-old')).safety.reason, 'past-safety-limit');
  assert.equal((await inventoryItem(b2, 'w-new')).safety.daysLeft, 1);
  assert.equal((await inventoryItem(b2, 'w-printed')).safety.daysLeft, 1, 'a printed date never outruns the name clock on read');

  // Ground pork (the shared 2-day ground rule) is unchanged.
  const ground = { id: 'ground-1', name: 'Ground pork', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: T_MINUS(1), shelfLifeDays: 2 };
  const groundRead = (await inventoryItem(bridge(seedWith(ground)), 'ground-1')).safety;
  const shared = FoodSafety.pantryFridgeSafety(ground, TODAY);
  assert.equal(shared.safetyClass, 'ground', 'fixture');
  assert.equal(groundRead.daysLeft, shared.daysLeft);
  assert.equal(groundRead.usable, true);
});

test('R5 should-fix: a stored "Fridge" (any case) is read as the fridge for the safety verdict only', async () => {
  const lot = { id: 'cap-1', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'Fridge', purchaseDate: T_MINUS(4), shelfLifeDays: 30 };
  assert.equal(FoodSafety.pantryLotAvailable(lot, TODAY), true, 'fixture: the shared rules miss the fridge limit for "Fridge"');
  const b = bridge(seedWith(lot, Object.assign({}, lot, { id: 'cap-2', storage: ' FRIDGE ' })));
  for (const id of ['cap-1', 'cap-2']) {
    const item = await inventoryItem(b, id);
    assert.equal(item.safety.status, 'expired', id);
    assert.equal(item.safety.reason, 'past-safety-limit', id);
    assert.equal(item.safety.usable, false, id);
    assert.equal(item.storage, id === 'cap-1' ? 'Fridge' : ' FRIDGE ', id + ': the stored value is reported as stored');
  }
  assert.equal(stored(b, 'cap-1').storage, 'Fridge', 'nothing written');
});
