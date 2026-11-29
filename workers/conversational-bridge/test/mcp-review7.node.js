// TASK-099 STRICT review 7 rework: MF-1 (a declared foodType 'cooked' never removes a raw clock the
// name gives; only a name that says cooked / leftover and nothing raw yields, on reads and writes
// alike), MF-2 (bare "meat" words and INGREDIENT_DB-derived raw-protein words) and should-fixes 1-5
// (known canned names in the fridge need a type, name normalisation and unreadable_name, new words,
// canned / jarred / -style rules, cooked-type refusal wording). Every refusal: zero writes and the
// requestId unspent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { DB_DERIVED_RULES, isUnreadableName, normalizeNameForMatch, unrecognizedSafetyRule } from '../src/operations/nameSafety.js';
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

// ── MF-1: a declared cooked type never removes the name's raw clock ────────────────────────────

const RAW_NAMED_DISHES = ['Raw chicken adobo cut', 'Raw shrimp for curry', 'Uncooked chicken adobo', 'Marinated chicken adobo',
  'Chicken for curry', 'Raw fish soup pack', 'Chicken soup bones'];
// Names that say cooked / leftover but ALSO say raw, marinated, fresh, cut, pack, bones, half-cooked
// or "for <dish>": they do not yield either.
const COOKED_WORD_BUT_RAW = ['Leftover raw chicken', 'Marinated chicken (cooked)', 'Half-cooked chicken adobo', 'Leftover chicken for adobo',
  'Cooked fish soup pack', 'Leftover chicken soup bones', 'Fresh chicken, cooked', 'Cooked chicken cuts', 'Leftover marinated chicken'];

test('MF-1: raw-named dishes typed cooked run on the raw 2-day clock on the write and the read, expired D+3', async () => {
  for (const name of [...RAW_NAMED_DISHES, ...COOKED_WORD_BUT_RAW]) {
    for (const category of ['', 'Protein']) {
      assert.equal(FoodSafety.pantryFridgeSafety({ name, category, storage: 'fridge', purchaseDate: TODAY }, TODAY)?.safetyClass,
        'cooked-leftover', 'fixture: the shared rules read ' + name + ' (' + category + ') as a cooked leftover');
    }
    // Bridge-created with foodType 'cooked': stored shelf life and read clock are the raw 2 days.
    const b = bridge();
    ok(await b.call('add_pantry_item', { name, foodType: 'cooked', storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(stored(b, NEW_ID).foodType, 'cooked', name);
    assert.equal(stored(b, NEW_ID).shelfLifeDays, 2, name + ' shelf life');
    await assertFridgeClock(b, NEW_ID, 2, name + ' (bridge, cooked)');
    // The write agrees with the read: bought 3 days ago it is refused, and says why.
    const why = await addRefused(bridge(), { name, foodType: 'cooked', storage: 'fridge', boughtDate: DAY(-3) }, 'past_safety_limit', name);
    assert.match(why, /names raw poultry, fish or meat/, name);
    assert.match(why, /record_ready_food/, name);
    // App-shaped: untyped (category '' and Protein) and typed cooked.
    for (const category of ['', 'Protein']) {
      for (const extra of [{}, { foodType: 'cooked' }]) {
        const lot = appLot('app', name, category, extra);
        const label = name + ' (app, "' + category + '"' + (extra.foodType ? ', cooked' : '') + ')';
        const r = bridge(seed(lot));
        r.setDay(3);
        const s = await safetyOf(r, 'app');
        assert.equal(s.status, 'expired', label + ' D+3');
        assert.equal(s.reason, 'past-safety-limit', label);
        assert.equal(s.usable, false, label + ' D+3 not usable');
      }
    }
  }
});

// Review 8 MF-B (intended change, replaces review 7's cooked-name yield): names that say cooked /
// leftover but name raw poultry, fish or meat are held to the raw clock on the write and the read.
test('MF-B: names that say cooked / leftover and name meat run on the raw clock, and the write agrees with the read', async () => {
  for (const [name, days] of [['Cooked chicken curry', 2], ['Leftover pork stew', 3], ['Cooked chicken adobo', 2], ['Leftovers chicken soup', 2]]) {
    const b = bridge();
    ok(await b.call('add_pantry_item', { name, foodType: 'cooked', storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(stored(b, NEW_ID).shelfLifeDays, days, name + ' shelf life (raw cap)');
    await assertFridgeClock(b, NEW_ID, days, name + ' (bridge)');
    // Bought `days` days ago it is the last day; one day more is refused on the write, with the note.
    const last = ok(await bridge().call('add_pantry_item', { name, foodType: 'cooked', storage: 'fridge', boughtDate: DAY(-days) }), name + ' last day');
    assert.equal(last.item.safety.daysLeft, 0, name + ' last day daysLeft');
    const why = await addRefused(bridge(), { name, foodType: 'cooked', storage: 'fridge', boughtDate: DAY(-days - 1) }, 'past_safety_limit', name);
    assert.match(why, /cooked dishes containing meat or fish are held to the raw/);
    assert.match(why, /record_ready_food/);
    // App-shaped untyped, category '' with a 4-day shelf life: the same raw clock.
    await assertFridgeClock(bridge(seed(appLot('app', name, '', { shelfLifeDays: 4 }))), 'app', days, name + ' (app)');
  }
});

test('MF-1: update_pantry_item cannot loosen a raw-named dish by typing it cooked, and refusals say why', async () => {
  // An untyped "Chicken Curry" reads as poultry (2 days); review 8 should-fix 1: typing it cooked (a
  // 4-day type) is refused, and the lot stays on the raw clock.
  const b = bridge(seed(appLot('curry', 'Chicken Curry', ''), appLot('old', 'Chicken Curry', '', { purchaseDate: DAY(-3), foodType: 'cooked' })));
  await updateRefused(b, { ingredientId: 'curry', foodType: 'cooked' }, 'food_type_conflict', 'untyped Chicken Curry -> cooked');
  b.setDay(3);
  assert.equal((await safetyOf(b, 'curry')).usable, false, 'still the raw clock');
  b.setDay(0);
  // Typed cooked, bought 3 days ago, past the raw clock: freezing it is refused with the cooked note.
  // TASK-103 (D-094, changed code): expired_cannot_freeze (was past_safety_limit), still with the cooked note.
  const why = await updateRefused(b, { ingredientId: 'old', storage: 'freezer' }, 'expired_cannot_freeze');
  assert.match(why, /foodType is "cooked", but the name "Chicken Curry" names raw poultry, fish or meat/);
  assert.match(why, /Ask the user whether it is cooked/);
});

// ── MF-2: bare meat words and INGREDIENT_DB-derived words ──────────────────────────────────────

test('MF-2: bare meat words read as raw meat; typed produce they are food_type_conflict', async () => {
  for (const [name, expected] of [['Raw meat', 'whole-cut/3'], ['Meat', 'whole-cut/3'], ['Meats', 'whole-cut/3'], ['Ground meat', 'ground/2'],
    ['Minced meat', 'ground/2'], ['Mince meat', 'ground/2'], ['Mixed meat', 'whole-cut/3'], ['Karne ng baka', 'whole-cut/3'], ['Karne ng baboy', 'whole-cut/3'],
    ['Karne', 'whole-cut/3'], ['Baboy adobo cut', 'whole-cut/3'], ['Hiniwang baka', 'whole-cut/3'], ['Meat for sinigang', 'whole-cut/3']]) {
    assert.equal(FoodSafety.stockIngredientEntry(name.toLowerCase()) ?? null, name === 'Karne' ? FoodSafety.stockIngredientEntry('karne') : null, 'fixture ' + name);
    if (name === 'Karne') continue; // an exact alias of Beef: the shared rules read it (3 days)
    await assertReadsAsMeat(name, expected, 'produce');
    await addRefused(bridge(), { name, storage: 'fridge', boughtDate: TODAY }, 'needs_food_type', name);
    const r = ok(await bridge().call('add_pantry_item', { name, foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY }), name);
    assert.equal(r.item.safety.daysLeft, Number(expected.split('/')[1]), name);
  }
  // Cleared: coconut / imitation / plant-based meat, meat tenderizer / substitute, meat-free.
  for (const [name, foodType] of [['Coconut meat', 'produce'], ['Young coconut meat', 'produce'], ['Imitation meat', 'pantry'], ['Plant-based meat', 'pantry'],
    ['Meat tenderizer', 'condiment'], ['Meat tenderiser', 'condiment'], ['Meat substitute', 'pantry'], ['Meat-free sausages', 'pantry'], ['Meatless burger', 'pantry']]) {
    await assertCleared(name, foodType);
  }
  // ...only for the word they belong to.
  await assertReadsAsMeat('Coconut meat and pork belly', 'whole-cut/3', 'produce');
  await assertReadsAsMeat('Meat tenderizer chicken', 'poultry/2', 'condiment');
});

test('MF-2: every INGREDIENT_DB raw-protein entry name and alias is a name word, at no more than its fridge limit', async () => {
  assert.ok(DB_DERIVED_RULES.length > 0, 'derived rules built');
  let checked = 0;
  for (const entry of FoodSafety.INGREDIENT_DB) {
    const shared = FoodSafety.pantryFridgeSafety({ name: entry.name, category: entry.category, storage: 'fridge', purchaseDate: TODAY }, TODAY);
    if (!shared || !['poultry', 'seafood', 'ground', 'whole-cut', 'raw-sausage', 'variety', 'cured-processed'].includes(shared.safetyClass)) continue;
    for (const value of [entry.name, ...(entry.aliases || [])]) {
      for (const part of value.toLowerCase().split(/[()/]/).map((p) => p.trim()).filter(Boolean)) {
        const name = 'Market ' + part + ' portion';
        assert.equal(FoodSafety.stockIngredientEntry(name.toLowerCase()), undefined, 'fixture: ' + name + ' unknown');
        const rule = unrecognizedSafetyRule(name);
        assert.ok(rule, name + ' reads as raw protein');
        assert.ok(rule.days <= shared.limitDays, name + ': ' + rule.days + ' <= ' + shared.limitDays);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 80, 'checked ' + checked + ' derived names');
  // The Filipino words the hand lists missed are caught through the DB.
  for (const [name, expected] of [['Baka strips', 'whole-cut/3'], ['Baboy cubes', 'whole-cut/3'], ['Sugpo heads', 'seafood/2'], ['Calamares rings', 'seafood/2'],
    ['Alimasag claws', 'seafood/1'], ['Tahong meat', 'seafood/1'], ['Atay strips', 'variety/1']]) {
    await assertReadsAsMeat(name, expected, 'produce');
  }
});

// ── Should-fix 1: known canned / shelf names in the fridge ─────────────────────────────────────

test('SF1: a known canned/shelf name whose words read as meat or fish needs foodType in the fridge; on the counter it does not', async () => {
  for (const [name, reads] of [['Tuna flakes', 'seafood'], ['Tuna in oil', 'seafood'], ['Tuna in water', 'seafood'], ['Corned beef', 'whole-cut'],
    ['Karne norte', 'whole-cut'], ['Beef cubes', 'whole-cut']]) {
    assert.ok(FoodSafety.stockIngredientEntry(name.toLowerCase()), 'fixture: ' + name + ' is known');
    assert.equal(FoodSafety.pantryFridgeSafety({ name, storage: 'fridge', purchaseDate: TODAY }, TODAY), null, 'fixture: no shared fridge rule');
    const why = await addRefused(bridge(), { name, storage: 'fridge', boughtDate: TODAY }, 'needs_food_type', name);
    assert.match(why, new RegExp('reads as ' + reads));
    assert.match(why, /opened can of it is "cooked"/);
    // Counter and freezer need no type, as before.
    ok(await bridge().call('add_pantry_item', { name, storage: 'counter' }), name + ' counter');
    ok(await bridge().call('add_pantry_item', { name, storage: 'freezer' }), name + ' freezer');
    // In the fridge a non-safety type conflicts; a safety type governs.
    await addRefused(bridge(), { name, foodType: 'pantry', storage: 'fridge', boughtDate: TODAY }, 'food_type_conflict', name);
    await addRefused(bridge(), { name, foodType: 'cooked', storage: 'fridge' }, 'needs_bought_date', name);
    const b = bridge();
    ok(await b.call('add_pantry_item', { name, foodType: 'cooked', storage: 'fridge', boughtDate: TODAY }), name + ' cooked');
    assert.equal(stored(b, NEW_ID).shelfLifeDays <= 4, true, name);
    await assertFridgeClock(b, NEW_ID, 4, name + ' typed cooked');
    const raw = ok(await bridge().call('add_pantry_item', { name, foodType: 'raw-seafood', storage: 'fridge', boughtDate: TODAY }), name + ' raw-seafood');
    assert.equal(raw.item.safety.daysLeft, 2);
    // A type on the counter is still no conflict (the counter rule is unchanged for known names).
    ok(await bridge().call('add_pantry_item', { name, foodType: 'pantry', storage: 'counter' }), name + ' pantry on the counter');
  }
  // Known canned names that do not read as meat, and fridge-stored known names, need nothing new.
  for (const name of ['Canned tuna', 'Sardines', 'Shrimp bagoong', 'Bagoong hipon', 'Drumstick leaves', 'Carabao mango', 'Sabaw ng baka', 'Fish sauce']) {
    ok(await bridge().call('add_pantry_item', { name, storage: 'fridge', boughtDate: TODAY }), name + ' fridge');
  }
});

test('SF1: update_pantry_item moves a known canned meat name into the fridge only with a foodType', async () => {
  const lot = { id: 'tuna', name: 'Tuna flakes', quantity: 1, unit: 'can', category: 'Protein', storage: 'counter', purchaseDate: TODAY, shelfLifeDays: 730 };
  const b = bridge(seed(lot));
  const why = await updateRefused(b, { ingredientId: 'tuna', storage: 'fridge' }, 'needs_food_type');
  assert.match(why, /reads as seafood/);
  await updateRefused(b, { ingredientId: 'tuna', storage: 'fridge', foodType: 'pantry' }, 'food_type_conflict');
  const moved = ok(await b.call('update_pantry_item', { ingredientId: 'tuna', storage: 'fridge', foodType: 'cooked' }), 'with cooked');
  assert.equal(stored(b, 'tuna').foodType, 'cooked');
  assert.equal(stored(b, 'tuna').shelfLifeDays, 4);
  assert.equal(moved.item.safety.daysLeft, 4);
  // A pantry type on the counter is not a conflict.
  const b2 = bridge(seed(lot));
  ok(await b2.call('update_pantry_item', { ingredientId: 'tuna', foodType: 'pantry' }), 'pantry on the counter');
});

// ── Should-fix 2: normalised names; mixed scripts refused ──────────────────────────────────────

test('SF2: underscores, camelCase, zero-width and full-width characters are read as plain words; the name is stored as given', async () => {
  assert.equal(normalizeNameForMatch('ChickenThighs'), 'chicken thighs');
  assert.equal(normalizeNameForMatch('Chicken_thighs'), 'chicken thighs');
  assert.equal(normalizeNameForMatch('Chic\u200Bken'), 'chicken');
  assert.equal(normalizeNameForMatch('\uFF43\uFF48\uFF49\uFF43\uFF4B\uFF45\uFF4E'), 'chicken');
  for (const name of ['Chicken_thighs', 'ChickenThighs', 'Chic\u200Bken', 'Chic\u00ADken', 'Chic\u2060ken', '\uFF43\uFF48\uFF49\uFF43\uFF4B\uFF45\uFF4E', '\uFF30\uFF4F\uFF52\uFF4B\uFF3F\uFF42\uFF45\uFF4C\uFF4C\uFF59', 'pork_Mince']) {
    assert.ok(reads(name), name + ' reads as raw protein');
    await addRefused(bridge(), { name, foodType: 'pantry', storage: 'counter' }, 'food_type_conflict', JSON.stringify(name));
    await addRefused(bridge(), { name, storage: 'fridge', boughtDate: TODAY }, 'needs_food_type', JSON.stringify(name));
    const b = bridge();
    ok(await b.call('add_pantry_item', { name, foodType: 'raw-meat', storage: 'fridge', boughtDate: TODAY }), JSON.stringify(name));
    assert.equal(stored(b, NEW_ID).name, name, 'stored exactly as given');
    // App-shaped, untyped: the read applies the name clock too.
    const r = bridge(seed(appLot('app', name, '')));
    const days = unrecognizedSafetyRule(name).days;
    r.setDay(days - 1);
    assert.equal((await safetyOf(r, 'app')).usable, true, JSON.stringify(name) + ' app-shaped D+' + (days - 1));
    r.setDay(days + 1);
    assert.equal((await safetyOf(r, 'app')).usable, false, JSON.stringify(name) + ' app-shaped past its name clock');
  }
  assert.equal(reads('Chicken_thighs'), 'poultry/2');
  assert.equal(reads('\uFF43\uFF48\uFF49\uFF43\uFF4B\uFF45\uFF4E'), 'poultry/2');
  // Plain words still clear as before after normalisation.
  await assertCleared('Chicken_stock');
  await assertCleared('\uFF23\uFF4F\uFF43\uFF4F\uFF4E\uFF55\uFF54\uFF2D\uFF45\uFF41\uFF54', 'produce');
});

test('SF2: a name mixing Latin with Cyrillic or Greek letters is unreadable_name (ask the user to retype)', async () => {
  const CYRILLIC_C = '\u0421';
  const GREEK_O = '\u03BF';
  for (const name of [CYRILLIC_C + 'hicken', 'P' + GREEK_O + 'rk belly', 'Beef ' + CYRILLIC_C + 'ubes', 'Mystery ' + GREEK_O + 'il']) {
    assert.equal(isUnreadableName(name), true, name);
    for (const args of [{}, { foodType: 'raw-poultry', storage: 'fridge', boughtDate: TODAY }, { foodType: 'pantry', storage: 'counter' }]) {
      const why = await addRefused(bridge(), Object.assign({ name }, args), 'unreadable_name', name);
      assert.match(why, /retype the name/);
    }
  }
  // All-Cyrillic, all-Greek and plain Latin (with accents) names are not refused for this.
  for (const name of ['Курица', 'Κ\u03BFτόπ\u03BFυλ\u03BF', 'Jalapeño peppers', 'Crème fraîche']) assert.equal(isUnreadableName(name), false, name);
  ok(await bridge().call('add_pantry_item', { name: 'Crème fraîche', foodType: 'dairy', storage: 'fridge' }), 'accents are Latin');
});

// ── Should-fix 3: new words ────────────────────────────────────────────────────────────────────

test('SF3: the new raw meat, poultry and fish words read as such', async () => {
  const WORDS = [
    ['Spareribs', 'whole-cut/3'], ['Pork tenderloin', 'whole-cut/3'], ['Tenderloin', 'whole-cut/3'], ['Ribeye', 'whole-cut/3'], ['Rib eye', 'whole-cut/3'],
    ['Drumsticks', 'poultry/2'], ['Wings', 'poultry/2'], ['Buffalo wing', 'poultry/2'], ['Thighs', 'poultry/2'],
    ['Breast', 'poultry/2'], ['Boneless skinless breasts', 'poultry/2'], ['Breast fillets', 'poultry/2'], ['Bone marrow', 'variety/2'],
    ['Soup bones', 'whole-cut/3'], ['Trotters', 'whole-cut/3'], ['Frog legs', 'seafood/2'], ['Crabmeat', 'seafood/2'], ['Crab meat', 'seafood/1'],
    ['Langoustines', 'seafood/2'], ['Abalone', 'seafood/2'], ['Uni', 'seafood/2'], ['Salmon roe', 'seafood/2'], ['Roe', 'seafood/2'], ['Ikura', 'seafood/2'],
    ['Sashimi', 'seafood/2'], ['Ceviche', 'seafood/2'], ['Beef tartare', 'fish-or-meat/2'], ['Tartare', 'fish-or-meat/2'], ['Carpaccio', 'fish-or-meat/2'],
    ['Lox', 'seafood/2'], ['Gravlax', 'seafood/2'], ['Surimi', 'seafood/2'], ['Kikiam', 'fish-or-meat/2'], ['Embutido', 'ground/2'],
    ['Hamonado', 'cured-processed/2'], ['Tinapa', 'seafood/2'], ['Sisig', 'variety/2'], ['Siomai', 'ground/2'], ['Lumpia filling', 'ground/2'],
    ['Shanghai filling', 'ground/2'], ['Lumpiang shanghai', 'ground/2'], ['Sapsap', 'seafood/2'], ['Tamban', 'seafood/2'], ['Dilis', 'seafood/2'],
    ['Dulong', 'seafood/2'], ['Espada', 'seafood/2'], ['Dalag', 'seafood/2'], ['Pampano', 'seafood/2'], ['Talakitok', 'seafood/2'], ['Bisugo', 'seafood/2'],
    ['Pollo', 'poultry/2'], ['Poulet', 'poultry/2'], ['Cerdo', 'whole-cut/3'], ['Pescado', 'seafood/2'], ['Camarones', 'seafood/2'],
    ['Chicken wings sauce', 'poultry/2'], ['Chicken_wings', 'poultry/2']
  ];
  for (const [name, expected] of WORDS) {
    assert.equal(FoodSafety.stockIngredientEntry(name.toLowerCase()), undefined, 'fixture: ' + name + ' is unknown');
    await assertReadsAsMeat(name, expected);
  }
  // Word-bounded, and the false friends stay clear.
  for (const [name, foodType] of [['Unicorn sprinkles', 'pantry'], ['Tartar sauce', 'condiment'], ['Breast milk', 'dairy'], ['Drumstick leaves', 'produce'],
    ['Malunggay drumsticks', 'produce'], ['Winged beans', 'produce'], ['Wing beans', 'produce'], ['Dried dilis', 'pantry'], ['Carabao mangoes', 'produce'],
    ['Roebuck tea', 'pantry'], ['Loxa honey', 'pantry']]) {
    await assertCleared(name, foodType, 'fridge');
  }
});

// ── Should-fix 4: canned / jarred / -style ─────────────────────────────────────────────────────

test('SF4: a raw word blocks the canned clear, jarred clears only fish, and -style never clears', async () => {
  for (const [name, expected] of [['Canned-style chicken', 'poultry/2'], ['Canned style chicken', 'poultry/2'], ['Tinned-style beef', 'whole-cut/3'],
    ['Jarred chicken', 'poultry/2'], ['Chicken (jarred)', 'poultry/2'], ['Chicken thighs in a jar', 'poultry/2'], ['Jarred liver spread', 'variety/1'],
    ['Jarred pork', 'whole-cut/3'], ['Canned raw chicken', 'poultry/2'], ['Raw canned chicken', 'poultry/2'], ['Fresh tuna (canned)', 'seafood/2'],
    ['Uncooked canned pork', 'whole-cut/3'], ['Tuna (canned) fresh', 'seafood/2']]) {
    await assertReadsAsMeat(name, expected);
  }
  for (const name of ['Jarred tuna', 'Tuna (jarred)', 'Anchovies in a jar', 'Jarred anchovies', 'Canned corned beef', 'Canned chicken', 'Chicken (canned)',
    'Tinned mackerel', 'Canned pork and beans', 'Canned liver spread']) {
    await assertCleared(name);
  }
});
