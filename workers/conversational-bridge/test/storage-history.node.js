// TASK-103 (D-094): storage history and thaw rules. The bought date never moves on a freeze or thaw;
// fridge days used before freezing still count after a thaw; the thaw method sets how long it keeps;
// unknown history is asked for (needs_storage_history) or read conservatively. App and chat read the
// same answer: the shared clock (shared/foodSafety.js) and the bridge read (get_inventory) agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import * as pantryItems from '../src/operations/pantryItems.js';
import { testEnv } from './support/fixtures.js';
import { createFakeFirestore } from './support/fakeFirestore.js';
import '../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const NOW = 1_800_000_000;
// 03:04 UTC = 11:04 in Asia/Manila: the household day is 2026-11-27.
const CLOCK_MS = Date.parse('2026-11-27T03:04:05.678Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = '2026-11-27';
const OWNER = 'test-owner-subject';
const DAY = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
const HISTORY_FIELDS = ['fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod'];

function lot(id, name, extra = {}) {
  return Object.assign({ id, name, quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'fridge', purchaseDate: TODAY,
    shelfLifeDays: 2, updatedAt: '2026-11-20T00:00:00.000Z' }, extra);
}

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
function nextId(prefix = 'history') {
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
  const random = () => { draws += 1; return (0.123456789 + draws / 100) % 1; };
  const deps = { nowSeconds: NOW, now: () => CLOCK_MS, random, fetchImpl, cryptoImpl: globalThis.crypto };
  const raw = (name, args) => routeRequest(rpc('tools/call', { name, arguments: args }), testEnv(), deps, context()).then(messageOf);
  const call = (name, args) => raw(name, Object.assign({ requestId: nextId(), expectedRevision: fake.store.fields.version }, args));
  const snapshot = () => JSON.stringify({ store: fake.store, requests: [...fake.requests.entries()] });
  // The household day D+n (same time of day).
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

// Every refusal: the code first, zero commits, nothing written, and the requestId unspent.
async function refusedCall(b, tool, args, code, label = '') {
  const requestId = nextId('refused');
  const before = b.snapshot();
  const commits = b.commits();
  const message = await b.raw(tool, Object.assign({ requestId, expectedRevision: b.fake.store.fields.version }, args));
  assert.equal(message.result.isError, true, label + ' expected ' + code + ': ' + JSON.stringify(message.result.structuredContent || text(message)));
  assert.match(text(message), code instanceof RegExp ? code : new RegExp('^' + code + ': '), label + ': ' + text(message));
  assert.equal(b.commits(), commits, label + ' ' + code + ': no commit');
  assert.equal(b.snapshot(), before, label + ' ' + code + ': nothing written');
  assert.equal(b.fake.requests.has(requestId), false, label + ' ' + code + ': requestId unspent');
  return text(message);
}

const updateRefused = (b, args, code, label) => refusedCall(b, 'update_pantry_item', args, code, label || args.ingredientId);
const addRefused = (b, args, code, label) => refusedCall(b, 'add_pantry_item', args, code, label || args.name);

// A refusal before any Firestore access (the arguments alone are wrong).
async function refusedBeforeFirestore(tool, args, pattern) {
  const calls = { fetch: 0 };
  const deps = { nowSeconds: NOW, now: () => CLOCK_MS, fetchImpl: async () => { calls.fetch += 1; throw new Error('fetch reached'); }, cryptoImpl: globalThis.crypto };
  const message = await messageOf(await routeRequest(rpc('tools/call', { name: tool, arguments: Object.assign({ requestId: nextId(), expectedRevision: 5 }, args) }), testEnv(), deps, context()));
  assert.equal(message.result.isError, true, JSON.stringify(args));
  assert.equal(calls.fetch, 0, JSON.stringify(args) + ': no Firestore access');
  if (pattern) assert.match(text(message), pattern);
}

function stored(b, id) {
  return b.fake.store.fields.pantry.find((p) => String(p.id) === id);
}

async function safetyOf(b, id) {
  const read = ok(await b.raw('get_inventory', {}), 'get_inventory');
  const item = read.items.find((i) => i.ingredientId === id);
  assert.ok(item, id + ' listed');
  return item.safety;
}

function strip(record) {
  const out = Object.assign({}, record);
  HISTORY_FIELDS.forEach((key) => delete out[key]);
  return out;
}

// ── Shared clock (D-094 item 3), hand-computed ───────────────────────────────────────────────

test('shared clock: complete history counts fridgeDaysUsed plus the days since fridgeSince, against the D-089 limit', () => {
  // Chicken Breast: poultry, 2-day limit. Bought 30 days ago, 1 fridge day before freezing, thawed yesterday.
  const p = lot('c', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 1, fridgeSince: DAY(-1), thawMethod: 'fridge' });
  assert.deepEqual(FoodSafety.pantryFridgeSafety(p, TODAY), { daysLeft: 0, limitDays: 2, safetyClass: 'poultry' });
  assert.equal(FoodSafety.pantryLotAvailable(p, TODAY), true, 'day 2 of 2 is usable (same convention as the bought date)');
  assert.equal(FoodSafety.pantryDateSignal(p, DAY(1)).kind, 'expired');
  assert.equal(FoodSafety.pantryDateSignal(p, DAY(1)).safety, 'past-limit');
  // The same lot without history: the purchase-date clock, 28 days past.
  assert.equal(FoodSafety.pantryFridgeSafety(strip(p), TODAY).daysLeft, -28);
  // The history start: fridgeSince minus the days used.
  const history = FoodSafety.pantryFridgeHistory(p, TODAY);
  assert.equal(history.daysUsed, 2);
  assert.equal(history.startDay, FoodSafety.stockCalendarDay(DAY(-2)));
  // The estimate counts from the same start (2-day shelf life: 0 left).
  assert.equal(FoodSafety.pantryDaysLeft(p, TODAY), 0);
});

test('shared clock: fridgeDaysUsed at the limit is expired (unsafe-before-freeze) in the fridge, the freezer and with incomplete history', () => {
  for (const extra of [
    { storage: 'fridge', fridgeDaysUsed: 2, fridgeSince: TODAY, thawMethod: 'fridge' },
    { storage: 'freezer', fridgeDaysUsed: 2, frozenOn: DAY(-3) },
    { storage: 'fridge', fridgeDaysUsed: 3 }
  ]) {
    const p = lot('c', 'Chicken Breast', Object.assign({ purchaseDate: DAY(-1) }, extra));
    const signal = FoodSafety.pantryDateSignal(p, TODAY);
    assert.equal(signal.kind, 'expired', JSON.stringify(extra));
    assert.equal(signal.safety, 'unsafe-before-freeze', JSON.stringify(extra));
    assert.ok(signal.daysLeft < 0, JSON.stringify(extra));
    assert.equal(FoodSafety.pantryLotAvailable(p, TODAY), false, JSON.stringify(extra));
  }
  // One day below the limit, frozen: not expired by history (frozen food is quality only).
  assert.equal(FoodSafety.pantryLotAvailable(lot('c', 'Chicken Breast', { storage: 'freezer', fridgeDaysUsed: 1, frozenOn: TODAY }), TODAY), true);
});

test('shared clock: a cold-water or microwave thaw is usable on fridgeSince only', () => {
  for (const method of ['cold-water', 'microwave']) {
    const p = lot('c', 'Pork Chop', { purchaseDate: DAY(-20), fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: method, shelfLifeDays: 3 });
    const today = FoodSafety.pantryDateSignal(p, TODAY);
    assert.equal(today.kind, 'use-soon', method);
    assert.equal(today.daysLeft, 0, method + ': the estimate ends on the thaw day too');
    assert.equal(FoodSafety.pantryLotAvailable(p, TODAY), true, method);
    const tomorrow = FoodSafety.pantryDateSignal(p, DAY(1));
    assert.equal(tomorrow.kind, 'expired', method);
    assert.equal(tomorrow.safety, 'past-limit', method);
    assert.equal(FoodSafety.pantryLotAvailable(p, DAY(1)), false, method);
  }
});

test('shared clock: incomplete, invalid or conflicting history falls back to the bought-date clock', () => {
  const base = lot('c', 'Chicken Breast', { purchaseDate: DAY(-10) });
  for (const fields of [
    { fridgeSince: TODAY, thawMethod: 'fridge' },
    { fridgeDaysUsed: -1, fridgeSince: TODAY },
    { fridgeDaysUsed: 0.5, fridgeSince: TODAY },
    { fridgeDaysUsed: '0', fridgeSince: TODAY },
    { fridgeDaysUsed: 0, fridgeSince: DAY(1) },
    { fridgeDaysUsed: 0, fridgeSince: '2026-02-30' },
    { fridgeDaysUsed: 0, fridgeSince: DAY(-11) },
    { fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: 'sun' },
    { fridgeDaysUsed: 0 }
  ]) {
    const p = Object.assign({}, base, fields);
    assert.equal(FoodSafety.pantryFridgeHistory(p, TODAY), null, JSON.stringify(fields));
    assert.deepEqual(FoodSafety.pantryDateSignal(p, TODAY), FoodSafety.pantryDateSignal(base, TODAY), JSON.stringify(fields));
    assert.equal(FoodSafety.pantryLotAvailable(p, TODAY), false, JSON.stringify(fields));
  }
  // No bought date: never a history read.
  const undated = lot('c', 'Chicken Breast', { purchaseDate: undefined, fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: 'fridge' });
  assert.equal(FoodSafety.pantryDateSignal(undated, TODAY).safety, 'unknown-date');
});

// ── add_pantry_item into the freezer (D-094 item 4) ────────────────────────────────────────

test('add_pantry_item: a safety lot into the freezer gets frozenOn today; an earlier bought day needs fridgeDaysBeforeFreeze', async () => {
  const b = bridge();
  const today = ok(await b.call('add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: TODAY, quantity: 1, unit: 'kg' }));
  assert.deepEqual(today.item.storageHistory, { fridgeDaysUsed: 0, fridgeSince: null, frozenOn: TODAY, thawMethod: null });
  const why = await addRefused(b, { name: 'Tilapia', storage: 'freezer', boughtDate: DAY(-2) }, 'needs_storage_history');
  assert.match(why, /Ask the user how many days it was in the fridge before it was frozen/);
  assert.match(why, /never guess/);
  const earlier = ok(await b.call('add_pantry_item', { name: 'Tilapia', storage: 'freezer', boughtDate: DAY(-2), fridgeDaysBeforeFreeze: 1 }));
  const record = stored(b, earlier.item.ingredientId);
  assert.equal(record.purchaseDate, DAY(-2));
  assert.equal(record.fridgeDaysUsed, 1);
  assert.equal(record.frozenOn, TODAY);
  assert.equal('fridgeSince' in record, false);
  // A typed unknown name: the same rule.
  await addRefused(b, { name: 'Item X1', foodType: 'raw-meat', storage: 'freezer', boughtDate: DAY(-1) }, 'needs_storage_history');
  // A lot that is not a fridge safety lot keeps no history.
  const peas = ok(await b.call('add_pantry_item', { name: 'Item P1', foodType: 'produce', storage: 'freezer', boughtDate: DAY(-5) }));
  assert.equal(peas.item.storageHistory, null);
  assert.equal(HISTORY_FIELDS.some((key) => key in stored(b, peas.item.ingredientId)), false);
  // Arguments alone: fridgeDaysBeforeFreeze goes with the freezer and fits the days since purchase.
  await refusedBeforeFirestore('add_pantry_item', { name: 'Chicken Breast', storage: 'fridge', boughtDate: TODAY, fridgeDaysBeforeFreeze: 0 }, /goes with storage: "freezer"/);
  await refusedBeforeFirestore('add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: DAY(-1), fridgeDaysBeforeFreeze: 2 }, /more days than have passed/);
  await refusedBeforeFirestore('add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: DAY(-1), fridgeDaysBeforeFreeze: -1 });
});

// ── update_pantry_item: freeze (fridge -> freezer) ──────────────────────────────────────────

test('freeze: the fridge stint is added to fridgeDaysUsed, frozenOn is today, fridgeSince is removed, the bought date stays', async () => {
  const b = bridge(seed(lot('c1', 'Chicken Breast', { purchaseDate: DAY(-1) }),
    lot('c2', 'Chicken Breast', { purchaseDate: DAY(-20), fridgeDaysUsed: 1, fridgeSince: DAY(-1), thawMethod: 'fridge' })));
  const first = ok(await b.call('update_pantry_item', { ingredientId: 'c1', storage: 'freezer' }));
  assert.deepEqual(first.item.storageHistory, { fridgeDaysUsed: 1, fridgeSince: null, frozenOn: TODAY, thawMethod: null });
  assert.equal(stored(b, 'c1').purchaseDate, DAY(-1));
  assert.equal(first.item.safety.usable, true);
  // A thawed lot refrozen: 1 before + 1 since the thaw.
  ok(await b.call('update_pantry_item', { ingredientId: 'c2', storage: 'freezer' }));
  const c2 = stored(b, 'c2');
  assert.equal(c2.fridgeDaysUsed, 2);
  assert.equal(c2.frozenOn, TODAY);
  assert.equal('fridgeSince' in c2, false);
  assert.equal(c2.purchaseDate, DAY(-20));
  // It used up its 2 days before this freeze: expired in the freezer too, and after any thaw.
  const read = await safetyOf(b, 'c2');
  assert.equal(read.status, 'expired');
  assert.equal(read.reason, 'unsafe-before-freeze');
  assert.match(read.label, /Used up its safe fridge time before it was frozen/);
});

test('expired_cannot_freeze: a lot past its limit, past its use-by or unsafe before an earlier freeze is refused', async () => {
  const b = bridge(seed(lot('past', 'Chicken Breast', { purchaseDate: DAY(-3) }),
    lot('useby', 'Chicken Breast', { dateMode: 'expiry', expiryDate: DAY(-1) }),
    lot('used', 'Chicken Breast', { purchaseDate: DAY(-10), fridgeDaysUsed: 2, fridgeSince: TODAY, thawMethod: 'fridge' }),
    lot('typed', 'Item X2', { foodType: 'raw-poultry', purchaseDate: DAY(-3) })));
  for (const id of ['past', 'useby', 'used', 'typed']) {
    const why = await updateRefused(b, { ingredientId: id, storage: 'freezer' }, 'expired_cannot_freeze');
    assert.match(why, /Freezing does not make it safe/, id);
    assert.match(why, /check the item in the app/, id);
  }
});

test('cook_before_refreezing: raw food thawed in cold water or the microwave is not refrozen; next day it is expired', async () => {
  for (const method of ['cold-water', 'microwave']) {
    const b = bridge(seed(lot('raw', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: method }),
      lot('dish', 'Leftover Adobo', { category: '', foodType: 'cooked', shelfLifeDays: 4, purchaseDate: DAY(-30), fridgeDaysUsed: 1, fridgeSince: TODAY, thawMethod: method })));
    const read = await safetyOf(b, 'raw');
    assert.equal(read.usable, true, method + ': usable on the thaw day');
    assert.equal(read.daysLeft, 0, method);
    assert.match(read.label, /cook it that day, never refreeze it raw/, method);
    const why = await updateRefused(b, { ingredientId: 'raw', storage: 'freezer' }, 'cook_before_refreezing');
    assert.match(why, /must be cooked before it goes back in the freezer/, method);
    assert.match(why, /record_ready_food/, method);
    // A cooked dish is not raw: it may go back in the freezer (D-094 refuses raw only).
    ok(await b.call('update_pantry_item', { ingredientId: 'dish', storage: 'freezer' }), method + ' cooked dish');
    b.setDay(1);
    const next = await safetyOf(b, 'raw');
    assert.equal(next.status, 'expired', method + ': next day');
    assert.equal(next.usable, false, method);
    await updateRefused(b, { ingredientId: 'raw', storage: 'freezer' }, 'expired_cannot_freeze', method + ' next day');
  }
});

// ── update_pantry_item: thaw (freezer -> fridge) ────────────────────────────────────────────

test('thaw: needs the method, then the day, then (no recorded freezing) fridgeDaysBeforeFreeze; each refusal says what to ask', async () => {
  const frozen = lot('f', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-40) });
  const b = bridge(seed(frozen));
  let why = await updateRefused(b, { ingredientId: 'f', storage: 'fridge' }, 'needs_thaw_method');
  assert.match(why, /Ask the user how it was thawed/);
  why = await updateRefused(b, { ingredientId: 'f', storage: 'fridge', thawedToday: true }, 'needs_thaw_method');
  why = await updateRefused(b, { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge' }, 'needs_thaw_date');
  assert.match(why, /thawedOn as the day it moved/);
  why = await updateRefused(b, { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(-2) }, 'needs_storage_history');
  assert.match(why, /frozen in the app/);
  assert.match(why, /fridgeDaysBeforeFreeze/);
  // Conflicting: 40 days since purchase cannot hold 39 fridge days before a thaw 2 days ago.
  why = await updateRefused(b, { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(-2), fridgeDaysBeforeFreeze: 39 }, 'needs_storage_history');
  assert.match(why, /cannot have used 39 fridge days/);
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(-1), fridgeDaysBeforeFreeze: 1 }));
  assert.equal(thawed.thawed, true);
  assert.deepEqual(thawed.item.storageHistory, { fridgeDaysUsed: 1, fridgeSince: DAY(-1), frozenOn: null, thawMethod: 'fridge' });
  assert.equal(stored(b, 'f').purchaseDate, DAY(-40), 'the bought date never moves');
  assert.equal(thawed.item.safety.daysLeft, 0, '1 before + 1 since the thaw = 2 of 2');
  assert.match(thawed.item.safety.label, /in the fridge since 2026-11-26 after 1 fridge day before freezing/);
});

test('thaw: bought_date_not_thaw, a future thaw day and a thaw before frozenOn or purchase are refused', async () => {
  const b = bridge(seed(lot('f', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-10), fridgeDaysUsed: 0, frozenOn: DAY(-3) })));
  const why = await updateRefused(b, { ingredientId: 'f', storage: 'fridge', boughtDate: TODAY }, 'bought_date_not_thaw');
  assert.match(why, /never changes the bought date/);
  assert.match(why, /thawedOn/);
  await refusedBeforeFirestore('update_pantry_item', { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedOn: TODAY, boughtDate: DAY(-1) }, /^bought_date_not_thaw: /);
  await refusedBeforeFirestore('update_pantry_item', { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(1) }, /after today/);
  await refusedBeforeFirestore('update_pantry_item', { ingredientId: 'f', storage: 'freezer', thawMethod: 'fridge' }, /goes with storage: "fridge"/);
  // A field error (thawedOn), not a coded refusal: it still writes nothing and says what to ask.
  const before = await updateRefused(b, { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(-4) }, /^The thaw day 2026-11-23 is before the day it was frozen \(2026-11-24\)\. Ask the user which day/);
  assert.match(before, /moved from the freezer to the fridge/);
  // A thaw field on a lot that is not in the freezer.
  const b2 = bridge(seed(lot('c', 'Chicken Breast')));
  await updateRefused(b2, { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, /thaw/);
});

test('thaw: recorded freezing history is kept; a larger user count is taken (stricter), never a smaller one', async () => {
  const b = bridge(seed(lot('f', 'Pork Chop', { storage: 'freezer', shelfLifeDays: 3, purchaseDate: DAY(-10), fridgeDaysUsed: 1, frozenOn: DAY(-8) }),
    lot('g', 'Pork Chop', { storage: 'freezer', shelfLifeDays: 3, purchaseDate: DAY(-10), fridgeDaysUsed: 1, frozenOn: DAY(-8) })));
  ok(await b.call('update_pantry_item', { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.equal(stored(b, 'f').fridgeDaysUsed, 1);
  assert.equal('frozenOn' in stored(b, 'f'), false);
  ok(await b.call('update_pantry_item', { ingredientId: 'g', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 0 }));
  assert.equal(stored(b, 'g').fridgeDaysUsed, 1, 'never fewer than recorded');
});

test('same-day freeze then thaw is allowed and keeps the fridge days', async () => {
  const b = bridge(seed(lot('c', 'Tilapia', { purchaseDate: DAY(-1) })));
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').frozenOn, TODAY);
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.deepEqual(thawed.item.storageHistory, { fridgeDaysUsed: 1, fridgeSince: TODAY, frozenOn: null, thawMethod: 'fridge' });
  assert.equal(thawed.item.safety.daysLeft, 1, 'the same day left as before the freeze');
  assert.equal(stored(b, 'c').purchaseDate, DAY(-1));
});

test('freeze-thaw cycles never extend fridge time: total fridge days reach the limit whatever the freezer time between', async () => {
  const b = bridge(seed(lot('c', 'Chicken Breast', { purchaseDate: TODAY })));
  b.setDay(1);
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));          // 1 fridge day
  b.setDay(20);
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  b.setDay(21);
  assert.equal((await safetyOf(b, 'c')).daysLeft, 0, 'day 2 of 2');
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));          // 2 fridge days: used up
  assert.equal((await safetyOf(b, 'c')).reason, 'unsafe-before-freeze');
  b.setDay(40);
  const back = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.equal(back.item.safety.status, 'expired');
  assert.equal(back.item.safety.reason, 'unsafe-before-freeze');
  assert.equal(stored(b, 'c').purchaseDate, TODAY);
});

// ── Undo, replay, revision ──────────────────────────────────────────────────────────────────

test('undo restores every history field exactly; a replay writes nothing; a stale expectedRevision writes nothing', async () => {
  const frozen = lot('f', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-5), fridgeDaysUsed: 1, frozenOn: DAY(-4) });
  const b = bridge(seed(frozen, lot('c', 'Chicken Breast', { purchaseDate: DAY(-1) })));
  const thawId = nextId('thaw');
  const args = { requestId: thawId, expectedRevision: 5, ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedToday: true };
  ok(await b.raw('update_pantry_item', args));
  const afterThaw = b.snapshot();
  const commits = b.commits();
  const replay = ok(await b.raw('update_pantry_item', args));
  assert.equal(replay.replayed, true);
  assert.equal(b.commits(), commits, 'replay: no commit');
  assert.equal(b.snapshot(), afterThaw);
  const stale = await b.raw('update_pantry_item', { requestId: nextId('stale'), expectedRevision: 5, ingredientId: 'c', storage: 'freezer' });
  assert.match(text(stale), /^revision_conflict: /);
  assert.equal(b.snapshot(), afterThaw, 'stale revision: nothing written');
  ok(await b.raw('undo_request', { requestId: thawId, undoRequestId: nextId('undo'), expectedRevision: 6 }));
  assert.deepEqual(stored(b, 'f'), Object.assign({}, frozen, { updatedAt: new Date(CLOCK_MS).toISOString() }));

  const freezeId = nextId('freeze');
  ok(await b.raw('update_pantry_item', { requestId: freezeId, expectedRevision: 7, ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 1);
  ok(await b.raw('undo_request', { requestId: freezeId, undoRequestId: nextId('undo'), expectedRevision: 8 }));
  const c = stored(b, 'c');
  assert.equal(HISTORY_FIELDS.some((key) => key in c), false, 'history fields the freeze added are removed again');
  assert.equal(c.storage, 'fridge');
});

test('freezing on the last usable fridge day uses up the limit: it reads unsafe-before-freeze, and undoing that freeze is refused', async () => {
  // Recorded for review (README "Known edge"): fridgeDaysUsed = limit is expired (D-094 item 3), so the
  // freezer read is stricter than the fridge read it replaced; the undo would read safer and is refused.
  const b = bridge(seed(lot('c', 'Chicken Breast', { purchaseDate: DAY(-2) })));
  assert.equal((await safetyOf(b, 'c')).usable, true, 'day 2 of 2 in the fridge');
  const freezeId = nextId('freeze');
  const frozen = ok(await b.raw('update_pantry_item', { requestId: freezeId, expectedRevision: 5, ingredientId: 'c', storage: 'freezer' }));
  assert.equal(frozen.item.storageHistory.fridgeDaysUsed, 2);
  assert.equal(frozen.item.safety.reason, 'unsafe-before-freeze');
  const before = b.snapshot();
  const message = await b.raw('undo_request', { requestId: freezeId, undoRequestId: nextId('undo'), expectedRevision: 6 });
  assert.match(text(message), /^unsafe_restore: /);
  assert.equal(b.snapshot(), before);
});

test('undo of a cold-water thaw is refused (it would refreeze raw food); nothing written', async () => {
  const b = bridge(seed(lot('f', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-5), fridgeDaysUsed: 0, frozenOn: DAY(-5) })));
  const thawId = nextId('thaw');
  ok(await b.raw('update_pantry_item', { requestId: thawId, expectedRevision: 5, ingredientId: 'f', storage: 'fridge', thawMethod: 'cold-water', thawedToday: true }));
  const before = b.snapshot();
  const message = await b.raw('undo_request', { requestId: thawId, undoRequestId: nextId('undo'), expectedRevision: 6 });
  assert.match(text(message), /^unsafe_restore: .*cold water/);
  assert.equal(b.snapshot(), before);
});

// ── Reads: bridge = shared, combined with the name / type clocks ───────────────────────────

test('get_inventory: a history lot reads as the shared rules read it; the name and type clocks still win when stricter', async () => {
  const known = lot('k', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 1, fridgeSince: TODAY, thawMethod: 'fridge' });
  // "Pork mince": the shared rule says 3 days (whole cut), the name clock 2 (ground).
  const mince = lot('m', 'Pork mince', { foodType: 'raw-meat', shelfLifeDays: 2, purchaseDate: DAY(-30), fridgeDaysUsed: 1, fridgeSince: DAY(-1), thawMethod: 'fridge' });
  // A typed name the shared rules do not know: the 2-day type clock, counted by history.
  const typed = lot('t', 'Item X3', { foodType: 'raw-seafood', purchaseDate: DAY(-30), fridgeDaysUsed: 0, fridgeSince: DAY(-1), thawMethod: 'fridge' });
  // Frozen, typed, used up before freezing: expired by the type clock in the freezer.
  const frozenTyped = lot('z', 'Item X4', { foodType: 'raw-poultry', storage: 'freezer', purchaseDate: DAY(-30), fridgeDaysUsed: 2, frozenOn: DAY(-20) });
  // Moved back to the fridge in the app (no fridgeSince): the bought-date clock.
  const appThawed = lot('a', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 0 });
  const b = bridge(seed(known, mince, typed, frozenTyped, appThawed));
  const k = await safetyOf(b, 'k');
  assert.equal(k.daysLeft, 1);
  assert.equal(k.usable, FoodSafety.pantryLotAvailable(known, TODAY));
  assert.equal(FoodSafety.pantryFridgeSafety(known, TODAY).daysLeft, 1);
  const m = await safetyOf(b, 'm');
  assert.equal(FoodSafety.pantryFridgeSafety(mince, TODAY).daysLeft, 1, 'fixture: the shared 3-day rule by history');
  assert.equal(m.daysLeft, 0, 'the 2-day ground clock by history');
  const t = await safetyOf(b, 't');
  assert.equal(t.daysLeft, FoodSafety.pantryFridgeClock(typed, 2, TODAY).daysLeft);
  assert.equal(t.daysLeft, 1);
  const z = await safetyOf(b, 'z');
  assert.equal(z.status, 'expired');
  assert.equal(z.reason, 'unsafe-before-freeze');
  const a = await safetyOf(b, 'a');
  assert.equal(a.status, 'expired');
  assert.equal(a.reason, 'past-safety-limit');
});

// ── Class-level property test (seeded) ─────────────────────────────────────────────────────

function mulberry32(seedValue) {
  let a = seedValue >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Every D-093 safety type, by a known name the shared rules place in that class and by a typed name
// only the bridge's type clock reads (the bridge read must equal the shared clock at that limit).
const PROPERTY_LOTS = [
  { type: 'raw-poultry', name: 'Chicken Breast', limit: 2, known: true },
  { type: 'raw-seafood', name: 'Tilapia', limit: 2, known: true },
  { type: 'raw-meat', name: 'Pork Chop', limit: 3, known: true },
  { type: 'cured-meat', name: 'Ham', limit: 3, known: true },
  { type: 'cooked', name: 'Leftover Adobo', limit: 4, known: false, shared: true },
  { type: 'raw-poultry', name: 'Item Q1', limit: 2, known: false },
  { type: 'raw-seafood', name: 'Item Q2', limit: 2, known: false },
  { type: 'raw-meat', name: 'Item Q3', limit: 3, known: false },
  { type: 'cured-meat', name: 'Item Q4', limit: 3, known: false },
  { type: 'cooked', name: 'Item Q5', limit: 4, known: false }
];
const SEQUENCES = 10_000;

test('property: ' + SEQUENCES + ' seeded freeze/thaw sequences - bought date fixed, expired by the limit, quick thaw one day, bridge = shared', () => {
  const rand = mulberry32(0x7A5C103);
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const counts = { sequences: 0, freezes: 0, thaws: {}, refusals: {}, expiredReads: 0, usableReads: 0, unsafeBeforeFreeze: 0, appFrozen: 0 };
  let nowMs = CLOCK_MS;

  for (let s = 0; s < SEQUENCES; s += 1) {
    const spec = PROPERTY_LOTS[s % PROPERTY_LOTS.length];
    const label = '#' + s + ' ' + spec.name;
    const pre = int(0, spec.limit);
    const start = pick(['fridge', 'freezer', 'app-freezer']);
    let record;
    const model = { storage: start === 'fridge' ? 'fridge' : 'freezer', usedBefore: 0, stintStart: null, quick: false, frozenDay: 0, recorded: start !== 'app-freezer' };
    if (start === 'app-freezer') {
      // Frozen in the app: no storage history at all.
      record = { id: 'lot-' + s, name: spec.name, category: spec.type === 'cooked' ? '' : 'Protein', storage: 'freezer', purchaseDate: DAY(-pre),
        shelfLifeDays: spec.limit, quantity: 1, unit: 'kg' };
      if (!spec.known) record.foodType = spec.type;
      model.frozenDay = -pre;
      counts.appFrozen += 1;
    } else {
      const args = { name: spec.name, storage: model.storage, boughtDate: DAY(-pre), quantity: 1, unit: 'kg' };
      if (!spec.known) args.foodType = spec.type;
      if (model.storage === 'freezer') {
        model.usedBefore = pre > 0 ? int(0, pre) : 0;
        if (pre > 0) args.fridgeDaysBeforeFreeze = model.usedBefore;
      } else {
        model.stintStart = -pre;
      }
      record = pantryItems.addPantryItem([], {}, args, { today: DAY(0), nowMs, random: rand }).record;
    }
    const purchase = record.purchaseDate;
    let day = 0;

    const modelExpired = (d) => {
      if (model.usedBefore >= spec.limit) return true;
      if (model.storage !== 'fridge') return false;
      return model.usedBefore + d - model.stintStart > spec.limit || (model.quick && d > model.stintStart);
    };
    const modelDaysLeft = (d) => {
      let left = spec.limit - (model.usedBefore + d - model.stintStart);
      if (model.quick) left = Math.min(left, model.stintStart - d);
      return left;
    };
    const check = (d) => {
      assert.equal(record.purchaseDate, purchase, label + ': the bought date never changes');
      const today = DAY(d);
      const bridgeRead = pantryItems.readBackItem(record, today).safety;
      const expired = modelExpired(d);
      assert.equal(bridgeRead.status === 'expired', expired, label + ' day ' + d + ': expired by the model ' + JSON.stringify({ model, bridgeRead, record }));
      assert.equal(bridgeRead.usable, !expired, label + ' day ' + d + ': usable');
      if (!expired && model.storage === 'fridge') assert.equal(bridgeRead.daysLeft, modelDaysLeft(d), label + ' day ' + d + ': days left');
      if (expired) counts.expiredReads += 1; else counts.usableReads += 1;
      if (bridgeRead.reason === 'unsafe-before-freeze') counts.unsafeBeforeFreeze += 1;
      // Bridge read = shared read: the shared module for a name it places, else the shared clock at the type limit.
      let sharedExpired;
      if (spec.known || spec.shared) {
        const signal = FoodSafety.pantryDateSignal(record, today);
        sharedExpired = signal.kind === 'expired';
        assert.equal(FoodSafety.pantryLotAvailable(record, today) && !sharedExpired, bridgeRead.usable, label + ' day ' + d + ': shared availability');
      } else {
        const clock = FoodSafety.pantryFridgeClock(record, spec.limit, today);
        sharedExpired = clock.unsafeBeforeFreeze || (model.storage === 'fridge' && (clock.daysLeft == null || clock.daysLeft < 0));
      }
      assert.equal(sharedExpired, bridgeRead.status === 'expired', label + ' day ' + d + ': bridge = shared');
    };

    check(day);
    const steps = int(1, 6);
    for (let step = 0; step < steps; step += 1) {
      const gap = int(0, 10);
      day += gap;
      nowMs += 1000;
      check(day);
      const opts = { today: DAY(day), nowMs };
      if (model.storage === 'fridge') {
        if (rand() < 0.4) continue;
        const expect = modelExpired(day) ? 'expired_cannot_freeze' : (model.quick && spec.type !== 'cooked' ? 'cook_before_refreezing' : null);
        let result;
        try {
          result = pantryItems.updatePantryItem([record], {}, { ingredientId: record.id, storage: 'freezer' }, opts);
        } catch (error) {
          const code = String(error.message).split(':')[0];
          assert.equal(code, expect, label + ' freeze day ' + day + ': ' + error.message);
          counts.refusals[code] = (counts.refusals[code] || 0) + 1;
          continue;
        }
        assert.equal(expect, null, label + ' freeze day ' + day + ' should be refused ' + expect);
        record = result.record;
        model.usedBefore += day - model.stintStart;
        model.storage = 'freezer';
        model.frozenDay = day;
        model.quick = false;
        assert.equal(record.fridgeDaysUsed, model.usedBefore, label + ': fridgeDaysUsed after the freeze');
        assert.equal(record.frozenOn, DAY(day), label + ': frozenOn');
        counts.freezes += 1;
      } else {
        if (rand() < 0.2) continue;
        const method = pick(FoodSafety.THAW_METHODS);
        const back = int(0, Math.min(gap, day - Math.max(model.frozenDay, -pre)));
        const thawDay = day - back;
        const args = { ingredientId: record.id, storage: 'fridge', thawMethod: method };
        if (back === 0 && rand() < 0.5) args.thawedToday = true; else args.thawedOn = DAY(thawDay);
        let given = null;
        if (!model.recorded) {
          // First without the history: needs_storage_history, nothing changed.
          assert.throws(() => pantryItems.updatePantryItem([record], {}, args, opts), /^ValidationError: needs_storage_history: |needs_storage_history: /);
          counts.refusals.needs_storage_history = (counts.refusals.needs_storage_history || 0) + 1;
          given = int(0, Math.max(0, model.frozenDay + pre));
          args.fridgeDaysBeforeFreeze = given;
        }
        const after = { usedBefore: given != null ? given : model.usedBefore, stintStart: thawDay, quick: FoodSafety.QUICK_THAW_METHODS.includes(method) };
        let result;
        try {
          result = pantryItems.updatePantryItem([record], {}, args, opts);
        } catch (error) {
          // Only a name the shared rules do not place is refused, and only when the thawed lot would read past its clock.
          const code = String(error.message).split(':')[0];
          const saved = Object.assign({}, model);
          Object.assign(model, after, { storage: 'fridge' });
          const expiredAfter = modelExpired(day);
          Object.assign(model, saved);
          assert.ok(code === 'past_safety_limit' && !spec.known && !spec.shared && expiredAfter, label + ' thaw day ' + day + ': ' + error.message);
          counts.refusals[code] = (counts.refusals[code] || 0) + 1;
          continue;
        }
        record = result.record;
        Object.assign(model, after, { storage: 'fridge', recorded: true });
        assert.equal(record.fridgeSince, DAY(thawDay), label + ': fridgeSince');
        assert.equal(record.fridgeDaysUsed, model.usedBefore, label + ': fridgeDaysUsed kept');
        assert.equal(record.thawMethod, method);
        assert.equal('frozenOn' in record, false);
        counts.thaws[method] = (counts.thaws[method] || 0) + 1;
      }
      check(day);
      // A cold-water / microwave thaw is expired the next day.
      if (model.storage === 'fridge' && model.quick) {
        assert.equal(modelExpired(Math.max(day, model.stintStart + 1)), true);
        check(Math.max(day, model.stintStart + 1));
      }
    }
    counts.sequences += 1;
  }
  // Not vacuous: every branch was reached many times (seed 0x7A5C103 reaches about 700 freezes,
  // 1,700-2,400 thaws per method, 70 cook_before_refreezing, 13,000 expired_cannot_freeze).
  assert.equal(counts.sequences, SEQUENCES);
  assert.ok(counts.freezes > 500, JSON.stringify(counts));
  for (const method of FoodSafety.THAW_METHODS) assert.ok(counts.thaws[method] > 1000, JSON.stringify(counts));
  for (const code of ['expired_cannot_freeze', 'needs_storage_history']) assert.ok(counts.refusals[code] > 1000, JSON.stringify(counts));
  assert.ok(counts.refusals.cook_before_refreezing > 50, JSON.stringify(counts));
  assert.ok(counts.expiredReads > 1000 && counts.usableReads > 1000 && counts.unsafeBeforeFreeze > 100, JSON.stringify(counts));
});
