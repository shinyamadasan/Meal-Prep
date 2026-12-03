// TASK-099 amendment (D-093, after STRICT review 6): chat-registered food the ingredient list does
// not know declares its foodType; the declared type drives storage, bought-date, counter and fridge
// rules, name words only make a lot stricter, reads take the strictest clock, and an edit or undo
// never makes a lot's type looser. Also direct tests of the review-6 name fixes MF-1..MF-4 and the
// should-fixes. Every refusal: zero writes and the requestId unspent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { unrecognizedSafetyRule } from '../src/operations/nameSafety.js';
import { testEnv } from './support/fixtures.js';
import { createFakeFirestore } from './support/fakeFirestore.js';
import '../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const NOW = 1_800_000_000;
// 03:04 UTC = 11:04 in Asia/Manila: the household day is 2026-11-27.
const CLOCK_MS = Date.parse('2026-11-27T03:04:05.678Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = '2026-11-27';
const RANDOM = 0.123456789;
const NEW_ID = 'buy_' + CLOCK_MS + '_' + RANDOM.toString(36).slice(2, 7);
const OWNER = 'test-owner-subject';
// D+n on the household calendar.
const DAY = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);

// The D-093 table, written out here (not read from the module) so a changed rule fails a test.
const ALL_TYPES = ['raw-meat', 'raw-poultry', 'raw-seafood', 'cured-meat', 'cooked', 'produce', 'dairy', 'eggs', 'bread-grain', 'pantry', 'condiment'];
const SAFETY_DAYS = { 'raw-poultry': 2, 'raw-seafood': 2, 'raw-meat': 3, 'cured-meat': 3, cooked: 4 };
const TYPE_CATEGORY = {
  'raw-meat': 'Protein', 'raw-poultry': 'Protein', 'raw-seafood': 'Protein', 'cured-meat': 'Protein', cooked: '',
  produce: 'Vegetable', dairy: 'Dairy', eggs: 'Protein', 'bread-grain': 'Grain', pantry: 'Pantry', condiment: 'Pantry'
};
const NON_SAFETY = ALL_TYPES.filter((t) => !Object.hasOwn(SAFETY_DAYS, t));

function seed(...extra) {
  return { version: 5, pantry: extra.map((p) => structuredClone(p)), cookedMeals: [], mealConsumptions: [], deletions: { pantry: {}, cookedMeals: {} } };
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
function nextId(prefix = 'food-type') {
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
  let draws = 0;
  const random = () => { draws += 1; return draws === 1 ? RANDOM : (RANDOM + draws / 100) % 1; };
  const deps = { nowSeconds: NOW, now: () => CLOCK_MS, random, fetchImpl, cryptoImpl: globalThis.crypto };
  const raw = (name, args) => routeRequest(rpc('tools/call', { name, arguments: args }), testEnv(), deps, context()).then(messageOf);
  const call = (name, args) => raw(name, Object.assign({ requestId: nextId(), expectedRevision: fake.store.fields.version }, args));
  const snapshot = () => JSON.stringify({ store: fake.store, requests: [...fake.requests.entries()] });
  // Move the household day to D+n (same time of day).
  const setDay = (n) => { deps.now = () => CLOCK_MS + n * DAY_MS; };
  return { fake, deps, raw, call, snapshot, setDay, commits: () => commits };
}

function text(message) {
  return message.result.content && message.result.content[0] && message.result.content[0].text;
}

function ok(message, label = '') {
  assert.equal(message.result.isError, undefined, label + ': ' + text(message));
  return message.result.structuredContent;
}

// A refusal with an explicit requestId: the expected code, no commit, nothing written, requestId unspent.
async function refusedCall(b, tool, args, code, label = '') {
  const requestId = nextId('refused');
  const before = b.snapshot();
  const commits = b.commits();
  const message = await b.raw(tool, Object.assign({ requestId, expectedRevision: b.fake.store.fields.version }, args));
  assert.equal(message.result.isError, true, label + ' expected ' + code + ': ' + JSON.stringify(message.result.structuredContent || text(message)));
  assert.match(text(message), new RegExp('^' + code + ': '), label);
  assert.equal(b.commits(), commits, label + ' ' + code + ': no commit');
  assert.equal(b.snapshot(), before, label + ' ' + code + ': nothing written');
  assert.equal(b.fake.requests.has(requestId), false, label + ' ' + code + ': requestId unspent');
  return text(message);
}

const addRefused = (b, args, code, label) => refusedCall(b, 'add_pantry_item', args, code, label || args.name);
const updateRefused = (b, args, code, label) => refusedCall(b, 'update_pantry_item', args, code, label || args.ingredientId);

function stored(b, id) {
  return b.fake.store.fields.pantry.find((p) => String(p.id) === id);
}

async function safetyOf(b, id) {
  const read = ok(await b.raw('get_inventory', {}), 'get_inventory');
  const item = read.items.find((i) => i.ingredientId === id);
  assert.ok(item, 'item ' + id + ' listed');
  return item.safety;
}

// Read a fridge lot bought on D0 from D0 to D+limit+1: usable with limit-d days left, then expired.
async function assertFridgeClock(b, id, limitDays, label) {
  for (let d = 0; d <= limitDays; d += 1) {
    b.setDay(d);
    const s = await safetyOf(b, id);
    assert.equal(s.usable, true, label + ' D+' + d + ' usable');
    assert.equal(s.daysLeft, limitDays - d, label + ' D+' + d + ' daysLeft');
  }
  b.setDay(limitDays + 1);
  const s = await safetyOf(b, id);
  assert.equal(s.status, 'expired', label + ' D+' + (limitDays + 1) + ' expired');
  assert.equal(s.reason, 'past-safety-limit', label);
  assert.equal(s.usable, false, label + ' D+' + (limitDays + 1) + ' not usable');
  b.setDay(0);
}

// ── Each of the 11 food types on a name the ingredient list does not know ──────────────────────

const PLAIN = 'Mystery item';

test('D-093: each of the 11 foodTypes on an unknown name stores foodType, category and shelf life from the type', async () => {
  assert.equal(FoodSafety.stockIngredientEntry(PLAIN.toLowerCase()), undefined, 'fixture: unknown name');
  assert.equal(unrecognizedSafetyRule(PLAIN), null, 'fixture: the name reads as nothing');
  for (const foodType of ALL_TYPES) {
    const b = bridge();
    // TASK-100 (D-094 item 6, intended change): cooked food is ready food, never a new pantry lot.
    if (foodType === 'cooked') {
      await addRefused(b, { name: PLAIN, foodType, storage: 'fridge', boughtDate: TODAY, quantity: 1, unit: 'pack' }, 'use_ready_food', foodType);
      continue;
    }
    const safety = Object.hasOwn(SAFETY_DAYS, foodType);
    const storage = safety ? 'fridge' : 'counter';
    const args = { name: PLAIN, foodType, storage, quantity: 1, unit: 'pack' };
    if (safety) args.boughtDate = TODAY;
    const result = ok(await b.call('add_pantry_item', args), foodType);
    const record = stored(b, NEW_ID);
    const category = TYPE_CATEGORY[foodType];
    const life = safety ? Math.min(FoodSafety.categoryShelfLife(category), SAFETY_DAYS[foodType]) : FoodSafety.categoryShelfLife(category);
    assert.equal(record.foodType, foodType, foodType);
    assert.equal(record.category, category, foodType + ' category');
    assert.equal(record.shelfLifeDays, life, foodType + ' shelfLifeDays');
    assert.equal(record.storage, storage, foodType);
    assert.equal(record.purchaseDate, TODAY, foodType);
    assert.equal(result.item.foodType, foodType, foodType + ' stated back');
    assert.equal(result.item.shelfLifeDays, life, foodType + ' shelf life stated back');
    // An unknown name typed pantry or condiment (category Pantry) stays counted: staple false is stored.
    if (category === 'Pantry') assert.equal(record.staple, false, foodType + ' staple');
    else assert.equal(Object.hasOwn(record, 'staple'), false, foodType + ' no staple flag');
    if (safety) assert.equal(result.item.safety.daysLeft, SAFETY_DAYS[foodType], foodType + ' fridge limit');
  }
});

test('D-093: a safety foodType needs stated storage and bought date and never the counter; a non-safety type does not', async () => {
  for (const foodType of ALL_TYPES) {
    const b = bridge();
    if (foodType === 'cooked') {
      // TASK-100 (D-094 item 6, intended change): refused use_ready_food whatever else is sent.
      for (const extra of [{}, { storage: 'counter', boughtDate: TODAY }, { storage: 'fridge' }, { storage: 'freezer', boughtDate: DAY(-30) }]) {
        const why = await addRefused(b, Object.assign({ name: PLAIN, foodType }, extra), 'use_ready_food', foodType);
        assert.match(why, /record_ready_food/);
      }
    } else if (Object.hasOwn(SAFETY_DAYS, foodType)) {
      const days = SAFETY_DAYS[foodType];
      await addRefused(b, { name: PLAIN, foodType }, 'needs_storage', foodType);
      await addRefused(b, { name: PLAIN, foodType, storage: 'counter', boughtDate: TODAY }, 'unsafe_storage', foodType);
      await addRefused(b, { name: PLAIN, foodType, storage: 'fridge' }, 'needs_bought_date', foodType);
      await addRefused(b, { name: PLAIN, foodType, storage: 'freezer' }, 'needs_bought_date', foodType);
      await addRefused(b, { name: PLAIN, foodType, storage: 'fridge', boughtDate: DAY(-(days + 1)) }, 'past_safety_limit', foodType);
      // TASK-103 (D-094, changed): an earlier bought day in the freezer needs the fridge days used before freezing.
      await addRefused(b, { name: PLAIN, foodType, storage: 'freezer', boughtDate: DAY(-30) }, 'needs_storage_history', foodType);
      ok(await b.call('add_pantry_item', { name: PLAIN, foodType, storage: 'freezer', boughtDate: DAY(-30), fridgeDaysBeforeFreeze: 1 }), foodType + ' freezer');
    } else {
      // Unknown name: no DB storage to infer, so it is asked; the counter is fine and no bought date is needed.
      await addRefused(b, { name: PLAIN, foodType }, 'needs_storage', foodType);
      for (const storage of ['counter', 'fridge', 'freezer']) {
        const r = ok(await bridge().call('add_pantry_item', { name: PLAIN, foodType, storage }), foodType + ' ' + storage);
        assert.equal(r.item.storage, storage);
        assert.equal(r.item.safety.usable, true, foodType + ' ' + storage);
      }
    }
  }
});

test('D-093: no foodType on an unknown name is needs_food_type; a known name needs none; an invalid type is refused', async () => {
  const b = bridge();
  for (const args of [{}, { storage: 'counter' }, { storage: 'fridge', boughtDate: TODAY }, { storage: 'freezer', boughtDate: TODAY, prepared: true }]) {
    const why = await addRefused(b, Object.assign({ name: PLAIN }, args), 'needs_food_type');
    assert.match(why, /Ask the user what kind of food it is/);
    assert.match(why, /never guess/);
  }
  // A known name (exact or alias) needs no type.
  ok(await bridge().call('add_pantry_item', { name: 'Soy Sauce', storage: 'counter' }), 'exact name');
  ok(await bridge().call('add_pantry_item', { name: 'Canned tuna', storage: 'counter' }), 'alias');
  const bad = await bridge().call('add_pantry_item', { name: PLAIN, foodType: 'other', storage: 'counter' });
  assert.equal(bad.result.isError, true, 'foodType "other" is not in the enum');
});

test('D-093: food_type_conflict both ways - a non-safety type on a meat name, and a looser type on a known name', async () => {
  // Unknown name that reads as raw meat, poultry, fish or cured meat: every non-safety type conflicts,
  // every safety type is accepted (D3 rules then follow).
  for (const [name, cls] of [['Chicken wings', 'poultry'], ['Pork mince', 'ground'], ['Cream dory', 'seafood'], ['Luncheon meat', 'cured-processed']]) {
    for (const foodType of NON_SAFETY) {
      const why = await addRefused(bridge(), { name, foodType, storage: 'freezer', boughtDate: TODAY }, 'food_type_conflict', name + '/' + foodType);
      assert.match(why, new RegExp('reads as ' + cls));
    }
    for (const foodType of Object.keys(SAFETY_DAYS)) {
      // TASK-100: cooked is refused use_ready_food before any other check.
      if (foodType === 'cooked') await addRefused(bridge(), { name, foodType, storage: 'freezer', boughtDate: TODAY }, 'use_ready_food', name + '/' + foodType);
      else ok(await bridge().call('add_pantry_item', { name, foodType, storage: 'freezer', boughtDate: TODAY }), name + '/' + foodType);
    }
  }
  // Known name: a type with a longer fridge limit than the shared class (poultry, 2 days) conflicts.
  for (const foodType of ['raw-meat', 'cured-meat', ...NON_SAFETY]) {
    const why = await addRefused(bridge(), { name: 'Chicken Breast', foodType, storage: 'fridge', boughtDate: TODAY }, 'food_type_conflict', 'Chicken Breast/' + foodType);
    assert.match(why, /leave foodType out/);
  }
  await addRefused(bridge(), { name: 'Chicken Breast', foodType: 'cooked', storage: 'fridge', boughtDate: TODAY }, 'use_ready_food', 'Chicken Breast/cooked');
  for (const foodType of ['raw-poultry', 'raw-seafood']) {
    const r = ok(await bridge().call('add_pantry_item', { name: 'Chicken Breast', foodType, storage: 'fridge', boughtDate: TODAY }), foodType);
    assert.equal(r.item.safety.daysLeft, 2);
  }
  ok(await bridge().call('add_pantry_item', { name: 'Chicken Breast', storage: 'fridge', boughtDate: TODAY }), 'known name, no type');
});

test('D-093 behaviour: unknown meat or fish with a safety type is recorded in the fridge; preserved meat typed pantry is friction', async () => {
  for (const [name, foodType, days] of [['Cod fillet', 'raw-seafood', 2], ['Cream dory', 'raw-seafood', 2], ['Kambing', 'raw-meat', 3], ['Cornish hen', 'raw-poultry', 2]]) {
    const r = ok(await bridge().call('add_pantry_item', { name, foodType, storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(r.item.safety.daysLeft, days, name);
    assert.equal(r.item.safety.usable, true, name);
  }
  // Accepted friction: shelf-stable meat the name lists read as meat cannot be typed pantry and is
  // never on the counter as cured-meat; the README says to name it canned / tinned / jarred.
  for (const name of ['Beef jerky', 'Bacon bits']) {
    const b = bridge();
    await addRefused(b, { name, foodType: 'pantry', storage: 'counter' }, 'food_type_conflict');
    await addRefused(b, { name, foodType: 'cured-meat', storage: 'counter', boughtDate: TODAY }, 'unsafe_storage');
  }
});

test('D-093 read: a stored foodType sets the fridge clock even when category and shelf life say longer', async () => {
  for (const [foodType, days] of Object.entries(SAFETY_DAYS)) {
    const lot = { id: 'typed-' + foodType, name: PLAIN, quantity: 1, unit: 'pack', category: '', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 30, foodType };
    assert.equal(FoodSafety.pantryFridgeSafety(lot, TODAY), null, 'fixture: no shared fridge rule');
    await assertFridgeClock(bridge(seed(lot)), lot.id, days, foodType);
  }
  // A non-safety stored type adds no clock (the lot reads by its shelf life).
  const relish = { id: 'relish', name: PLAIN, quantity: 1, unit: 'jar', category: 'Pantry', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 30, foodType: 'condiment' };
  const b = bridge(seed(relish));
  b.setDay(10);
  assert.equal((await safetyOf(b, 'relish')).usable, true);
  assert.equal((await safetyOf(b, 'relish')).daysLeft, 20);
});

// ── Read path: dish-word raw cuts keep the raw clock (MF-1); cooked/leftover names too (review 8 MF-B) ──

const RAW_DISH_CUTS = [
  ['Chicken adobo cut', 'raw-poultry', 2], ['Chicken for curry', 'raw-poultry', 2], ['Chicken for stew', 'raw-poultry', 2],
  ['Chicken soup cut', 'raw-poultry', 2], ['Raw chicken for adobo', 'raw-poultry', 2], ['Pork mince for curry', 'raw-meat', 2],
  ['Pork adobo cut', 'raw-meat', 3]
];

test('MF-1 read: raw cuts named for a dish run on the raw clock (bridge-created and app-shaped), expired D+3 / D+4', async () => {
  for (const [name, foodType, days] of RAW_DISH_CUTS) {
    assert.equal(FoodSafety.pantryFridgeSafety({ name, category: 'Protein', storage: 'fridge', purchaseDate: TODAY }, TODAY).safetyClass,
      name === 'Pork mince for curry' ? 'ground' : 'cooked-leftover',
      'common ground rule; nonground cooked-name default unchanged: ' + name);
    // Bridge-created.
    const b = bridge();
    ok(await b.call('add_pantry_item', { name, foodType, storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(stored(b, NEW_ID).foodType, foodType);
    await assertFridgeClock(b, NEW_ID, days, name + ' (bridge)');
    // App-shaped: category Protein (3-day default) and '' (7-day default), no foodType.
    for (const [category, life] of [['Protein', 3], ['', 7]]) {
      const lot = { id: 'app-' + category, name, quantity: 1, unit: 'kg', category, storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: life };
      await assertFridgeClock(bridge(seed(lot)), lot.id, days, name + ' (app, category "' + category + '")');
    }
  }
});

// Review 8 MF-B (intended change): there is no cooked yield. A name that names raw poultry, fish or
// meat is on that raw clock whatever cooked / leftover words it has - stricter than the app's shared
// 4-day cooked-leftover rule (D-091). Ready-to-eat cooked food belongs in record_ready_food.
test('MF-B read: "Cooked chicken adobo" and "Leftover pork stew" run on the raw clock (2 / 3 days), not the 4-day cooked rule', async () => {
  for (const [name, days] of [['Cooked chicken adobo', 2], ['Leftover pork stew', 3]]) {
    for (const [category, life] of [['Protein', 3], ['', 7]]) {
      assert.equal(FoodSafety.pantryFridgeSafety({ name, category, storage: 'fridge', purchaseDate: TODAY }, TODAY).safetyClass,
        'cooked-leftover', 'fixture: the shared rules read ' + name + ' as a cooked leftover (4 days)');
      const lot = { id: 'cooked-' + category, name, quantity: 1, unit: 'box', category, storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: life };
      await assertFridgeClock(bridge(seed(lot)), lot.id, days, name + ' "' + category + '"');
    }
  }
  // Chicken Curry (TASK-099 review 7 MF-1, review 8 MF-B, intended change): the name names raw
  // poultry, so typed or untyped it runs on the raw 2-day poultry clock - on the read AND on the write
  // (writes and reads agree). Ready-to-eat curry belongs in record_ready_food.
  const curry = (id, extra) => Object.assign({ id, name: 'Chicken Curry', quantity: 1, unit: 'box', category: '', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 4 }, extra);
  const b = bridge(seed(curry('untyped'), curry('typed', { foodType: 'cooked' })));
  b.setDay(3);
  for (const id of ['untyped', 'typed']) {
    const s = await safetyOf(b, id);
    assert.equal(s.usable, false, id + ' Chicken Curry: raw clock');
    assert.equal(s.reason, 'past-safety-limit', id);
    assert.equal(s.daysLeft, -1, id);
  }
  // TASK-100 (D-094 item 6, intended change): chat no longer registers it in the pantry at all; it
  // goes to ready food. The stored copies above (app or earlier chat) keep the raw clock.
  await assertFridgeClock(bridge(seed(curry('typed2', { foodType: 'cooked', shelfLifeDays: 2 }))), 'typed2', 2, 'Chicken Curry typed cooked (stored)');
  for (const boughtDate of [TODAY, DAY(-3)]) {
    const why = await addRefused(bridge(), { name: 'Chicken Curry', foodType: 'cooked', storage: 'fridge', boughtDate }, 'use_ready_food');
    assert.match(why, /record_ready_food/);
  }
});

// ── update_pantry_item: a type only ever gets the same or stricter ─────────────────────────────

test('D-093 update: foodType may change to the same or a stricter type, never a looser one', async () => {
  const lot = (id, extra) => Object.assign({ id, name: PLAIN, quantity: 1, unit: 'pack', category: 'Protein', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 3 }, extra);
  const b = bridge(seed(lot('meat', { foodType: 'raw-meat' })));
  for (const foodType of ['cooked', ...NON_SAFETY]) {
    const why = await updateRefused(b, { ingredientId: 'meat', foodType }, 'food_type_conflict', 'raw-meat -> ' + foodType);
    assert.match(why, /same or stricter/);
  }
  const same = ok(await b.call('update_pantry_item', { ingredientId: 'meat', foodType: 'raw-meat' }), 'same');
  assert.equal(same.unchanged, true);
  ok(await b.call('update_pantry_item', { ingredientId: 'meat', foodType: 'cured-meat' }), 'equal limit');
  assert.equal(stored(b, 'meat').foodType, 'cured-meat');
  const stricter = ok(await b.call('update_pantry_item', { ingredientId: 'meat', foodType: 'raw-poultry' }), 'stricter');
  assert.equal(stored(b, 'meat').foodType, 'raw-poultry');
  assert.ok(stored(b, 'meat').shelfLifeDays <= 2, 'shelf life capped at the stricter type');
  assert.equal(stricter.item.safety.daysLeft, 2);
  for (const foodType of ['raw-meat', 'cured-meat', 'cooked', 'pantry']) {
    await updateRefused(b, { ingredientId: 'meat', foodType }, 'food_type_conflict', 'raw-poultry -> ' + foodType);
  }
  // An untyped name with no limit may gain a safety type, then never lose it.
  const b2 = bridge(seed(lot('plain', { category: 'Pantry', shelfLifeDays: 30 })));
  ok(await b2.call('update_pantry_item', { ingredientId: 'plain', foodType: 'raw-meat' }), 'untyped -> raw-meat');
  assert.equal(stored(b2, 'plain').shelfLifeDays, 3);
  await updateRefused(b2, { ingredientId: 'plain', foodType: 'condiment' }, 'food_type_conflict');
  // A known name: the shared class bounds it (Chicken Breast is poultry, 2 days).
  const breast = { id: 'breast', name: 'Chicken Breast', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 2 };
  const b3 = bridge(seed(breast));
  for (const foodType of ['cooked', 'raw-meat', 'produce']) await updateRefused(b3, { ingredientId: 'breast', foodType }, 'food_type_conflict');
  ok(await b3.call('update_pantry_item', { ingredientId: 'breast', foodType: 'raw-poultry' }), 'known name, same class');
  // An untyped meat name: a non-safety type conflicts with the name; a safety type no looser than the name is fine.
  const mince = { id: 'mince', name: 'Pork mince', quantity: 1, unit: 'kg', category: 'Protein', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 3 };
  const b4 = bridge(seed(mince));
  await updateRefused(b4, { ingredientId: 'mince', foodType: 'pantry' }, 'food_type_conflict');
  ok(await b4.call('update_pantry_item', { ingredientId: 'mince', foodType: 'raw-meat' }), 'name stays stricter (2-day ground)');
  assert.equal((await safetyOf(b4, 'mince')).daysLeft, 2, 'the name clock still applies');
});

test('D-093 update: the storage-only exception places an unknown name only with a known name or a stored (or sent) foodType', async () => {
  const lot = (id, name, extra) => Object.assign({ id, name, quantity: 1, unit: 'jar', category: '', purchaseDate: TODAY, shelfLifeDays: 30 }, extra);
  const b = bridge(seed(lot('untyped', PLAIN), lot('typed', PLAIN, { foodType: 'condiment' }), lot('eggs', 'Eggs', { category: 'Protein', storage: '' }),
    lot('poultry', PLAIN, { foodType: 'raw-poultry', shelfLifeDays: 2 })));
  assert.equal((await safetyOf(b, 'untyped')).reason, 'unknown-storage', 'fixture');
  for (const storage of ['counter', 'fridge', 'freezer']) await updateRefused(b, { ingredientId: 'untyped', storage }, 'unsafe_edit', 'untyped ' + storage);
  ok(await b.call('update_pantry_item', { ingredientId: 'typed', storage: 'counter' }), 'stored foodType');
  ok(await b.call('update_pantry_item', { ingredientId: 'eggs', storage: 'fridge' }), 'known name');
  ok(await b.call('update_pantry_item', { ingredientId: 'untyped', storage: 'fridge', foodType: 'condiment' }), 'type sent in the same call');
  assert.equal(stored(b, 'untyped').foodType, 'condiment');
  // A stored safety type is placed only where its own guards allow.
  await updateRefused(b, { ingredientId: 'poultry', storage: 'counter' }, 'unsafe_storage');
  const placed = ok(await b.call('update_pantry_item', { ingredientId: 'poultry', storage: 'fridge' }), 'raw-poultry into the fridge');
  assert.equal(placed.item.safety.daysLeft, 2);
});

// ── undo_request never restores a looser type ──────────────────────────────────────────────────

async function undoRefused(b, requestId, label) {
  const undoRequestId = nextId('undo');
  const before = b.snapshot();
  const message = await b.raw('undo_request', { requestId, undoRequestId, expectedRevision: b.fake.store.fields.version });
  assert.equal(message.result.isError, true, label);
  assert.match(text(message), /^unsafe_restore: /, label);
  assert.match(text(message), /fridge limit/, label);
  assert.equal(b.snapshot(), before, label + ': nothing written');
  assert.equal(b.fake.requests.has(undoRequestId), false, label + ': undoRequestId unspent');
  assert.equal(b.fake.requestRecord(requestId).undoneBy, undefined, label + ': original not marked undone');
}

test('D-093 undo: an undo never gives a lot back a looser food type; an equal one is restored', async () => {
  const lot = (id, extra) => Object.assign({ id, name: PLAIN, quantity: 1, unit: 'pack', category: '', storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: 4 }, extra);
  const b = bridge(seed(lot('cooked', { foodType: 'cooked' }), lot('untyped', { category: 'Pantry', shelfLifeDays: 30 }), lot('meat', { foodType: 'raw-meat', shelfLifeDays: 3 })));
  const r1 = nextId('tighten');
  ok(await b.raw('update_pantry_item', { requestId: r1, expectedRevision: 5, ingredientId: 'cooked', foodType: 'raw-poultry' }));
  await undoRefused(b, r1, 'cooked -> raw-poultry undo');
  assert.equal(stored(b, 'cooked').foodType, 'raw-poultry');
  const r2 = nextId('tighten');
  ok(await b.raw('update_pantry_item', { requestId: r2, expectedRevision: 6, ingredientId: 'untyped', foodType: 'raw-meat' }));
  await undoRefused(b, r2, 'untyped -> raw-meat undo');
  assert.equal(stored(b, 'untyped').foodType, 'raw-meat');
  const r3 = nextId('equal');
  ok(await b.raw('update_pantry_item', { requestId: r3, expectedRevision: 7, ingredientId: 'meat', foodType: 'cured-meat' }));
  ok(await b.raw('undo_request', { requestId: r3, undoRequestId: nextId('undo'), expectedRevision: 8 }), 'equal-limit undo');
  assert.equal(stored(b, 'meat').foodType, 'raw-meat');
});

// ── Review 6 name fixes, read directly and through add_pantry_item ─────────────────────────────

function reads(name) {
  const rule = unrecognizedSafetyRule(name);
  return rule ? rule.safetyClass + '/' + rule.days : null;
}

// A name that reads as meat refuses a pantry type; a cleared name takes it.
async function assertReadsAsMeat(name, expected) {
  assert.equal(reads(name), expected, name);
  await addRefused(bridge(), { name, foodType: 'pantry', storage: 'counter' }, 'food_type_conflict', name);
}

async function assertCleared(name) {
  assert.equal(reads(name), null, name);
  ok(await bridge().call('add_pantry_item', { name, foodType: 'pantry', storage: 'counter' }), name);
}

test('MF-2: canned / tinned / jarred clears only the meat word it stands next to', async () => {
  // "Canned tuna" is an INGREDIENT_DB alias: no type needed, kept on the counter.
  assert.equal(reads('Canned tuna'), null);
  ok(await bridge().call('add_pantry_item', { name: 'Canned tuna', storage: 'counter' }), 'Canned tuna');
  for (const name of ['Canned tuna flakes', 'Tinned mackerel', 'Jarred anchovies', 'Chicken thighs (canned)', 'Tuna chunks (tinned)',
    'Chicken thighs in a can', 'Canned corned beef', 'Canned pork and beans']) {
    await assertCleared(name);
  }
  for (const [name, expected] of [['Canned corn and chicken thighs', 'poultry/2'], ['Raw chicken (jarred sauce)', 'poultry/2'],
    ['Chicken and corn (canned)', 'poultry/2'], ['Chicken with rice (canned)', 'poultry/2'], ['Chicken thighs in BBQ sauce (canned)', 'poultry/2'],
    ['Canned beans with pork belly', 'whole-cut/3']]) {
    await assertReadsAsMeat(name, expected);
  }
});

test('MF-3: a veggie word clears a meat word only right before it ("vegetarian-fed chicken" is chicken)', async () => {
  await assertReadsAsMeat('Vegetarian-fed chicken thighs', 'poultry/2');
  await assertReadsAsMeat('Vegan-fed pork belly', 'whole-cut/3');
  await addRefused(bridge(), { name: 'Vegetarian-fed chicken thighs', storage: 'fridge', boughtDate: TODAY }, 'needs_food_type');
  for (const name of ['Veggie burger', 'Veggie burger patties', 'Vegan chicken nuggets', 'Plant-based ground beef', 'Meatless meatballs']) {
    await assertCleared(name);
  }
});

test('MF-4: every new raw meat, poultry, fish and cured meat word reads as such', async () => {
  const WORDS = [
    ['Cream dory', 'seafood/2'], ['Dory', 'seafood/2'], ['Pangasius', 'seafood/2'], ['Basa', 'seafood/2'], ['Pompano', 'seafood/2'],
    ['Grouper', 'seafood/2'], ['Talaba', 'seafood/2'], ['Kani', 'seafood/2'], ['Hen', 'poultry/2'], ['Cornish hen', 'poultry/2'],
    ['Kambing', 'whole-cut/3'], ['Pato', 'poultry/2'], ['Luncheon meat', 'cured-processed/3'], ['Deli meat', 'cured-processed/3'],
    ['Bologna', 'cured-processed/3'], ['Fillet', 'fish-or-meat/2'], ['Filet', 'fish-or-meat/2'], ['Pork fillets', 'fish-or-meat/2']
  ];
  for (const [name, expected] of WORDS) {
    assert.equal(FoodSafety.stockIngredientEntry(name.toLowerCase()), undefined, 'fixture: ' + name + ' is unknown');
    await assertReadsAsMeat(name, expected);
    const b = bridge();
    await addRefused(b, { name, storage: 'freezer', boughtDate: TODAY }, 'needs_food_type');
    await addRefused(b, { name, foodType: 'raw-meat', storage: 'counter', boughtDate: TODAY }, 'unsafe_storage');
    // With a safety type it is recorded in the fridge on the stricter of the type and the name.
    const days = Math.min(Number(expected.split('/')[1]), SAFETY_DAYS['raw-meat']);
    const r = ok(await b.call('add_pantry_item', { name, foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(r.item.safety.daysLeft, days, name);
  }
  // The canned forms still clear.
  await assertCleared('Canned luncheon meat');
});

test('should-fix: butter, oil, cream, milk, eggs and mushroom clear a meat word only at the end of the name', async () => {
  for (const name of ['Fish oil', 'Chicken eggs', 'Quail eggs', 'Chicken butter', 'Chicken cream', 'Beef milk', 'Chicken mushroom', 'Oyster mushrooms and garlic']) {
    await assertCleared(name);
  }
  // "liver" reads with the INGREDIENT_DB Pork Liver limit, 1 day (review 7 MF-2, DB-derived words).
  for (const [name, expected] of [['Chicken butter masala', 'poultry/2'], ['Fish oil marinated tilapia', 'seafood/2'], ['Chicken eggs and liver', 'variety/1'],
    ['Chicken cream stew', 'poultry/2'], ['Pork milk braise', 'whole-cut/3'], ['Chicken mushroom rice', 'poultry/2'], ['Beef oil drizzle', 'whole-cut/3']]) {
    await assertReadsAsMeat(name, expected);
  }
});

test('should-fix: "dried" clears only fish and seafood words', async () => {
  for (const name of ['Dried squid', 'Dried fish', 'Dried shrimp', 'Dehydrated squid']) await assertCleared(name);
  for (const [name, expected] of [['Dried pork', 'whole-cut/3'], ['Dried chicken', 'poultry/2'], ['Dried beef strips', 'whole-cut/3'], ['Dehydrated chicken breast', 'poultry/2']]) {
    await assertReadsAsMeat(name, expected);
  }
});
