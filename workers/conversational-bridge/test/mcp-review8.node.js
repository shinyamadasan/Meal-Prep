// TASK-099 STRICT review 8 rework: MF-A (the name words are read over several spellings of the name
// and the strictest reading wins: invisible format characters, combining marks, accents), MF-B (no
// cooked yield: a name that names raw poultry, fish or meat is always on that raw clock, whatever
// cooked / leftover words it has and whatever its foodType), should-fix 1 (update_pantry_item never
// changes a type to one with a longer limit than the stored type or the name's raw class), 2 ("sabaw
// ng" clears only the listed broths) and 3 (new false positives cleared). Every refusal: zero writes
// and the requestId unspent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { nameMatchVariants, nameWordRule, unrecognizedSafetyRule } from '../src/operations/nameSafety.js';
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
function nextId(prefix = 'review8') {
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

function reads(name) {
  const rule = unrecognizedSafetyRule(name);
  return rule ? rule.safetyClass + '/' + rule.days : null;
}

// A name that reads as meat refuses a non-safety type; a cleared name takes it.
async function assertReadsAsMeat(name, expected, foodType = 'pantry') {
  assert.equal(reads(name), expected, name);
  await addRefused(bridge(), { name, foodType, storage: 'counter' }, 'food_type_conflict', name + '/' + foodType);
}

async function assertCleared(name, foodType = 'pantry', storage = 'counter') {
  assert.equal(reads(name), null, name);
  ok(await bridge().call('add_pantry_item', { name, foodType, storage }), name);
}

// Ready-to-read app-shaped lot (no foodType unless given), bought D0 in the fridge.
const appLot = (id, name, category, extra) =>
  Object.assign({ id, name, quantity: 1, unit: 'pack', category, storage: 'fridge', purchaseDate: TODAY, shelfLifeDays: category === 'Protein' ? 3 : 7 }, extra);

// ── MF-A: invisible characters, combining marks and accents ────────────────────────────────────

// [name, expected strictest reading]. Escapes keep the invisible characters visible in the source.
const VARIANT_NAMES = [
  ['Chicken​thighs', 'poultry/2'], // zero-width space
  ['Pork​mince', 'ground/2'], // 2-day ground, not the 3-day "pork" whole cut
  ['Ground​pork', 'ground/2'],
  ['Beef⁠steak', 'whole-cut/3'], // word joiner
  ['Chicken﻿breast', 'poultry/2'], // BOM / zero-width no-break space
  ['Chicken‌wings', 'poultry/2'], // zero-width non-joiner
  ['Chicken‍wings', 'poultry/2'], // zero-width joiner
  ['Shrimp­cocktail', 'seafood/2'], // soft hyphen
  ['Chickeń', 'poultry/2'], // precomposed n-acute
  ['Chickeń', 'poultry/2'], // n + combining acute (NFKC composes it into n-acute)
  ['Chícken', 'poultry/2'],
  ['Póllo', 'poultry/2'],
  ['Camarón', 'seafood/2'],
  ['Camarón', 'seafood/2']
];
const daysOf = (expected) => Number(expected.split('/')[1]);

test('MF-A: each spelling reads as its raw class (strictest over every variant)', () => {
  for (const [name, expected] of VARIANT_NAMES) {
    assert.equal(FoodSafety.stockIngredientEntry(name.toLowerCase()), undefined, 'fixture: ' + JSON.stringify(name) + ' is unknown');
    assert.equal(reads(name), expected, JSON.stringify(name));
  }
  // Each variant carries at least one case on its own (the others read it looser or not at all).
  assert.deepEqual(nameMatchVariants('Chicken​thighs').sort(), ['chicken thighs', 'chicken​thighs', 'chickenthighs'].sort());
  assert.equal(reads('Chickeń stock'), 'poultry/2', 'as typed: the mark blocks the "stock" clear');
  assert.equal(reads('Ground​pork'), 'ground/2', 'format character as a space: "ground pork"');
  assert.equal(reads('Chic​ken'), 'poultry/2', 'format character deleted');
  assert.equal(reads('Chícken'), 'poultry/2', 'accents stripped');
  assert.equal(reads('ChickenThighs'), 'poultry/2', 'camelCase split');
  assert.equal(reads('BeeF strips'), 'whole-cut/3', 'no camelCase split');
  // Plain clears are unchanged.
  for (const name of ['Chicken stock', 'Chicken_stock', 'Coconut meat', 'Fish sauce']) assert.equal(nameWordRule(name), null, name);
});

test('MF-A: typed produce is food_type_conflict; typed cooked is held to the raw clock on the write and the read', async () => {
  for (const [name, expected] of VARIANT_NAMES) {
    const label = JSON.stringify(name);
    const days = daysOf(expected);
    await addRefused(bridge(), { name, foodType: 'produce', storage: 'fridge', boughtDate: TODAY }, 'food_type_conflict', label + ' produce');
    await addRefused(bridge(), { name, foodType: 'produce', storage: 'counter' }, 'food_type_conflict', label + ' produce counter');
    // TASK-100 (D-094 item 6, intended change): add_pantry_item refuses foodType cooked (use_ready_food), so chat no
    // longer registers it; a lot chat registered as cooked before (raw-capped shelf life) keeps the raw clock on the read.
    for (const boughtDate of [TODAY, DAY(-days - 1)]) {
      await addRefused(bridge(), { name, foodType: 'cooked', storage: 'fridge', boughtDate }, 'use_ready_food', label + ' cooked');
    }
    await assertFridgeClock(bridge(seed(appLot('chat', name, '', { foodType: 'cooked', shelfLifeDays: days }))), 'chat', days, label + ' typed cooked (stored)');
  }
});

test('MF-A: an app-shaped untyped lot (category Vegetable, 30-day shelf life) reads expired at the raw limit', async () => {
  for (const [name, expected] of VARIANT_NAMES) {
    const lot = appLot('app', name, 'Vegetable', { shelfLifeDays: 30 });
    const shared = FoodSafety.pantryFridgeSafety(lot, TODAY);
    if (expected.startsWith('ground/')) assert.equal(shared.limitDays, 2, JSON.stringify(name) + ' common ground limit');
    else assert.equal(shared, null, 'unchanged nonground shared rule for ' + JSON.stringify(name));
    await assertFridgeClock(bridge(seed(lot)), 'app', daysOf(expected), JSON.stringify(name) + ' (app, Vegetable)');
  }
});

test('MF-A: update freezer -> fridge with thawedToday on a lot typed produce is refused', async () => {
  for (const [name] of VARIANT_NAMES) {
    const lot = appLot('frozen', name, 'Vegetable', { storage: 'freezer', shelfLifeDays: 30, foodType: 'produce', purchaseDate: DAY(-10) });
    const b = bridge(seed(lot));
    await updateRefused(b, { ingredientId: 'frozen', storage: 'fridge', thawedToday: true }, 'unrecognized_food', JSON.stringify(name));
    await updateRefused(b, { ingredientId: 'frozen', storage: 'fridge', thawedToday: true,
      thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0 }, 'unrecognized_food', JSON.stringify(name) + ' complete thaw history');
  }
});

// ── MF-B: no cooked yield ──────────────────────────────────────────────────────────────────────

const REVIEW8_COOKED_NAMED = [
  'Not cooked chicken', 'Chicken to be cooked', 'Never cooked chicken', 'Chicken, not yet cooked', 'Leftover salmon sashimi',
  'Leftover tuna poke', 'Leftover kinilaw na tanigue', 'Leftover ceviche', 'Leftover beef tartare'
];

test('MF-B: cooked / leftover names that name raw protein are on the 2-day clock, typed cooked or untyped app-shaped', async () => {
  for (const name of REVIEW8_COOKED_NAMED) {
    const rule = unrecognizedSafetyRule(name);
    assert.ok(rule && rule.days <= 2, name + ' reads 2 days or stricter');
    const days = rule.days;
    assert.equal(FoodSafety.pantryFridgeSafety({ name, category: '', storage: 'fridge', purchaseDate: TODAY }, TODAY)?.safetyClass,
      'cooked-leftover', 'fixture: the shared rules read ' + name + ' as a cooked leftover (4 days)');
    // TASK-100 (D-094 item 6, intended change): add_pantry_item refuses foodType cooked (use_ready_food), so chat no
    // longer registers it; a lot chat registered as cooked before (raw-capped shelf life) keeps the raw clock on the read.
    for (const boughtDate of [TODAY, DAY(-3)]) {
      const why = await addRefused(bridge(), { name, foodType: 'cooked', storage: 'fridge', boughtDate }, 'use_ready_food', name);
      assert.match(why, /record_ready_food/, name);
    }
    await assertFridgeClock(bridge(seed(appLot('chat', name, '', { foodType: 'cooked', shelfLifeDays: days }))), 'chat', days, name + ' (chat-registered before, cooked)');
    // Read: app-shaped untyped ('' with the 4-day life the app gives a cooked name, and Protein) and typed cooked.
    for (const [category, life] of [['', 4], ['Protein', 3]]) {
      await assertFridgeClock(bridge(seed(appLot('app', name, category, { shelfLifeDays: life }))), 'app', days, name + ' (app, "' + category + '")');
      await assertFridgeClock(bridge(seed(appLot('app', name, category, { shelfLifeDays: life, foodType: 'cooked' }))), 'app', days,
        name + ' (app, "' + category + '", cooked)');
    }
  }
});

test('MF-B: a cooked name with no raw-protein word keeps the 4-day cooked clock', async () => {
  for (const name of ['Leftover adobo', 'Cooked rice']) {
    assert.equal(unrecognizedSafetyRule(name), null, name);
    // TASK-100 (D-094 item 6, intended change): add_pantry_item refuses foodType cooked (use_ready_food), so chat no
    // longer registers it; a lot chat registered as cooked before (raw-capped shelf life) keeps the raw clock on the read.
    await addRefused(bridge(), { name, foodType: 'cooked', storage: 'fridge', boughtDate: TODAY }, 'use_ready_food', name);
    await assertFridgeClock(bridge(seed(appLot('chat', name, '', { foodType: 'cooked', shelfLifeDays: 4 }))), 'chat', 4, name + ' typed cooked (stored)');
  }
});

// TASK-100 (D-094 item 6, intended change): cooked food is no longer registered in the pantry at all,
// so the description says it is refused and points to record_ready_food.
test('MF-B: the add_pantry_item description says cooked food is refused (use_ready_food) and points to record_ready_food', async () => {
  const b = bridge();
  const list = await routeRequest(rpc('tools/list', {}), testEnv(), b.deps, context()).then(messageOf);
  const tool = list.result.tools.find((t) => t.name === 'add_pantry_item');
  assert.match(tool.description, /foodType "cooked" is refused here \(use_ready_food\)/);
  assert.match(tool.description, /is recorded with record_ready_food/);
  assert.doesNotMatch(tool.description, /unless the name itself says cooked/);
});

// ── Should-fix 1: update never moves to a type with a longer limit ─────────────────────────────

test('SF1: update_pantry_item refuses a foodType longer than the stored type or the name\'s raw class', async () => {
  // Stored raw-poultry on a poultry name: the name would still hold it to 2 days, but the type may not loosen.
  const b = bridge(seed(appLot('thighs', 'Chicken thighs', 'Protein', { foodType: 'raw-poultry', shelfLifeDays: 2 })));
  for (const foodType of ['cooked', 'raw-meat', 'cured-meat']) {
    const why = await updateRefused(b, { ingredientId: 'thighs', foodType }, 'food_type_conflict', 'raw-poultry -> ' + foodType);
    assert.match(why, /recorded as foodType "raw-poultry"/);
  }
  ok(await b.call('update_pantry_item', { ingredientId: 'thighs', foodType: 'raw-seafood' }), 'same limit');
  // Stored raw-poultry on a ground-meat name: raw-meat fits the name's class (3) but is looser than the stored type (2).
  const b1 = bridge(seed(appLot('mince', 'Pork mince', 'Protein', { foodType: 'raw-poultry', shelfLifeDays: 2 })));
  const why1 = await updateRefused(b1, { ingredientId: 'mince', foodType: 'raw-meat' }, 'food_type_conflict', 'raw-poultry Pork mince -> raw-meat');
  assert.match(why1, /recorded as foodType "raw-poultry"/);
  // Untyped: bounded by the type the name's raw class belongs to.
  const b2 = bridge(seed(appLot('curry', 'Chicken Curry', ''), appLot('mince', 'Pork mince', 'Protein')));
  for (const foodType of ['cooked', 'raw-meat']) {
    const why = await updateRefused(b2, { ingredientId: 'curry', foodType }, 'food_type_conflict', 'Chicken Curry -> ' + foodType);
    assert.match(why, /reads as poultry food/);
  }
  ok(await b2.call('update_pantry_item', { ingredientId: 'curry', foodType: 'raw-poultry' }), 'Chicken Curry -> raw-poultry');
  await updateRefused(b2, { ingredientId: 'mince', foodType: 'cooked' }, 'food_type_conflict', 'Pork mince -> cooked');
  ok(await b2.call('update_pantry_item', { ingredientId: 'mince', foodType: 'raw-meat' }), 'Pork mince -> raw-meat (its type)');
  assert.equal((await safetyOf(b2, 'mince')).daysLeft, 2, 'the 2-day ground clock still applies');
});

// ── Should-fix 2: "sabaw ng" clears only the listed broths ─────────────────────────────────────

test('SF2: "Sabaw ng isda" and "Sabaw ng hipon" read as fish again; the listed broths stay clear', async () => {
  for (const name of ['Sabaw ng isda', 'Sabaw ng hipon']) {
    assert.equal(reads(name), 'seafood/2', name);
    for (const foodType of ['produce', 'condiment']) await addRefused(bridge(), { name, foodType, storage: 'fridge', boughtDate: TODAY }, 'food_type_conflict', name + '/' + foodType);
  }
  for (const name of ['Sabaw ng baboy', 'Sabaw ng buto', 'Sabaw ng gulay']) {
    assert.equal(reads(name), null, name);
    ok(await bridge().call('add_pantry_item', { name, foodType: 'condiment', storage: 'fridge' }), name);
  }
});

// ── Should-fix 3: false positives ──────────────────────────────────────────────────────────────

test('SF3: buko / Beyond meat, meat pie crust, siomai wrappers, moringa drumsticks and kidney beans are not meat', async () => {
  for (const [name, foodType] of [['Buko meat', 'produce'], ['Beyond meat', 'pantry'], ['Meat pie crust', 'bread-grain'], ['Siomai wrapper', 'bread-grain'],
    ['Siomai wrappers', 'bread-grain'], ['Drumsticks (moringa)', 'produce'], ['Drumsticks (malunggay)', 'produce'], ['Moringa drumsticks', 'produce'],
    ['Kidney beans', 'produce'], ['Red kidney beans', 'pantry'], ['Shumai wrappers', 'bread-grain'], ['Lumpia wrapper', 'bread-grain'],
    ['Lumpiang shanghai wrapper', 'bread-grain']]) {
    assert.equal(reads(name), null, name);
    ok(await bridge().call('add_pantry_item', { name, foodType, storage: 'fridge' }), name);
  }
  // Only the word they belong to is cleared; the documented stricter-only names stay as they are.
  for (const [name, expected] of [['Kidney', 'variety/2'], ['Pork kidney', 'variety/2'], ['Kidney beans with pork', 'whole-cut/3'], ['Siomai', 'ground/2'],
    ['Beyond meat and chicken', 'poultry/2'], ['Buko meat with shrimp', 'seafood/2'], ['Drumsticks', 'poultry/2'], ['Jarred liver spread', 'variety/1'],
    ['Liver spread', 'variety/1'], ['Pork and beans', 'whole-cut/3'], ['Crab sticks', 'seafood/1'],
    // Review 9: the wrapper clear is siomai / shumai / lumpia only; a meat word before kidney beans keeps the kidney.
    ['Mince wrapper', 'ground/2'], ['Hamburger wrapper', 'ground/2'], ['Giniling wrapper', 'ground/2'], ['Meatball wrappers', 'ground/2'],
    ['Burger patty wrapper', 'ground/2'], ['Ground meat wrapper', 'ground/2'], ['Pork kidney beans', 'variety/2'], ['Beef kidney beans', 'variety/2']]) {
    await assertReadsAsMeat(name, expected);
  }
});
