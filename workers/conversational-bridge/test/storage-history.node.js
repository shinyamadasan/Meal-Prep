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
import { createFakeFirestore, simulateAppWrite } from './support/fakeFirestore.js';
import { historyMayBeIncomplete, stampHistoryWrite } from '../src/operations/historyStamp.js';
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

// A stored lot. One carrying storage history is, by default, as chat last wrote it: historyAt equals
// its updatedAt (historyStamp.js). A fixture for a lot the app has changed since passes APP_TOUCHED.
const STAMP = '2026-11-20T00:00:00.000Z';
const APP_TOUCHED = { historyAt: '2026-11-19T00:00:00.000Z' };
function lot(id, name, extra = {}) {
  const record = Object.assign({ id, name, quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'fridge', purchaseDate: TODAY,
    shelfLifeDays: 2, updatedAt: STAMP }, extra);
  if (HISTORY_FIELDS.some((key) => key in extra) && !('historyAt' in extra)) record.historyAt = record.updatedAt;
  return record;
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

test('shared clock: fridgeDaysUsed past the limit is expired (unsafe-before-freeze) in the fridge, the freezer and with incomplete history', () => {
  for (const extra of [
    { storage: 'fridge', fridgeDaysUsed: 3, fridgeSince: TODAY, thawMethod: 'fridge' },
    { storage: 'freezer', fridgeDaysUsed: 3, frozenOn: DAY(-3) },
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
  // D-094 addendum (S2): exactly the limit is not past it. Frozen on the last usable day: usable in
  // the freezer, and 0 days left (use today) on the thaw day; expired the day after.
  const atLimit = lot('c', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-10), fridgeDaysUsed: 2, frozenOn: DAY(-8) });
  assert.equal(FoodSafety.pantryLotAvailable(atLimit, TODAY), true);
  assert.equal(FoodSafety.pantryDateSignal(atLimit, TODAY).safety, undefined);
  const thawedAtLimit = Object.assign({}, atLimit, { storage: 'fridge', fridgeSince: TODAY, thawMethod: 'fridge' });
  delete thawedAtLimit.frozenOn;
  assert.equal(FoodSafety.pantryDateSignal(thawedAtLimit, TODAY).daysLeft, 0);
  assert.equal(FoodSafety.pantryLotAvailable(thawedAtLimit, TODAY), true);
  assert.equal(FoodSafety.pantryDateSignal(thawedAtLimit, DAY(1)).safety, 'past-limit');
  assert.equal(FoodSafety.pantryFridgeClock(thawedAtLimit, 2, TODAY).unsafeBeforeFreeze, false);
  assert.equal(FoodSafety.pantryFridgeClock(Object.assign({}, thawedAtLimit, { fridgeDaysUsed: 3 }), 2, TODAY).unsafeBeforeFreeze, true);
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

test('shared clock (S3): a bought date later than fridgeSince or frozenOn reads the stricter of the history and bought-date clocks', () => {
  // fridgeSince 2 days ago, bought yesterday: the history (2 days) is stricter than the bought date (1).
  const since = lot('c', 'Chicken Breast', { purchaseDate: DAY(-1), fridgeDaysUsed: 0, fridgeSince: DAY(-2), thawMethod: 'fridge' });
  assert.equal(FoodSafety.pantryFridgeHistory(since, TODAY).conflict, true);
  assert.equal(FoodSafety.pantryFridgeSafety(since, TODAY).daysLeft, 0, 'not the bought-date clock\'s 1');
  assert.equal(FoodSafety.pantryDaysLeft(since, TODAY), 0, 'the estimate counts from the earlier start too');
  // frozenOn 5 days ago, bought 2 days ago, thawed today: the bought date (2 days) is stricter than the history (0).
  const frozen = lot('c', 'Chicken Breast', { purchaseDate: DAY(-2), fridgeDaysUsed: 0, frozenOn: DAY(-5), fridgeSince: TODAY, thawMethod: 'fridge' });
  assert.equal(FoodSafety.pantryFridgeHistory(frozen, TODAY).daysUsed, 2);
  assert.equal(FoodSafety.pantryFridgeSafety(frozen, TODAY).daysLeft, 0, 'not the history\'s 2');
  // A conflicting quick thaw is still usable on its thaw day only (it used to read 2 days by purchase).
  const quick = lot('c', 'Chicken Breast', { purchaseDate: TODAY, fridgeDaysUsed: 0, fridgeSince: DAY(-1), thawMethod: 'cold-water' });
  assert.equal(FoodSafety.pantryLotAvailable(quick, TODAY), false);
  // Not conflicting: frozen on the bought day. The history clock alone.
  const same = lot('c', 'Chicken Breast', { purchaseDate: DAY(-1), fridgeDaysUsed: 0, frozenOn: DAY(-1), fridgeSince: TODAY, thawMethod: 'fridge' });
  assert.equal(FoodSafety.pantryFridgeHistory(same, TODAY).conflict, undefined);
  assert.equal(FoodSafety.pantryFridgeSafety(same, TODAY).daysLeft, 2);
});

// ── add_pantry_item into the freezer (D-094 item 4) ────────────────────────────────────────

test('add_pantry_item: a safety lot into the freezer gets frozenOn today; an earlier bought day needs fridgeDaysBeforeFreeze', async () => {
  const b = bridge();
  const today = ok(await b.call('add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: TODAY, quantity: 1, unit: 'kg' }));
  assert.deepEqual(today.item.storageHistory, { fridgeDaysUsed: 0, fridgeSince: null, frozenOn: TODAY, thawMethod: null });
  const why = await addRefused(b, { name: 'Tilapia', storage: 'freezer', boughtDate: DAY(-2) }, 'needs_storage_history');
  assert.match(why, /Ask the user how many days it was in the fridge before it was frozen/);
  // Review 3 (should-fix 1): the same range convention as every other question, 0 .. (days since bought + 1).
  assert.match(why, /from 0 to 3 between /);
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
  await refusedBeforeFirestore('add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: DAY(-1), fridgeDaysBeforeFreeze: 3 }, /from 0 to 2, a day partly in the fridge/);
  await refusedBeforeFirestore('add_pantry_item', { name: 'Chicken Breast', storage: 'freezer', boughtDate: TODAY, fridgeDaysBeforeFreeze: 2 }, /from 0 to 1, a day partly in the fridge/);
  // The top of the range is accepted (bought yesterday: 2) and recorded as given.
  const top = ok(await b.call('add_pantry_item', { name: 'Pork Chop', storage: 'freezer', boughtDate: DAY(-1), fridgeDaysBeforeFreeze: 2 }));
  assert.equal(stored(b, top.item.ingredientId).fridgeDaysUsed, 2);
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
  // A thawed lot refrozen: 1 before + 1 since the thaw = the 2-day limit, not past it (S2): usable.
  ok(await b.call('update_pantry_item', { ingredientId: 'c2', storage: 'freezer' }));
  const c2 = stored(b, 'c2');
  assert.equal(c2.fridgeDaysUsed, 2);
  assert.equal(c2.frozenOn, TODAY);
  assert.equal('fridgeSince' in c2, false);
  assert.equal(c2.purchaseDate, DAY(-20));
  assert.equal((await safetyOf(b, 'c2')).usable, true);
  // Thawed again today: 0 days left. Refrozen the same day: the thawed stint counts 1 day (S1), so
  // 3 days are used: expired in the freezer too, and after any thaw.
  b.setDay(3);
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'c2', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.equal(thawed.item.safety.daysLeft, 0);
  assert.equal(thawed.item.safety.usable, true);
  ok(await b.call('update_pantry_item', { ingredientId: 'c2', storage: 'freezer' }));
  assert.equal(stored(b, 'c2').fridgeDaysUsed, 3);
  const read = await safetyOf(b, 'c2');
  assert.equal(read.status, 'expired');
  assert.equal(read.reason, 'unsafe-before-freeze');
  assert.match(read.label, /Used up its safe fridge time before it was frozen/);
});

test('expired_cannot_freeze: a lot past its limit, past its use-by or unsafe before an earlier freeze is refused', async () => {
  const b = bridge(seed(lot('past', 'Chicken Breast', { purchaseDate: DAY(-3) }),
    lot('useby', 'Chicken Breast', { dateMode: 'expiry', expiryDate: DAY(-1) }),
    lot('used', 'Chicken Breast', { purchaseDate: DAY(-10), fridgeDaysUsed: 3, fridgeSince: TODAY, thawMethod: 'fridge' }),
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
  // Conflicting: bought D-40, thawed D-2: at most 39 days (both counted whole), so 40 is refused.
  why = await updateRefused(b, { ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(-2), fridgeDaysBeforeFreeze: 40 }, 'needs_storage_history');
  assert.match(why, /was bought on 2026-10-18 and is being thawed on 2026-11-25, so it can have been in the fridge on at most 39 days before that \(from 0 to 39\), not 40\./);
  assert.match(why, /from 0 to 39 between 2026-10-18 and the thaw day 2026-11-25/);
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

test('thaw: recorded freezing history is kept; a larger user count is taken (stricter); a smaller one never lowers it', async () => {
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
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));          // 2 fridge days: the limit
  assert.equal((await safetyOf(b, 'c')).usable, true, 'at the limit, not past it (S2)');
  b.setDay(40);
  const back = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.equal(back.item.safety.daysLeft, 0, 'use it today');
  // Refrozen the same day: the thawed stint counts 1 day (S1): 3 > 2, used up.
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 3);
  assert.equal((await safetyOf(b, 'c')).reason, 'unsafe-before-freeze');
  b.setDay(60);
  const again = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.equal(again.item.safety.status, 'expired');
  assert.equal(again.item.safety.reason, 'unsafe-before-freeze');
  assert.equal(stored(b, 'c').purchaseDate, TODAY);
});

test('S1: same-day thaw -> refreeze cycles each add a day; bought and frozen the same day adds 0', async () => {
  const b = bridge(seed(lot('c', 'Pork Chop', { shelfLifeDays: 3, purchaseDate: TODAY })));
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 0, 'bought and frozen today: 0');
  // 3-day limit: thawed after 0, 1, 2 and 3 used days it is usable (3 = the limit, 0 left); a 4th
  // refreeze makes 4 > 3.
  for (let cycle = 1; cycle <= 5; cycle += 1) {
    const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
    assert.equal(thawed.item.safety.usable, cycle <= 4, 'cycle ' + cycle + ': ' + (cycle - 1) + ' days used');
    assert.equal(thawed.item.safety.daysLeft, cycle <= 4 ? 4 - cycle : thawed.item.safety.daysLeft);
    if (cycle === 5) {
      assert.equal(thawed.item.safety.reason, 'unsafe-before-freeze');
      await updateRefused(b, { ingredientId: 'c', storage: 'freezer' }, 'expired_cannot_freeze', 'cycle 5');
      break;
    }
    ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
    assert.equal(stored(b, 'c').fridgeDaysUsed, cycle, 'cycle ' + cycle);
  }
  assert.equal(stored(b, 'c').purchaseDate, TODAY);
  // The app moved a chat-frozen lot out (frozenOn stays, no fridgeSince) and chat refreezes it the
  // same day: that stint began with a thaw too, so it adds 1.
  const b2 = bridge(seed(lot('a', 'Pork Chop', Object.assign({ shelfLifeDays: 3, purchaseDate: TODAY, fridgeDaysUsed: 1, frozenOn: TODAY }, APP_TOUCHED))));
  ok(await b2.call('update_pantry_item', { ingredientId: 'a', storage: 'freezer' }));
  assert.equal(stored(b2, 'a').fridgeDaysUsed, 2);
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
  // The marker follows the restamp: the restored copy was in step, so it still is.
  const restamp = new Date(CLOCK_MS).toISOString();
  assert.deepEqual(stored(b, 'f'), Object.assign({}, frozen, { updatedAt: restamp, historyAt: restamp }));

  const freezeId = nextId('freeze');
  ok(await b.raw('update_pantry_item', { requestId: freezeId, expectedRevision: 7, ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 1);
  ok(await b.raw('undo_request', { requestId: freezeId, undoRequestId: nextId('undo'), expectedRevision: 8 }));
  const c = stored(b, 'c');
  assert.equal(HISTORY_FIELDS.some((key) => key in c), false, 'history fields the freeze added are removed again');
  assert.equal(c.storage, 'fridge');
});

test('S2: freezing on the last usable fridge day is allowed; the lot reads 0 left on its thaw day; that freeze can be undone', async () => {
  const b = bridge(seed(lot('c', 'Chicken Breast', { purchaseDate: DAY(-2) }), lot('d', 'Chicken Breast', { purchaseDate: DAY(-2) })));
  assert.equal((await safetyOf(b, 'c')).usable, true, 'day 2 of 2 in the fridge');
  const freezeId = nextId('freeze');
  const frozen = ok(await b.raw('update_pantry_item', { requestId: freezeId, expectedRevision: 5, ingredientId: 'c', storage: 'freezer' }));
  assert.equal(frozen.item.storageHistory.fridgeDaysUsed, 2);
  assert.equal(frozen.item.safety.usable, true);
  ok(await b.raw('undo_request', { requestId: freezeId, undoRequestId: nextId('undo'), expectedRevision: 6 }));
  assert.equal(stored(b, 'c').storage, 'fridge');
  assert.equal(HISTORY_FIELDS.some((key) => key in stored(b, 'c')), false);
  ok(await b.call('update_pantry_item', { ingredientId: 'd', storage: 'freezer' }));
  b.setDay(9);
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'd', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.equal(thawed.item.safety.daysLeft, 0);
  assert.equal(thawed.item.safety.usable, true);
  b.setDay(10);
  assert.equal((await safetyOf(b, 'd')).reason, 'past-safety-limit');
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

// ── TASK-103 STRICT review 1 (D-094 addendum) ──────────────────────────────────────────────

// An undo_request refusal: unsafe_restore, nothing written, no commit, the undoRequestId unspent.
async function undoRefused(b, requestId, pattern) {
  const undoRequestId = nextId('undo');
  const before = b.snapshot();
  const commits = b.commits();
  const message = await b.raw('undo_request', { requestId, undoRequestId, expectedRevision: b.fake.store.fields.version });
  assert.match(text(message), /^unsafe_restore: /);
  if (pattern) assert.match(text(message), pattern);
  assert.equal(b.commits(), commits, 'undo refused: no commit');
  assert.equal(b.snapshot(), before, 'undo refused: nothing written');
  assert.equal(b.fake.requests.has(undoRequestId), false, 'undo refused: undoRequestId unspent');
  return text(message);
}

test('MF-1: undoing a thaw after fridge days have passed since it is refused; a same-day undo still works', async () => {
  // Chicken Breast frozen D-20 (bought that day), thawed in the fridge on D0. Undo on D2 would put it
  // back in the freezer with 0 days used, so a re-thaw on D2 would read usable through D4.
  const frozen = lot('f', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-20), fridgeDaysUsed: 0, frozenOn: DAY(-20) });
  const b = bridge(seed(frozen));
  const thawId = nextId('thaw');
  ok(await b.raw('update_pantry_item', { requestId: thawId, expectedRevision: 5, ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  b.setDay(2);
  const why = await undoRefused(b, thawId, /in the fridge since 2026-11-27/);
  assert.match(why, /Ask the user where it is now/);
  assert.match(why, /update_pantry_item storage "freezer"/);
  // The way chat records a real refreeze: the 2 fridge days are counted.
  ok(await b.call('update_pantry_item', { ingredientId: 'f', storage: 'freezer' }));
  assert.equal(stored(b, 'f').fridgeDaysUsed, 2);

  // A thaw recorded today with yesterday's thaw day: fridge days have passed since it, refused too.
  const b2 = bridge(seed(frozen));
  const lateId = nextId('thaw');
  ok(await b2.raw('update_pantry_item', { requestId: lateId, expectedRevision: 5, ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(-1) }));
  await undoRefused(b2, lateId, /since 2026-11-26/);

  // Same day: the mistaken thaw is undone exactly.
  const b3 = bridge(seed(frozen));
  const sameId = nextId('thaw');
  ok(await b3.raw('update_pantry_item', { requestId: sameId, expectedRevision: 5, ingredientId: 'f', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  ok(await b3.raw('undo_request', { requestId: sameId, undoRequestId: nextId('undo'), expectedRevision: 6 }));
  assert.deepEqual(stored(b3, 'f'), Object.assign({}, frozen, { updatedAt: new Date(CLOCK_MS).toISOString(), historyAt: new Date(CLOCK_MS).toISOString() }));
  // The unit rule itself (both sides of the boundary).
  const current = lot('f', 'Chicken Breast', { purchaseDate: DAY(-20), fridgeDaysUsed: 0, fridgeSince: DAY(-1), thawMethod: 'fridge' });
  assert.match(pantryItems.unsafeRestoreReason(current, frozen, TODAY), /since 2026-11-26/);
  assert.equal(pantryItems.unsafeRestoreReason(Object.assign({}, current, { fridgeSince: TODAY }), frozen, TODAY), null);
});

test('MF-2: a chat-thawed lot refrozen in the app keeps its recorded days; the user\'s count for the unrecorded stint is added', async () => {
  // The app refroze a chat-thawed lot: fridgeDaysUsed and fridgeSince stay, no frozenOn.
  const appRefrozen = lot('r', 'Chicken Breast', Object.assign({ storage: 'freezer', purchaseDate: DAY(-10), fridgeDaysUsed: 1, fridgeSince: DAY(-5), thawMethod: 'fridge' }, APP_TOUCHED));
  const b = bridge(seed(appRefrozen, Object.assign({}, appRefrozen, { id: 'r2' }), Object.assign({}, appRefrozen, { id: 'r3' })));
  const why = await updateRefused(b, { ingredientId: 'r', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'needs_storage_history');
  assert.match(why, /was thawed on 2026-11-22/);
  assert.match(why, /went back into the freezer in the app/);
  assert.match(why, /Ask the user how many days it was in the fridge after it was thawed on 2026-11-22 before it went back into the freezer/);
  assert.match(why, /from 0 to 6\)/);
  // The count cannot run past the thaw (both days counted whole: 0..6), nor the thaw be before the earlier thaw.
  const past = await updateRefused(b, { ingredientId: 'r', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 7 }, 'needs_storage_history');
  assert.match(past, /was last thawed on 2026-11-22 and is being thawed again on 2026-11-27, so it can have been in the fridge on at most 6 days after that \(from 0 to 6\), not 7\./);
  await updateRefused(b, { ingredientId: 'r', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(-6), fridgeDaysBeforeFreeze: 0 }, /^The thaw day 2026-11-21 is before the day it was last thawed \(2026-11-22\)/);
  // The user says 0: the recorded day stays and the thawed stint counts at least 1 (S1): 2 used, 0 left.
  const zero = ok(await b.call('update_pantry_item', { ingredientId: 'r', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 0 }));
  assert.equal(stored(b, 'r').fridgeDaysUsed, 2, 'never lowered to the user\'s 0');
  assert.equal(zero.item.safety.daysLeft, 0);
  // The user says 2: 1 + 2 = 3 > 2, expired before freezing.
  const two = ok(await b.call('update_pantry_item', { ingredientId: 'r2', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 2 }));
  assert.equal(stored(b, 'r2').fridgeDaysUsed, 3);
  assert.equal(two.item.safety.reason, 'unsafe-before-freeze');
  assert.equal(stored(b, 'r2').purchaseDate, DAY(-10));
  // Recorded days with neither date: the user's count is added too.
  const bare = lot('n', 'Pork Chop', { storage: 'freezer', shelfLifeDays: 3, purchaseDate: DAY(-10), fridgeDaysUsed: 2 });
  const b2 = bridge(seed(bare));
  await updateRefused(b2, { ingredientId: 'n', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'needs_storage_history');
  ok(await b2.call('update_pantry_item', { ingredientId: 'n', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 1 }));
  assert.equal(stored(b2, 'n').fridgeDaysUsed, 3);
});

test('MF-3: raw food refrozen (in the app) after a cold-water or microwave thaw reads not usable and is never thawed again from chat', async () => {
  for (const method of ['cold-water', 'microwave']) {
    // Chat thawed it by `method` on D-3; the app put it back in the freezer the same day.
    const raw = lot('q', 'Chicken Breast', Object.assign({ storage: 'freezer', purchaseDate: DAY(-20), fridgeDaysUsed: 0, fridgeSince: DAY(-3), thawMethod: method }, APP_TOUCHED));
    const typed = lot('t', 'Item X5', Object.assign({ foodType: 'raw-poultry', storage: 'freezer', purchaseDate: DAY(-20), fridgeDaysUsed: 0, fridgeSince: DAY(-3), thawMethod: method }, APP_TOUCHED));
    const dish = lot('d', 'Leftover Adobo', Object.assign({ category: '', foodType: 'cooked', shelfLifeDays: 4, storage: 'freezer', purchaseDate: DAY(-20), fridgeDaysUsed: 0, fridgeSince: DAY(-3), thawMethod: method }, APP_TOUCHED));
    const b = bridge(seed(raw, typed, dish));
    for (const id of ['q', 't']) {
      const read = await safetyOf(b, id);
      assert.equal(read.status, 'expired', method + ' ' + id);
      assert.equal(read.reason, 'refrozen-after-quick-thaw', method + ' ' + id);
      assert.equal(read.usable, false, method + ' ' + id);
      assert.match(read.label, /Refrozen raw after a cold-water or microwave thaw - do not use/);
      // Refused before the method is asked for, and with every method.
      for (const thawMethod of [undefined, 'fridge', 'cold-water', 'microwave']) {
        const args = { ingredientId: id, storage: 'fridge', thawedToday: true };
        if (thawMethod) args.thawMethod = thawMethod;
        const why = await updateRefused(b, args, 'refrozen_after_quick_thaw', method + ' ' + id + ' ' + thawMethod);
        assert.match(why, /never refrozen raw/);
        assert.match(why, /Tell the user/);
      }
    }
    assert.equal(FoodSafety.pantryLotAvailable(raw, TODAY), false, 'the app reads it the same way');
    assert.equal(FoodSafety.pantryDateSignal(raw, TODAY).safety, 'refrozen-after-quick-thaw');
    // A cooked dish may be refrozen after a quick thaw; it thaws normally.
    assert.equal((await safetyOf(b, 'd')).usable, true, method + ' dish');
    const dishThawed = ok(await b.call('update_pantry_item', { ingredientId: 'd', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 0 }), method + ' dish');
    assert.equal(dishThawed.item.storageHistory.fridgeDaysUsed, 1, method + ' dish: the unrecorded thawed stint counts 1');
  }
  // A quick-thaw lot that chat itself froze later (a cooked dish: frozenOn after fridgeSince) is not flagged by the fields.
  assert.equal(FoodSafety.pantryRefrozenAfterQuickThaw({ storage: 'freezer', thawMethod: 'cold-water', fridgeSince: DAY(-3), frozenOn: DAY(-2) }), false);
  assert.equal(FoodSafety.pantryRefrozenAfterQuickThaw({ storage: 'freezer', thawMethod: 'cold-water', fridgeSince: DAY(-3), frozenOn: DAY(-3) }), true);
  assert.equal(FoodSafety.pantryRefrozenAfterQuickThaw({ storage: 'freezer', thawMethod: 'fridge', fridgeSince: DAY(-3) }), false);
});

test('S3: freezing a lot with conflicting history counts the stricter days', async () => {
  // Bought yesterday, but recorded in the fridge since 2 days ago: 2 days used, not 1.
  const b = bridge(seed(lot('c', 'Pork Chop', { shelfLifeDays: 3, purchaseDate: DAY(-1), fridgeDaysUsed: 0, fridgeSince: DAY(-2), thawMethod: 'fridge' })));
  const read = await safetyOf(b, 'c');
  assert.equal(read.daysLeft, 1);
  assert.match(read.label, /bought date is later than its storage history, so the stricter count is used/);
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 2);
  // A chat-frozen lot the app moved back to the fridge, whose bought date was later moved past its
  // frozenOn: the freeze counts every day since the recorded freeze (3), not since the bought date (1).
  // The app changed it since chat's freeze (it moved it out), so the freeze asks first (the stale-history
  // rule, same as the thaw); a lower answer never lowers that calendar count.
  const b2 = bridge(seed(lot('a', 'Pork Chop', Object.assign({ shelfLifeDays: 3, purchaseDate: DAY(-1), fridgeDaysUsed: 0, frozenOn: DAY(-3) }, APP_TOUCHED))));
  assert.equal((await safetyOf(b2, 'a')).daysLeft, 0, '3 of 3 days used');
  await updateRefused(b2, { ingredientId: 'a', storage: 'freezer' }, 'needs_storage_history');
  ok(await b2.call('update_pantry_item', { ingredientId: 'a', storage: 'freezer', fridgeDaysBeforeFreeze: 1 }));
  assert.equal(stored(b2, 'a').fridgeDaysUsed, 3);
});

// ── Reads: bridge = shared, combined with the name / type clocks ───────────────────────────

test('get_inventory: a history lot reads as the shared rules read it; the name and type clocks still win when stricter', async () => {
  const known = lot('k', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 1, fridgeSince: TODAY, thawMethod: 'fridge' });
  // "Pork mince": the shared rule says 3 days (whole cut), the name clock 2 (ground).
  const mince = lot('m', 'Pork mince', { foodType: 'raw-meat', shelfLifeDays: 2, purchaseDate: DAY(-30), fridgeDaysUsed: 1, fridgeSince: DAY(-1), thawMethod: 'fridge' });
  // A typed name the shared rules do not know: the 2-day type clock, counted by history.
  const typed = lot('t', 'Item X3', { foodType: 'raw-seafood', purchaseDate: DAY(-30), fridgeDaysUsed: 0, fridgeSince: DAY(-1), thawMethod: 'fridge' });
  // Frozen, typed, used up before freezing: expired by the type clock in the freezer.
  const frozenTyped = lot('z', 'Item X4', { foodType: 'raw-poultry', storage: 'freezer', purchaseDate: DAY(-30), fridgeDaysUsed: 3, frozenOn: DAY(-20) });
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

// ── TASK-103 round 3: detecting an app change since chat recorded a freeze (historyAt) ─────────

// The app's applyPantryStorage(): storage flips and stampUpdated() sets updatedAt; no history field
// changes. `stamp` is the phone's clock (default: one second after the bridge's current time).
function appMove(b, id, storage, stamp) {
  simulateAppWrite(b.fake, (fields) => {
    const p = fields.pantry.find((x) => String(x.id) === id);
    if (storage) p.storage = storage;
    else p.quantity += 1; // any other app edit (stampUpdated too)
    p.updatedAt = stamp || new Date(b.deps.now() + 1000).toISOString();
  });
}

test('round 3: chat freeze and add-to-freezer write historyAt = updatedAt; a thaw marks it current; other chat writes keep it in step', async () => {
  const b = bridge(seed(lot('c', 'Chicken Breast', { purchaseDate: DAY(-1), quantity: 2 })));
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  let c = stored(b, 'c');
  assert.equal(c.historyAt, c.updatedAt, 'freeze');
  assert.equal(c.historyAt, new Date(CLOCK_MS).toISOString());
  const added = ok(await b.call('add_pantry_item', { name: 'Tilapia', storage: 'freezer', boughtDate: TODAY, quantity: 1, unit: 'kg' }));
  const t = stored(b, added.item.ingredientId);
  assert.equal(t.historyAt, t.updatedAt, 'add into the freezer');
  // A non-safety lot gets no marker (no history).
  const peas = ok(await b.call('add_pantry_item', { name: 'Frozen Peas', foodType: 'produce', storage: 'freezer', boughtDate: TODAY, quantity: 1, unit: 'kg' }));
  assert.equal('historyAt' in stored(b, peas.item.ingredientId), false);
  // Chat writes that do not move the lot keep the marker in step (a later clock: a new stamp).
  b.setDay(1);
  ok(await b.call('consume_stock', { ingredientId: 'c', quantity: 1, expectedUnit: 'kg' }));
  c = stored(b, 'c');
  assert.notEqual(c.updatedAt, new Date(CLOCK_MS).toISOString(), 'a new stamp');
  assert.equal(c.historyAt, c.updatedAt, 'consume_stock keeps it current');
  ok(await b.call('set_inventory_quantity', { ingredientId: 'c', quantity: 3, expectedUnit: 'kg' }));
  assert.equal(stored(b, 'c').historyAt, stored(b, 'c').updatedAt, 'set_inventory_quantity keeps it current');
  // Not touched by the app: the thaw is the normal one (recorded 1 day, no question).
  b.setDay(5);
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 1);
  assert.equal(thawed.item.safety.daysLeft, 1, '1 of 2 used');
  assert.equal(stored(b, 'c').historyAt, stored(b, 'c').updatedAt, 'thaw');
});

test('round 3: the app took a chat-frozen lot out and put it back: the next chat thaw asks (needs_storage_history); the count is added', async () => {
  const b = bridge(seed(lot('c', 'Pork Chop', { shelfLifeDays: 3, purchaseDate: TODAY })));
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 0);
  // D+2 the app moves it to the fridge, D+4 back to the freezer: 2 fridge days chat never saw. The
  // record now looks exactly like one that stayed frozen, except updatedAt.
  b.setDay(2); appMove(b, 'c', 'fridge');
  b.setDay(4); appMove(b, 'c', 'freezer');
  const c = stored(b, 'c');
  assert.deepEqual([c.storage, c.fridgeDaysUsed, c.frozenOn], ['freezer', 0, TODAY]);
  b.setDay(10);
  const why = await updateRefused(b, { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'needs_storage_history');
  assert.match(why, /was frozen on 2026-11-27 \(recorded from chat, 0 fridge days used before that\)/);
  assert.match(why, /changed in the app since chat recorded that/);
  assert.match(why, /Ask the user how many days it was in the fridge since it was frozen on 2026-11-27 - whether it left the freezer since then/);
  assert.match(why, /0 if it never left the freezer; a day partly in the fridge counts as a whole day, so from 0 to 11 between 2026-11-27 and the thaw day 2026-12-07/);
  // The count must fit between the freeze and the thaw day, both counted whole (review 2 MF-A): frozen
  // D+0, thawed D+3 -> 0..4.
  const fit = await updateRefused(b, { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedOn: DAY(3), fridgeDaysBeforeFreeze: 5 }, 'needs_storage_history');
  assert.match(fit, /was frozen on 2026-11-27 and is being thawed on 2026-11-30, so it can have been in the fridge on at most 4 days since then \(from 0 to 4\), not 5\./);
  assert.match(fit, /since it was frozen on 2026-11-27 \(0 if it never left the freezer; a day partly in the fridge counts as a whole day, from 0 to 4\)/);
  // The user says 2: ADDED to the recorded 0 -> 2 of 3 used; the thawed lot has 1 day left.
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 2 }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 2);
  assert.equal(thawed.item.safety.daysLeft, 1);
  assert.equal(stored(b, 'c').purchaseDate, TODAY);
  assert.equal(stored(b, 'c').historyAt, stored(b, 'c').updatedAt, 'answered: current again');
});

// Review 2 MF-A: one physical sequence - chicken bought D-1, chat freezes it D0, it is out of the
// freezer and back in on D0, chat thaws it D0 - recorded three ways (all chat; chat thaw + app refreeze;
// app out and back) ends with the same fridgeDaysUsed and the same read on D+1.
async function sameDayTrip(route, answer) {
  const b = bridge(seed(lot('c', 'Chicken Breast', { purchaseDate: DAY(-1) })));
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 1, route + ': 1 day used before the freeze');
  const thaw = { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true };
  if (route === 'chat') {
    ok(await b.call('update_pantry_item', thaw));
    ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
    ok(await b.call('update_pantry_item', thaw));
  } else if (route === 'staleSince') {
    ok(await b.call('update_pantry_item', thaw));
    appMove(b, 'c', 'freezer');
    assert.equal('frozenOn' in stored(b, 'c'), false, 'fixture: the app refreeze records no freeze');
    await updateRefused(b, thaw, 'needs_storage_history', route);
    ok(await b.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: answer }, thaw)));
  } else {
    appMove(b, 'c', 'fridge');
    appMove(b, 'c', 'freezer');
    await updateRefused(b, thaw, 'needs_storage_history', route);
    ok(await b.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: answer }, thaw)));
  }
  const today = stored(b, 'c');
  b.setDay(1);
  const read = await safetyOf(b, 'c');
  const shared = FoodSafety.pantryDateSignal(stored(b, 'c'), DAY(1));
  return { used: today.fridgeDaysUsed, fridgeSince: today.fridgeSince, read, sharedExpired: shared.kind === 'expired' };
}

test('review 2 MF-A: a same-day trip out of a chat freeze reads the same by every route - fridgeDaysUsed 2, expired on D+1', async () => {
  const chat = await sameDayTrip('chat');
  assert.deepEqual([chat.used, chat.fridgeSince, chat.read.status, chat.read.usable, chat.sharedExpired], [2, TODAY, 'expired', false, true], 'all chat');
  // The stale route: the user's 0 ("the same day") still counts the thawed stint as 1; 1 is the same.
  for (const answer of [0, 1]) {
    const stale = await sameDayTrip('staleSince', answer);
    assert.deepEqual([stale.used, stale.read.status, stale.read.usable, stale.sharedExpired], [2, 'expired', false, true], 'staleSince ' + answer);
  }
  // The app trip: the user's 1 (a day partly in the fridge counts whole) is now accepted and added.
  const touched = await sameDayTrip('touchedFreeze', 1);
  assert.deepEqual([touched.used, touched.fridgeSince, touched.read.status, touched.read.usable, touched.sharedExpired], [2, TODAY, 'expired', false, true], 'touchedFreeze');
  assert.deepEqual(touched.read, chat.read, 'the same read as the all-chat route');
});

test('review 2 MF-A: the touched-freeze range is 0 .. (thaw day - frozenOn + 1); 0 means it never left; the overnight trip is 2', async () => {
  const frozen = lot('c', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-1), fridgeDaysUsed: 1, frozenOn: TODAY });
  // Same day: 1 is the most, 2 is refused with a message naming the range.
  const b = bridge(seed(frozen));
  appMove(b, 'c', 'freezer');
  const thaw = { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true };
  const two = await updateRefused(b, Object.assign({ fridgeDaysBeforeFreeze: 2 }, thaw), 'needs_storage_history', 'same day, 2');
  assert.match(two, /can have been in the fridge on at most 1 day since then \(from 0 to 1\), not 2\./);
  const asked = await updateRefused(b, thaw, 'needs_storage_history', 'asked');
  assert.match(asked, /so from 0 to 1 between 2026-11-27 and the thaw day 2026-11-27/);
  ok(await b.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 1 }, thaw)));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 2, 'same-day trip counted 1');
  // 0: never left the freezer; the recorded day stays and nothing is added.
  const b0 = bridge(seed(frozen));
  appMove(b0, 'c');
  ok(await b0.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 0 }, thaw)));
  assert.equal(stored(b0, 'c').fridgeDaysUsed, 1, 'never left');
  // Out D0, back D+1, thawed D+1: the overnight answer 2 is in range (0..2) and added -> 3 > 2: unsafe.
  const b2 = bridge(seed(frozen));
  appMove(b2, 'c', 'fridge');
  b2.setDay(1); appMove(b2, 'c', 'freezer');
  await updateRefused(b2, Object.assign({ fridgeDaysBeforeFreeze: 3 }, thaw), 'needs_storage_history', 'overnight, 3');
  const overnight = ok(await b2.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 2 }, thaw)));
  assert.equal(stored(b2, 'c').fridgeDaysUsed, 3);
  assert.equal(overnight.item.safety.usable, false);
  assert.equal(overnight.item.safety.reason, 'unsafe-before-freeze');
  // The same overnight trip recorded all from chat (thaw D0, freeze D+1, thaw D+1) is no looser.
  const bc = bridge(seed(lot('c', 'Chicken Breast', { purchaseDate: DAY(-1) })));
  ok(await bc.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  ok(await bc.call('update_pantry_item', thaw));
  bc.setDay(1);
  ok(await bc.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  const chatThaw = ok(await bc.call('update_pantry_item', thaw));
  assert.ok(stored(bc, 'c').fridgeDaysUsed <= stored(b2, 'c').fridgeDaysUsed, 'the app route is never looser than all-chat');
  assert.equal(chatThaw.item.safety.daysLeft, 0, 'all-chat: 2 used, usable today only');
});

test('round 3: added, never replaced - the user count goes on top of the recorded days and can expire the lot', async () => {
  // Recorded 2 of 3 days before the chat freeze; the app touched it; the user says 1 more: 3 = the
  // limit (usable today only). Says 2: 4 > 3, unsafe before freeze. A replace (2 or 1) would read safer.
  const frozen = lot('c', 'Pork Chop', { shelfLifeDays: 3, storage: 'freezer', purchaseDate: DAY(-20), fridgeDaysUsed: 2, frozenOn: DAY(-18) });
  const b = bridge(seed(frozen, Object.assign({}, frozen, { id: 'd' })));
  appMove(b, 'c'); appMove(b, 'd'); // an app edit that is not a move: still asked (chat cannot tell)
  await updateRefused(b, { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'needs_storage_history');
  const one = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 1 }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 3);
  assert.equal(one.item.safety.daysLeft, 0);
  const two = ok(await b.call('update_pantry_item', { ingredientId: 'd', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 2 }));
  assert.equal(stored(b, 'd').fridgeDaysUsed, 4);
  assert.equal(two.item.safety.reason, 'unsafe-before-freeze');
  // 0 (it never left the freezer): the recorded days stay.
  const b2 = bridge(seed(frozen));
  appMove(b2, 'c', 'freezer');
  ok(await b2.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 0 }));
  assert.equal(stored(b2, 'c').fridgeDaysUsed, 2, 'never lowered');
});

test('round 3: a phone clock behind the Worker, a missing marker and a chat write after the app edit are all still detected', async () => {
  const frozen = lot('c', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-10), fridgeDaysUsed: 1, frozenOn: DAY(-9), quantity: 3 });
  // The app's stamp is EARLIER than historyAt (its clock is behind): not equal, so still asked.
  const b = bridge(seed(frozen));
  appMove(b, 'c', 'freezer', '2026-11-19T12:00:00.000Z');
  assert.ok(stored(b, 'c').updatedAt < stored(b, 'c').historyAt, 'fixture: app stamp before the marker');
  await updateRefused(b, { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'needs_storage_history', 'skewed');
  // A chat write after the app edit does not hide it: the stale marker stays stale.
  ok(await b.call('consume_stock', { ingredientId: 'c', quantity: 1, expectedUnit: 'kg' }));
  assert.notEqual(stored(b, 'c').historyAt, stored(b, 'c').updatedAt);
  await updateRefused(b, { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'needs_storage_history', 'after a chat write');
  // History fields with no marker at all (written before this rule, or by anything else): asked.
  const unmarked = Object.assign({}, frozen);
  delete unmarked.historyAt;
  const b2 = bridge(seed(unmarked));
  await updateRefused(b2, { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'needs_storage_history', 'no marker');
  // The unit rule: equal -> current; differs or missing -> may be incomplete; no history -> nothing to check.
  assert.equal(historyMayBeIncomplete(frozen), false);
  assert.equal(historyMayBeIncomplete(Object.assign({}, frozen, { updatedAt: '2026-11-21T00:00:00.000Z' })), true);
  assert.equal(historyMayBeIncomplete(unmarked), true);
  assert.equal(historyMayBeIncomplete(lot('n', 'Chicken Breast')), false);
});

test('round 3: undo is unaffected - an undone freeze or thaw leaves the marker in step, so the next chat move is the normal one', async () => {
  const b = bridge(seed(lot('c', 'Chicken Breast', { purchaseDate: DAY(-1) })));
  const freezeId = nextId('freeze');
  ok(await b.raw('update_pantry_item', { requestId: freezeId, expectedRevision: 5, ingredientId: 'c', storage: 'freezer' }));
  ok(await b.raw('undo_request', { requestId: freezeId, undoRequestId: nextId('undo'), expectedRevision: 6 }));
  assert.equal(HISTORY_FIELDS.some((key) => key in stored(b, 'c')), false, 'the freeze undone: no history');
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 1);
  // Thaw, undo the thaw the same day: back in the freezer with its history, marker in step.
  const thawId = nextId('thaw');
  ok(await b.raw('update_pantry_item', { requestId: thawId, expectedRevision: b.fake.store.fields.version, ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  ok(await b.raw('undo_request', { requestId: thawId, undoRequestId: nextId('undo'), expectedRevision: b.fake.store.fields.version }));
  const c = stored(b, 'c');
  assert.deepEqual([c.storage, c.fridgeDaysUsed, c.frozenOn], ['freezer', 1, TODAY]);
  assert.equal(c.historyAt, c.updatedAt);
  b.setDay(3);
  const again = ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }));
  assert.equal(again.item.safety.daysLeft, 1, 'no question: 1 used, 1 left');
  // An undo restoring a copy the app had touched keeps it stale: the next thaw still asks.
  const b2 = bridge(seed(lot('d', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-5), fridgeDaysUsed: 0, frozenOn: DAY(-5) })));
  appMove(b2, 'd', 'freezer');
  const touchedThaw = nextId('thaw');
  ok(await b2.raw('update_pantry_item', { requestId: touchedThaw, expectedRevision: b2.fake.store.fields.version, ingredientId: 'd', storage: 'fridge',
    thawMethod: 'fridge', thawedToday: true, fridgeDaysBeforeFreeze: 1 }));
  ok(await b2.raw('undo_request', { requestId: touchedThaw, undoRequestId: nextId('undo'), expectedRevision: b2.fake.store.fields.version }));
  assert.notEqual(stored(b2, 'd').historyAt, stored(b2, 'd').updatedAt);
  await updateRefused(b2, { ingredientId: 'd', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'needs_storage_history', 'after the undo');
});

// ── TASK-103 review 2 (S-2): a lot with storage history the app put on the counter ──────────

test('review 2 S-2: a safety lot with storage history on the counter reads not usable (unsafe-storage); without history as before', async () => {
  const thawed = { fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: 'fridge' };
  const b = bridge(seed(
    lot('k', 'Chicken Breast', Object.assign({ storage: 'counter' }, thawed)),
    lot('t', 'Item Q1', Object.assign({ storage: 'counter', foodType: 'raw-poultry' }, thawed)),
    lot('m', 'Pork Chop', { storage: 'counter', shelfLifeDays: 3, thawMethod: 'cold-water', fridgeSince: TODAY }),
    lot('f', 'Tilapia', { storage: 'counter', fridgeDaysUsed: 1, frozenOn: DAY(-1), purchaseDate: DAY(-2) }),
    lot('c', 'Leftover Adobo', Object.assign({ storage: 'counter', category: '', shelfLifeDays: 4 }, thawed)),
    lot('n', 'Chicken Breast', { storage: 'counter' }),
    lot('e', 'Eggs', Object.assign({ storage: 'counter', shelfLifeDays: 35, purchaseDate: DAY(-1) }, thawed))));
  for (const id of ['k', 't', 'm', 'f', 'c']) {
    const safety = await safetyOf(b, id);
    assert.equal(safety.status, 'expired', id);
    assert.equal(safety.reason, 'unsafe-storage', id);
    assert.equal(safety.usable, false, id);
    assert.ok(safety.daysLeft == null || safety.daysLeft <= -1, id + ': ' + safety.daysLeft);
    assert.match(safety.label, /^Kept on the counter after storage history was recorded/, id);
    // The shared read agrees for every name it places (Item Q1 only the bridge's type clock places).
    if (id !== 't') {
      const record = stored(b, id);
      assert.equal(FoodSafety.pantryDateSignal(record, TODAY).safety, 'unsafe-storage', id + ' shared');
      assert.equal(FoodSafety.pantryLotAvailable(record, TODAY), false, id + ' shared availability');
    }
  }
  // No history: the counter read is unchanged (chat never records history on such a lot; the app's
  // own counter verdict stands). A food with no fridge limit: history changes nothing.
  const plain = await safetyOf(b, 'n');
  assert.equal(plain.usable, true);
  assert.equal(FoodSafety.pantryDateSignal(stored(b, 'n'), TODAY).safety, undefined);
  assert.equal((await safetyOf(b, 'e')).usable, true);
  // Chat never makes the move (unsafe_storage), and never reads the counter lot as freezable.
  const b2 = bridge(seed(lot('k', 'Chicken Breast', Object.assign({ storage: 'fridge' }, thawed))));
  await updateRefused(b2, { ingredientId: 'k', storage: 'counter' }, 'unsafe_storage');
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


// TASK-103 STRICT review 1 (S7): the model also takes undo steps (undo_request's restore rule,
// unsafeRestoreReason), app-side moves that flip storage and keep every history field (the app writes
// no history), user counts below the recorded one, and repeated same-day stints (gap 0 about a third
// of the time).
// Round 3: every app step stamps updatedAt like the app's stampUpdated() (applyPantryStorage and every
// other pantry edit), sometimes from a phone clock behind the Worker's; some app steps only edit the
// lot (no move). Chat detects the stamp (historyAt != updatedAt) and asks before relying on a freeze
// it recorded (needs_storage_history); the user's true count of fridge days since that freeze is added.
// Review 2 (S-3): app steps also move the bought date later, put the lot on the counter, and overwrite
// a later chat write with an older copy (the save-merge exception, S-1).
//
// Two counts of the actual fridge days are kept:
//   - CALENDAR (actualCal): every closed fridge stint by its calendar length, except a stint that began
//     with a thaw the bridge can see (a chat thaw, or the app moving a chat-frozen lot out) and was
//     closed by a chat freeze, which counts at least 1 (D-094 addendum, S1); plus the open stint
//     (today - its start). Every read must count at least this, always.
//   - TRIPS (actualTrip, review 2 S-3): the same, except that a stint that began with a thaw and was
//     ended by the app counts every calendar day it touched, at least 1 (a trip out and back on one
//     day is 1, overnight 2), and a calendar day counts once however many trips touched it (the most
//     fridge time one day can hold). This is what the user is asked to count (the question says a day
//     partly in the fridge counts as a whole day), so every count chat records (a chat thaw's
//     fridgeDaysUsed) must be at least this. A read can only see such trips once chat has recorded
//     them, so reads are held to it only while no app trip has happened since chat last recorded
//     the count (tripSynced).
// A chat FREEZE over stale history (tech-lead decision after review 2's residual: chat thaw D13, app
// freeze D15, app thaw D15, chat freeze D15 recorded 1 day fewer than the same moves from chat) asks
// like the thaw (needs_storage_history) unless the calendar count already covers the largest answer;
// the user's true count (every calendar day since the stint began that the lot was in the fridge) is
// added, and the recorded days are never below the trip count (no allowance).
// Invariants, at every step:
//   - the bought date changes only by an app edit;
//   - the days the bridge counts (the read in the fridge; fridgeDaysUsed in the freezer after a chat
//     freeze nothing else has touched) are never fewer than the calendar days, nor (while synced)
//     the trip days;
//   - a chat thaw records at least every closed fridge day by both counts, including those the app made;
//   - a lot is never usable past its limit, nor after the day of a cold-water / microwave thaw (raw),
//     nor once a raw lot is refrozen after such a thaw;
//   - the bridge read equals the shared read;
//   - while only chat has moved the lot, the counts are exact (fridgeDaysUsed, days left);
//   - a lot with storage history the app put on the counter is not usable (S-2);
//   - after an app bought-date edit to a later day, a lot with storage history still meets all of the
//     above (its history bounds the count; boughtEdits.looserThanFallback counts reads looser than the
//     purchase-date fallback they had before, never below the true days).
// A frozen lot the app has touched since chat's freeze has no count until chat asks (null below), the
// same as a lot the app froze: in the freezer it is quality-only, as in the app.
// Excluded, each with its own counter (the invariants above that need the true history are skipped
// from that step on; bridge = shared and the bought-date rule are still checked):
//   - a later bought date on a lot with no storage history (the app's own date is all either side
//     has: boughtEdits.noHistory);
//   - the counter: the sequence ends after the counter reads (counter.*);
//   - the save-merge overwrite (S-1, a known exception that needs app.js): the app's older copy of a
//     chat freeze replaces a later chat write while the lot is physically elsewhere. The record then
//     looks like current freezer history. The sequence reads it on that day and the next 3 and
//     ends; merge.looserReads counts reads that call it usable while its calendar days are past the
//     limit, and merge.unasked counts overwrites where a following chat thaw would not ask.
function codeOf(error) {
  return String(error && error.message).split(':')[0];
}

// TASK-100 (D-094 item 6): add_pantry_item now refuses foodType 'cooked' (use_ready_food). Cooked
// pantry lots still exist (the app's, and those chat registered before), so the property tests build
// one exactly as add_pantry_item did before that change (checked field for field against the earlier
// addPantryItem over every bought day, storage and answer these tests draw); every other type still
// goes through addPantryItem.
function addLot(args, today, nowMs, rand) {
  if (args.foodType !== 'cooked') return pantryItems.addPantryItem([], {}, args, { today, nowMs, random: rand }).record;
  const life = FoodSafety.categoryShelfLife('');
  const record = { id: 'buy_' + nowMs + '_' + rand().toString(36).slice(2, 7), name: args.name, category: '', purchaseDate: args.boughtDate,
    shelfLifeDays: args.storage === 'fridge' ? Math.min(life, 4) : life, storage: args.storage, quantity: args.quantity, unit: args.unit,
    foodType: 'cooked', updatedAt: new Date(nowMs).toISOString() };
  if (args.storage === 'freezer') {
    record.fridgeDaysUsed = args.fridgeDaysBeforeFreeze !== undefined ? args.fridgeDaysBeforeFreeze : 0;
    record.frozenOn = today;
    stampHistoryWrite(record, record.updatedAt);
  }
  return record;
}

test('property: ' + SEQUENCES + ' seeded sequences (chat and app moves, undo, low counts, same-day stints, bought-date edits, counter, save-merge) - counted days >= actual, never usable past the limit, bridge = shared', () => {
  const rand = mulberry32(0x7A5C103);
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const counts = { sequences: 0, freezes: 0, thaws: {}, refusals: {}, expiredReads: 0, usableReads: 0, unsafeBeforeFreeze: 0,
    appFrozenStart: 0, appMoves: { freeze: 0, thaw: 0 }, undo: { allowed: 0, refused: 0, refusedLateThaw: 0 }, staleThaws: 0,
    belowRecorded: 0, sameDayBumps: 0, refrozenQuick: 0, touchedThaws: 0, touchedTrips: 0, skewedStamps: 0, inexactChecks: 0,
    sameDayAppTrips: 0, overnightAppTrips: 0, repeatTripDays: 0, tripAboveCalendarThaws: 0,
    staleFreeze: { asked: 0, derived: 0, expired: 0, tripAboveCalendar: 0 },
    boughtEdits: { history: 0, noHistory: 0, refusedThaws: 0, looserThanFallback: 0 }, counter: { history: 0, noHistory: 0 },
    merge: { overwrites: 0, unasked: 0, looserReads: 0, reads: 0 } };
  let nowMs = CLOCK_MS;
  const quickMethod = (method) => FoodSafety.QUICK_THAW_METHODS.includes(method);

  for (let s = 0; s < SEQUENCES; s += 1) {
    const spec = PROPERTY_LOTS[s % PROPERTY_LOTS.length];
    const raw = spec.type !== 'cooked';
    const label = '#' + s + ' ' + spec.name;
    const pre = int(0, spec.limit);
    const start = pick(['fridge', 'freezer', 'app-freezer']);
    let record;
    // storage, actual closed fridge days (calendar and trip counts), the open stint (start day, began
    // with a visible thaw, began by leaving the freezer), trip days since the latest chat freeze (closed
    // by the app), trip days since the latest chat thaw (closed by the app), the calendar days the
    // current window's trips touched, the latest thaw (quick? raw? day), a raw lot refrozen after a
    // quick thaw, the day it last went into the freezer, and the exact chat-only model.
    const model = { storage: start === 'fridge' ? 'fridge' : 'freezer', actualCal: 0, actualTrip: 0, openStart: null,
      openVisibleThaw: false, openFromFreezer: false, sinceChatFreeze: 0, sinceChatThaw: 0, touched: new Set(), tripSynced: true,
      quick: false, quickDay: null, tainted: false, freezeDay: 0, exact: true, counted: 0, recorded: start !== 'app-freezer',
      excluded: false };
    if (start === 'app-freezer') {
      // Frozen in the app: no storage history at all. It used `truth` fridge days before.
      record = { id: 'lot-' + s, name: spec.name, category: spec.type === 'cooked' ? '' : 'Protein', storage: 'freezer', purchaseDate: DAY(-pre),
        shelfLifeDays: spec.limit, quantity: 1, unit: 'kg' };
      if (!spec.known) record.foodType = spec.type;
      model.actualCal = model.actualTrip = int(0, pre);
      model.freezeDay = -pre + model.actualCal;
      for (let d = -pre; d < model.freezeDay; d += 1) model.touched.add(d);
      counts.appFrozenStart += 1;
    } else {
      const args = { name: spec.name, storage: model.storage, boughtDate: DAY(-pre), quantity: 1, unit: 'kg' };
      if (!spec.known) args.foodType = spec.type;
      if (model.storage === 'freezer') {
        model.actualCal = model.actualTrip = pre > 0 ? int(0, pre) : 0;
        model.counted = model.actualCal;
        if (pre > 0) args.fridgeDaysBeforeFreeze = model.actualCal;
      } else {
        model.openStart = -pre;
      }
      record = addLot(args, DAY(0), nowMs, rand);
    }
    let purchase = record.purchaseDate;
    let day = 0;
    let undoable = null;
    // Every copy chat wrote (the app may later save one of them back: the save-merge exception).
    const chatCopies = [structuredClone(record)];

    const openLen = (d) => (model.storage === 'fridge' ? d - model.openStart : 0);
    const actualNow = (d) => model.actualCal + openLen(d);
    const tripNow = (d) => model.actualTrip + openLen(d);
    // The exact chat-only model (the old one, with S1 and S2).
    const exactExpired = (d) => {
      if (model.counted > spec.limit) return true;
      if (model.storage !== 'fridge') return false;
      return model.counted + d - model.openStart > spec.limit || (model.quick && d > model.openStart);
    };
    const exactDaysLeft = (d) => {
      let left = spec.limit - (model.counted + d - model.openStart);
      if (model.quick) left = Math.min(left, model.openStart - d);
      return left;
    };
    // The days the bridge counts as used by day d (Infinity = used up before freezing; null = unknown).
    const countedNow = (d) => {
      if (model.storage === 'fridge') {
        const plain = Object.assign({}, record, { storage: 'fridge' });
        if (quickMethod(plain.thawMethod)) plain.thawMethod = 'fridge';
        const clock = FoodSafety.pantryFridgeClock(plain, spec.limit, DAY(d));
        if (clock.unsafeBeforeFreeze) return Infinity;
        return clock.daysLeft == null ? null : spec.limit - clock.daysLeft;
      }
      if (!pantryItems.HISTORY_FIELDS.some((key) => key in record) || !isCalendarDayString(record.frozenOn)) return null;
      if (record.historyAt !== record.updatedAt) return null; // touched by the app since: asked at the thaw
      return record.fridgeDaysUsed > spec.limit ? Infinity : record.fridgeDaysUsed;
    };
    // The calendar days of [from, to] the window has not counted yet; they are counted now.
    const touchDays = (from, to) => {
      let added = 0;
      for (let d = from; d <= to; d += 1) if (!model.touched.has(d)) { model.touched.add(d); added += 1; }
      return added;
    };

    // Bridge read = shared read: the shared module for a name it places, else the shared clock at the type limit.
    const sharedMatches = (d, bridgeRead, where) => {
      const today = DAY(d);
      let sharedExpired;
      if (spec.known || spec.shared) {
        const signal = FoodSafety.pantryDateSignal(record, today);
        sharedExpired = signal.kind === 'expired';
        assert.equal(FoodSafety.pantryLotAvailable(record, today) && !sharedExpired, bridgeRead.usable, where + ': shared availability');
      } else {
        const clock = FoodSafety.pantryFridgeClock(Object.assign({}, record, { storage: 'fridge' }), spec.limit, today);
        const storage = record.storage;
        sharedExpired = clock.unsafeBeforeFreeze || (storage === 'fridge' && (clock.daysLeft == null || clock.daysLeft < 0)) ||
          (storage === 'freezer' && raw && FoodSafety.pantryRefrozenAfterQuickThaw(record)) ||
          (storage === 'counter' && FoodSafety.pantryHasStorageHistory(record));
      }
      assert.equal(sharedExpired, bridgeRead.status === 'expired', where + ': bridge = shared');
    };

    const check = (d) => {
      assert.equal(record.purchaseDate, purchase, label + ': the bought date changes only by an app edit');
      const today = DAY(d);
      const bridgeRead = pantryItems.readBackItem(record, today).safety;
      const where = label + ' day ' + d + ' ' + JSON.stringify({ model: Object.assign({}, model, { touched: [...model.touched] }), bridgeRead, record });
      sharedMatches(d, bridgeRead, where);
      if (bridgeRead.status === 'expired') counts.expiredReads += 1; else counts.usableReads += 1;
      if (bridgeRead.reason === 'unsafe-before-freeze') counts.unsafeBeforeFreeze += 1;
      if (bridgeRead.reason === 'refrozen-after-quick-thaw') counts.refrozenQuick += 1;
      if (model.excluded) { counts.inexactChecks += 1; return bridgeRead; }
      // Counted >= actual: every fridge day, whoever moved the lot.
      const counted = countedNow(d);
      const actual = actualNow(d);
      if (counted != null) {
        assert.ok(counted >= actual, where + ': counted ' + counted + ' < calendar actual ' + actual);
        if (model.tripSynced) assert.ok(counted >= tripNow(d), where + ': counted ' + counted + ' < trip actual ' + tripNow(d));
      }
      // Never usable past the limit, after the quick-thaw day, or once refrozen raw after a quick thaw.
      if (bridgeRead.usable) {
        // Wherever the bridge has a count (always in the fridge; in the freezer after a chat freeze).
        // A lot the app froze with no history is quality-only in the freezer, as in the app; its
        // fridge days are asked for at the chat thaw (needs_storage_history).
        if (counted != null) assert.ok(actual <= spec.limit, where + ': usable past the limit');
        if (counted != null && model.tripSynced) assert.ok(tripNow(d) <= spec.limit, where + ': usable past the limit (trips)');
        if (raw && model.quick) assert.ok(model.storage === 'fridge' && d <= model.quickDay, where + ': usable after a quick thaw');
        // In the freezer a raw lot refrozen after a quick thaw is never usable. (Moved out by the app
        // on the thaw day itself, the record is the thawed one again: usable that day only, above.)
        if (model.storage === 'freezer') assert.equal(model.tainted, false, where + ': usable after a raw refreeze following a quick thaw');
        if (model.storage === 'fridge' && bridgeRead.daysLeft != null) {
          assert.ok(bridgeRead.daysLeft <= spec.limit - actual, where + ': more days left than the actual days allow');
        }
      }
      // Exact while only chat has moved it.
      if (model.exact) {
        const expired = exactExpired(d);
        assert.equal(bridgeRead.status === 'expired', expired, where + ': expired by the exact model');
        assert.equal(bridgeRead.usable, !expired, where + ': usable (exact)');
        if (!expired && model.storage === 'fridge') assert.equal(bridgeRead.daysLeft, exactDaysLeft(d), where + ': days left');
        if (model.storage === 'freezer' && model.recorded) assert.equal(record.fridgeDaysUsed, model.counted, where + ': fridgeDaysUsed');
      } else {
        counts.inexactChecks += 1;
      }
      return bridgeRead;
    };

    check(day);
    const steps = int(1, 8);
    for (let step = 0; step < steps; step += 1) {
      const gap = rand() < 0.35 ? 0 : int(1, 10);
      day += gap;
      nowMs += 1000;
      const before = check(day);
      const opts = { today: DAY(day), nowMs };
      const action = rand();

      // ── Undo the latest chat write (only while the record is still what it left) ──
      if (undoable && action < 0.15) {
        const reason = pantryItems.unsafeRestoreReason(record, undoable.before, DAY(day));
        if (undoable.kind === 'thaw') {
          // MF-1: never once fridge days have passed since the thaw; never a quick raw thaw.
          if (record.fridgeSince < DAY(day)) { assert.ok(reason, label + ': late thaw undo must be refused'); counts.undo.refusedLateThaw += 1; }
          if (raw && quickMethod(record.thawMethod)) assert.ok(reason, label + ': quick thaw undo must be refused');
        }
        if (reason) {
          counts.undo.refused += 1;
        } else {
          counts.undo.allowed += 1;
          record = structuredClone(undoable.before);
          Object.assign(model, structuredClone(undoable.model));
          chatCopies.push(structuredClone(record));
          // An undone thaw: it never left the freezer. An undone freeze: it never left the fridge.
        }
        undoable = null;
        check(day);
        continue;
      }

      // ── An app-side step: stampUpdated() sets updatedAt (sometimes from a phone clock behind the
      // Worker's, never equal to a chat stamp); a move flips storage and keeps every history field ──
      if (action < 0.30) {
        undoable = null;
        const skewed = rand() < 0.3;
        if (skewed) counts.skewedStamps += 1;
        const appStamp = new Date(skewed ? nowMs - (1000 * int(1, 5000) + 1) : nowMs + 1).toISOString();
        const kind = rand();
        if (kind < 0.2) {
          // An edit that is not a move (quantity, staple, dates in the app): the history is still
          // right, but chat cannot tell, so it asks; the true answer is the same count.
          record = Object.assign({}, record, { quantity: record.quantity + 1, updatedAt: appStamp });
          counts.appMoves.touch = (counts.appMoves.touch || 0) + 1;
          check(day);
          continue;
        }
        if (kind < 0.27) {
          // S-3: the bought date moved to a later day in the app (never after today).
          const later = Math.min(day, dayNumberOf(purchase) - dayNumberOf(DAY(0)) + int(1, 3));
          if (DAY(later) <= purchase) continue;
          const stamped = Object.assign({}, record, { updatedAt: appStamp });
          const edited = Object.assign({}, stamped, { purchaseDate: DAY(later) });
          if (pantryItems.HISTORY_FIELDS.some((key) => key in record)) {
            // With storage history every invariant still holds after the edit (check() below): the
            // history bounds the count whatever the bought date says. A later date may be a real
            // correction, so the read may be looser than the purchase-date fallback was before it;
            // those are counted (never below the true days, which check() asserts).
            const was = pantryItems.readBackItem(stamped, DAY(day)).safety;
            const now = pantryItems.readBackItem(edited, DAY(day)).safety;
            if ((now.usable && !was.usable) || (now.daysLeft != null && was.daysLeft != null && now.daysLeft > was.daysLeft)) {
              counts.boughtEdits.looserThanFallback += 1;
            }
            counts.boughtEdits.history += 1;
          } else {
            // No history: the app's own date is all either side has; the true days are no longer checked.
            counts.boughtEdits.noHistory += 1;
            model.excluded = true;
          }
          record = edited;
          purchase = record.purchaseDate;
          model.exact = false;
          model.boughtEdited = true;
          check(day);
          continue;
        }
        if (kind < 0.31) {
          // S-2: the app puts the lot on the counter (chat refuses this move: unsafe_storage). With storage
          // history it is not usable there, today or later; without history the app's counter read stands.
          record = Object.assign({}, record, { storage: 'counter', updatedAt: appStamp });
          model.exact = false;
          model.excluded = true;
          const history = FoodSafety.pantryHasStorageHistory(record);
          for (const d of [day, day + 1, day + 5]) {
            const read = check(d);
            if (history) {
              assert.equal(read.usable, false, label + ' counter day ' + d + ': ' + JSON.stringify({ read, record }));
              assert.equal(read.status, 'expired', label + ' counter day ' + d);
            }
          }
          if (history) counts.counter.history += 1; else counts.counter.noHistory += 1;
          break;
        }
        if (kind < 0.36 && chatCopies.length > 1) {
          // S-1 (known exception, app.js mergeCloudConflict): the app saves its older copy of a chat
          // write over a later one. Physically the lot is where the model says; the record is the old copy.
          const old = structuredClone(pick(chatCopies.slice(0, -1)));
          counts.merge.overwrites += 1;
          record = old;
          purchase = record.purchaseDate; // the whole older copy, its bought date too
          model.exact = false;
          model.excluded = true;
          if (isCalendarDayString(record.frozenOn) && record.historyAt === record.updatedAt && model.storage === 'fridge') counts.merge.unasked += 1;
          for (const d of [day, day + 1, day + 2, day + 3]) {
            const read = check(d);
            counts.merge.reads += 1;
            if (read.usable && (model.storage === 'fridge' ? actualNow(d) : model.actualCal) > spec.limit) counts.merge.looserReads += 1;
          }
          break;
        }
        model.exact = false;
        model.tripSynced = false;
        if (model.storage === 'fridge') {
          const len = day - model.openStart;
          model.actualCal += len;
          let trip = len;
          if (model.openFromFreezer) {
            // S-3: a stint that began with a thaw and ended in the app counts every calendar day it
            // touched (at least 1), each day once.
            trip = touchDays(model.openStart, day);
            if (len === 0) counts.sameDayAppTrips += 1;
            if (len === 1) counts.overnightAppTrips += 1;
            if (trip < len + 1) counts.repeatTripDays += 1;
          } else {
            touchDays(model.openStart, day - 1);
          }
          model.actualTrip += trip;
          if (isCalendarDayString(record.frozenOn)) { model.sinceChatFreeze += trip; counts.touchedTrips += 1; }
          if (isCalendarDayString(record.fridgeSince)) model.sinceChatThaw += trip;
          if (raw && model.quick) model.tainted = true;
          model.storage = 'freezer';
          model.freezeDay = day;
          model.openStart = null;
          record = Object.assign({}, record, { storage: 'freezer', updatedAt: appStamp });
          counts.appMoves.freeze += 1;
        } else {
          model.storage = 'fridge';
          model.openStart = day;
          model.openVisibleThaw = isCalendarDayString(record.frozenOn);
          model.openFromFreezer = true;
          record = Object.assign({}, record, { storage: 'fridge', updatedAt: appStamp });
          counts.appMoves.thaw += 1;
        }
        check(day);
        continue;
      }

      if (model.storage === 'fridge') {
        // ── Chat freeze ──
        if (rand() < 0.3) continue;
        const freezeArgs = { ingredientId: record.id, storage: 'freezer' };
        // Stale history (the app changed the lot since chat recorded it): the freeze may ask for the
        // fridge days since the chat thaw (fridgeSince) or chat freeze (frozenOn) the record names. The
        // user's true answer: every calendar day since then the lot was in the fridge at some point,
        // today included (the trips the app closed, and the open stint).
        const staleDay = historyMayBeIncomplete(record)
          ? [record.fridgeSince, record.frozenOn].find((value) => isCalendarDayString(value) && value <= DAY(day)) : undefined;
        let result;
        let answered = null;
        for (;;) {
          try {
            result = pantryItems.updatePantryItem([record], {}, freezeArgs, opts);
            break;
          } catch (error) {
            const code = codeOf(error);
            if (code === 'needs_storage_history' && answered == null) {
              assert.ok(staleDay !== undefined, label + ' freeze day ' + day + ': asked only over stale history: ' + error.message);
              assert.match(error.message, /, counting today \(a stint that began with a thaw counts at least 1 day, and a day partly in the fridge counts as a whole day, so from 0 to \d+ between /);
              const from = dayNumberOf(staleDay) - dayNumberOf(DAY(0));
              const days = new Set([...model.touched].filter((d) => d >= from));
              for (let d = Math.max(from, model.openStart); d <= day; d += 1) days.add(d);
              answered = days.size;
              assert.ok(answered <= day - from + 1, label + ': the true answer fits the range');
              freezeArgs.fridgeDaysBeforeFreeze = answered;
              counts.staleFreeze.asked += 1;
              continue;
            }
            if (code === 'cook_before_refreezing') assert.ok(raw && model.quick, label + ': ' + error.message);
            else if (code === 'expired_cannot_freeze' && answered != null) {
              // The user's count puts it past the limit: refused, nothing written.
              const counted = Number(/it has used (\d+) fridge days/.exec(error.message)[1]);
              const base = Number.isSafeInteger(record.fridgeDaysUsed) ? record.fridgeDaysUsed : 0;
              assert.ok(counted > spec.limit && counted >= base + Math.max(1, answered), label + ': ' + error.message);
              counts.staleFreeze.expired += 1;
            } else assert.ok(['expired_cannot_freeze', 'not_usable'].includes(code) && !before.usable, label + ' freeze day ' + day + ': ' + error.message);
            if (model.exact && answered == null) assert.equal(code, exactExpired(day) ? 'expired_cannot_freeze' : 'cook_before_refreezing', label + ' freeze (exact)');
            counts.refusals[code] = (counts.refusals[code] || 0) + 1;
            result = null;
            break;
          }
        }
        if (!result) continue;
        if (staleDay !== undefined && answered == null) counts.staleFreeze.derived += 1;
        // The user's whole-day count is stricter than the exact chat-only model.
        if (answered != null) model.exact = false;
        assert.ok(before.usable, label + ' freeze day ' + day + ': only a usable lot is frozen');
        assert.ok(!(raw && model.quick), label + ': a quick-thawed raw lot is never refrozen by chat');
        undoable = { kind: 'freeze', before: record, model: structuredClone(model) };
        const len = day - model.openStart;
        const bump = model.openVisibleThaw && len === 0;
        if (bump) counts.sameDayBumps += 1;
        model.actualCal += model.openVisibleThaw ? Math.max(1, len) : len;
        model.actualTrip += model.openVisibleThaw ? Math.max(len, model.touched.has(model.openStart) ? 0 : 1) : len;
        model.counted += model.openVisibleThaw ? Math.max(1, len) : len;
        record = result.record;
        // Every fridge day, by the calendar and by the trips (the same moves made from chat), whoever
        // moved the lot: no allowance (the stale-history freeze asks).
        if (!model.excluded) {
          assert.ok(record.fridgeDaysUsed >= model.actualCal, label + ' freeze day ' + day + ': recorded ' + record.fridgeDaysUsed + ' < calendar ' + model.actualCal);
          assert.ok(record.fridgeDaysUsed >= model.actualTrip, label + ' freeze day ' + day + ': recorded ' + record.fridgeDaysUsed + ' < trips ' + model.actualTrip);
          if (model.actualTrip > model.actualCal && !model.tripSynced) counts.staleFreeze.tripAboveCalendar += 1;
        }
        model.storage = 'freezer';
        model.freezeDay = day;
        model.openStart = null;
        model.sinceChatThaw = 0;
        model.sinceChatFreeze = 0;
        model.touched = new Set();
        model.tripSynced = true;
        model.recorded = true;
        model.quick = false;
        chatCopies.push(structuredClone(record));
        if (model.exact) assert.equal(record.fridgeDaysUsed, model.counted, label + ': fridgeDaysUsed after the freeze');
        assert.equal(record.frozenOn, DAY(day), label + ': frozenOn');
        counts.freezes += 1;
      } else {
        // ── Chat thaw ──
        if (rand() < 0.15) continue;
        const method = pick(FoodSafety.THAW_METHODS);
        const back = rand() < 0.6 ? 0 : int(0, Math.max(0, Math.min(gap, day - model.freezeDay)));
        const thawDay = day - back;
        const args = { ingredientId: record.id, storage: 'fridge', thawMethod: method };
        if (back === 0 && rand() < 0.5) args.thawedToday = true; else args.thawedOn = DAY(thawDay);
        const recordedFreeze = isCalendarDayString(record.frozenOn) && Number.isSafeInteger(record.fridgeDaysUsed);
        const staleSince = !recordedFreeze && Number.isSafeInteger(record.fridgeDaysUsed) && isCalendarDayString(record.fridgeSince);
        const touched = recordedFreeze && record.historyAt !== record.updatedAt;
        if (touched && !(raw && quickMethod(record.thawMethod))) {
          // A chat freeze the app has touched since: asked, nothing changed; then the user's true
          // count of fridge days since that freeze (0 if it never left; every day partly in the
          // fridge counted whole), which is ADDED.
          assert.throws(() => pantryItems.updatePantryItem([record], {}, args, opts), /needs_storage_history: .*since it was frozen on /);
          counts.refusals.needs_storage_history = (counts.refusals.needs_storage_history || 0) + 1;
          args.fridgeDaysBeforeFreeze = model.sinceChatFreeze;
          counts.touchedThaws += 1;
        } else if (!recordedFreeze && !(raw && quickMethod(record.thawMethod))) {
          // Not recorded: needs_storage_history first, nothing changed; then the user's true count
          // (the days since the latest chat thaw, or all the days before the app froze it).
          assert.throws(() => pantryItems.updatePantryItem([record], {}, args, opts), /needs_storage_history: /);
          counts.refusals.needs_storage_history = (counts.refusals.needs_storage_history || 0) + 1;
          args.fridgeDaysBeforeFreeze = staleSince ? model.sinceChatThaw : model.actualTrip;
          if (staleSince) counts.staleThaws += 1;
        } else if (recordedFreeze && rand() < 0.4) {
          // A user count with a recorded freeze: often below the recorded one (never lowers it).
          const given = rand() < 0.6 ? int(0, record.fridgeDaysUsed) : record.fridgeDaysUsed + int(0, 2);
          if (dayNumberOf(purchase) + given <= dayNumberOf(DAY(thawDay)) + 1) {
            args.fridgeDaysBeforeFreeze = given;
            if (given < record.fridgeDaysUsed) counts.belowRecorded += 1;
          }
        }
        let result;
        try {
          result = pantryItems.updatePantryItem([record], {}, args, opts);
        } catch (error) {
          const code = codeOf(error);
          if (code === 'refrozen_after_quick_thaw') {
            assert.ok(raw && quickMethod(record.thawMethod), label + ': ' + error.message);
          } else if (code === 'needs_storage_history' && model.boughtEdited) {
            // The app moved the bought date later than the true count allows: chat cannot record it.
            counts.boughtEdits.refusedThaws += 1;
          } else {
            // Only a name the shared rules do not place, and only when the thawed lot would read past its clock.
            assert.ok(code === 'past_safety_limit' && !spec.known && !spec.shared, label + ' thaw day ' + day + ': ' + error.message);
          }
          counts.refusals[code] = (counts.refusals[code] || 0) + 1;
          continue;
        }
        assert.ok(!(raw && model.tainted), label + ': a raw lot refrozen after a quick thaw is never thawed by chat');
        undoable = { kind: 'thaw', before: record, model: structuredClone(model) };
        // Every closed fridge day is in the thawed record, whoever moved the lot (no hidden days), by
        // the calendar and by the trips the user counted.
        const where = label + ' thaw day ' + day + ' ' + JSON.stringify({ model: Object.assign({}, model, { touched: [...model.touched] }), record });
        if (!model.excluded) {
          assert.ok(result.record.fridgeDaysUsed >= model.actualCal, where + ': recorded ' + result.record.fridgeDaysUsed + ' < calendar ' + model.actualCal);
          assert.ok(result.record.fridgeDaysUsed >= model.actualTrip, where + ': recorded ' + result.record.fridgeDaysUsed + ' < trips ' + model.actualTrip);
        }
        if (model.actualTrip > model.actualCal) counts.tripAboveCalendarThaws += 1;
        assert.equal(result.record.historyAt, result.record.updatedAt, label + ': a chat thaw marks its history current');
        if (model.exact) {
          if (touched) model.counted += args.fridgeDaysBeforeFreeze;
          else model.counted = recordedFreeze ? Math.max(model.counted, args.fridgeDaysBeforeFreeze ?? 0) : args.fridgeDaysBeforeFreeze;
          assert.equal(result.record.fridgeDaysUsed, model.counted, label + ': fridgeDaysUsed after the thaw');
        }
        assert.ok(result.record.fridgeDaysUsed >= (Number.isSafeInteger(record.fridgeDaysUsed) ? record.fridgeDaysUsed : 0), label + ': never lowered');
        record = result.record;
        chatCopies.push(structuredClone(record));
        model.storage = 'fridge';
        model.openStart = thawDay;
        model.openVisibleThaw = true;
        model.openFromFreezer = true;
        model.sinceChatThaw = 0;
        model.sinceChatFreeze = 0;
        model.touched = new Set();
        model.tripSynced = true;
        model.recorded = true;
        model.quick = quickMethod(method);
        model.quickDay = model.quick ? thawDay : null;
        assert.equal(record.fridgeSince, DAY(thawDay), label + ': fridgeSince');
        assert.equal(record.thawMethod, method);
        assert.equal('frozenOn' in record, false);
        counts.thaws[method] = (counts.thaws[method] || 0) + 1;
      }
      check(day);
      // A cold-water / microwave thaw is expired the next day.
      if (model.storage === 'fridge' && model.quick && raw) {
        const next = Math.max(day, model.openStart + 1);
        assert.equal(pantryItems.readBackItem(record, DAY(next)).safety.usable, false, label + ': quick thaw, next day');
      }
    }
    counts.sequences += 1;
  }
  // Not vacuous: every branch was reached many times (the seed is fixed; the counts are reported).
  console.log('property counts ' + JSON.stringify(counts));
  assert.equal(counts.sequences, SEQUENCES);
  assert.ok(counts.freezes > 500, JSON.stringify(counts));
  for (const method of FoodSafety.THAW_METHODS) assert.ok(counts.thaws[method] > 1000, JSON.stringify(counts));
  for (const code of ['expired_cannot_freeze', 'needs_storage_history']) assert.ok(counts.refusals[code] > 500, JSON.stringify(counts));
  assert.ok(counts.refusals.cook_before_refreezing > 20, JSON.stringify(counts));
  assert.ok(counts.refusals.refrozen_after_quick_thaw > 20, JSON.stringify(counts));
  assert.ok(counts.expiredReads > 1000 && counts.usableReads > 1000 && counts.unsafeBeforeFreeze > 100, JSON.stringify(counts));
  assert.ok(counts.appMoves.freeze > 500 && counts.appMoves.thaw > 500, JSON.stringify(counts));
  assert.ok(counts.undo.allowed > 100 && counts.undo.refused > 100 && counts.undo.refusedLateThaw > 20, JSON.stringify(counts));
  assert.ok(counts.staleThaws > 50 && counts.belowRecorded > 100 && counts.sameDayBumps > 100 && counts.refrozenQuick > 20, JSON.stringify(counts));
  // The previously invisible trip (a chat-frozen lot out and back in the app) is reached and asked for.
  assert.ok(counts.touchedThaws > 500 && counts.touchedTrips > 300 && counts.appMoves.touch > 500 && counts.skewedStamps > 1000, JSON.stringify(counts));
  // Review 2: same-day and overnight app trips, trip counts above the calendar at a chat thaw, bought-date
  // edits, counter moves and save-merge overwrites are all reached.
  assert.ok(counts.sameDayAppTrips > 200 && counts.overnightAppTrips > 50 && counts.tripAboveCalendarThaws > 200, JSON.stringify(counts));
  assert.ok(counts.boughtEdits.history > 100 && counts.boughtEdits.noHistory > 50, JSON.stringify(counts));
  assert.ok(counts.counter.history > 100 && counts.counter.noHistory > 20, JSON.stringify(counts));
  assert.ok(counts.merge.overwrites > 100 && counts.merge.unasked > 10, JSON.stringify(counts));
  // The chat freeze over stale history: asked, derived without asking (a stint begun today), refused as
  // expired by the user's count, and freezes where the trips exceed the calendar (the old residual,
  // now recorded in full). Rare with this seed's long gaps; the short-gap property test below reaches
  // each of them hundreds of times.
  assert.ok(counts.staleFreeze.asked >= 20 && counts.staleFreeze.derived >= 50 && counts.staleFreeze.expired >= 10, JSON.stringify(counts));
  assert.ok(counts.staleFreeze.tripAboveCalendar >= 1, JSON.stringify(counts));
});

function isCalendarDayString(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && FoodSafety.stockCalendarDay(value) != null;
}

function dayNumberOf(value) {
  return FoodSafety.stockCalendarDay(value);
}

// ── TASK-103 tech-lead decision after review 2: a chat FREEZE over stale history ───────────────
// Residual reported by review 2: chat thaw D13, app freeze D15, app thaw D15, chat freeze D15 recorded
// 1 fridge day fewer than the same moves made from chat (the record shows one stint, D13-D15, counted
// 2 by the calendar; from chat it is 2 + a same-day stint of 1 = 3). Owner rule: unknown or conflicting
// information fails conservatively; freezing never erases history. The chat freeze now applies the
// thaw's stale-history rule: asked (needs_storage_history), the same bounded whole-day count, ADDED to
// the recorded days, the stricter of that and the calendar count kept.

// A Pork Chop (3-day limit) bought and frozen from chat on D0, then: `moves` = [day, who, storage].
// Chat moves are update_pantry_item (a fridge thaw, thawedToday); app moves are appMove.
async function freezeRoute(moves, name = 'Pork Chop', shelfLifeDays = 3) {
  const b = bridge(seed(lot('c', name, { shelfLifeDays, purchaseDate: TODAY })));
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }), 'bought and frozen D0');
  for (const [day, who, storage] of moves) {
    b.setDay(day);
    if (who === 'app') appMove(b, 'c', storage);
    else if (storage === 'fridge') ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true }), 'chat thaw D' + day);
    else ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }), 'chat freeze D' + day);
  }
  return b;
}

const FREEZE = { ingredientId: 'c', storage: 'freezer' };

test('stale freeze: the exact example (chat thaw D13, app freeze D15, app thaw D15, chat freeze D15) asks 0..3 and records 3 = all chat', async () => {
  const route = [[13, 'chat', 'fridge'], [15, 'app', 'freezer'], [15, 'app', 'fridge']];
  const allChat = await freezeRoute([[13, 'chat', 'fridge'], [15, 'chat', 'freezer'], [15, 'chat', 'fridge'], [15, 'chat', 'freezer']]);
  assert.equal(stored(allChat, 'c').fridgeDaysUsed, 3, 'all chat: 2 + a same-day stint of 1');

  const b = await freezeRoute(route);
  const c = stored(b, 'c');
  assert.deepEqual([c.storage, c.fridgeDaysUsed, c.fridgeSince, 'frozenOn' in c], ['fridge', 0, DAY(13), false], 'fixture: the record shows one stint');
  assert.notEqual(c.historyAt, c.updatedAt, 'fixture: stale');
  const asked = await updateRefused(b, FREEZE, 'needs_storage_history');
  assert.match(asked, /^needs_storage_history: "Pork Chop" was thawed on 2026-12-10 \(recorded from chat, 0 fridge days used before that\), but it has been changed in the app since chat recorded that, so it may have gone back into the freezer and out again in between; every fridge day since that thaw still counts once it is frozen\./);
  assert.match(asked, /Ask the user how many days it was in the fridge since it was thawed on 2026-12-10, counting today \(a stint that began with a thaw counts at least 1 day, and a day partly in the fridge counts as a whole day, so from 0 to 3 between 2026-12-10 and today 2026-12-12\) and send fridgeDaysBeforeFreeze as a whole number; never guess\./);
  // Out of range: refused with the range, nothing written.
  const four = await updateRefused(b, Object.assign({ fridgeDaysBeforeFreeze: 4 }, FREEZE), 'needs_storage_history');
  assert.match(four, /was thawed on 2026-12-10 and is being frozen on 2026-12-12, so it can have been in the fridge on at most 3 days since then \(from 0 to 3\), not 4\./);
  // The user's true count (D13, D14, D15 each partly in the fridge): 3, the same as all chat.
  const frozen = ok(await b.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 3 }, FREEZE)));
  assert.equal(stored(b, 'c').fridgeDaysUsed, stored(allChat, 'c').fridgeDaysUsed);
  assert.deepEqual(frozen.item.storageHistory, { fridgeDaysUsed: 3, fridgeSince: null, frozenOn: DAY(15), thawMethod: 'fridge' });
  assert.equal(stored(b, 'c').historyAt, stored(b, 'c').updatedAt, 'answered: current again');
  assert.equal(stored(b, 'c').purchaseDate, TODAY);
  // The next chat thaw is the normal one and reads the same as all chat: 3 of 3, use today.
  b.setDay(20); allChat.setDay(20);
  const thaw = { ingredientId: 'c', storage: 'fridge', thawMethod: 'fridge', thawedToday: true };
  const a = ok(await b.call('update_pantry_item', thaw));
  const z = ok(await allChat.call('update_pantry_item', thaw));
  assert.deepEqual(a.item.safety, z.item.safety);
  assert.equal(a.item.safety.daysLeft, 0);
  // A lower answer never lowers the calendar count (2), and 0 counts the thawed stint at least 1.
  for (const answer of [0, 1, 2]) {
    const low = await freezeRoute(route);
    ok(await low.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: answer }, FREEZE)), 'answer ' + answer);
    assert.equal(stored(low, 'c').fridgeDaysUsed, 2, 'answer ' + answer + ': the calendar count stays');
  }
});

test('stale freeze: the answer can expire the lot - expired_cannot_freeze, nothing written', async () => {
  // Chicken Breast (2-day limit), the same route: the calendar count 2 is usable today (0 left); the
  // user's 3 is past it, so the freeze is refused and it stays in the fridge as it was.
  const b = await freezeRoute([[13, 'chat', 'fridge'], [15, 'app', 'freezer'], [15, 'app', 'fridge']], 'Chicken Breast', 2);
  assert.equal((await safetyOf(b, 'c')).daysLeft, 0, 'fixture: usable today by the calendar');
  const why = await updateRefused(b, Object.assign({ fridgeDaysBeforeFreeze: 3 }, FREEZE), 'expired_cannot_freeze');
  assert.match(why, /with the 3 fridge days since it was thawed on 2026-12-10 it has used 3 fridge days, past its 2-day fridge safety limit/);
  ok(await b.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 2 }, FREEZE)), 'the calendar count is still within it');
  assert.equal(stored(b, 'c').fridgeDaysUsed, 2);
});

test('stale freeze: overnight variants ask and record the same days as all chat', async () => {
  // Chat thaw D14, app out-and-back on D15, chat freeze D15: 0..2, the user's 2 = all chat (1 + 1).
  const v1 = await freezeRoute([[14, 'chat', 'fridge'], [15, 'app', 'freezer'], [15, 'app', 'fridge']]);
  const a1 = await updateRefused(v1, FREEZE, 'needs_storage_history');
  assert.match(a1, /so from 0 to 2 between 2026-12-11 and today 2026-12-12/);
  ok(await v1.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 2 }, FREEZE)));
  const c1 = await freezeRoute([[14, 'chat', 'fridge'], [15, 'chat', 'freezer'], [15, 'chat', 'fridge'], [15, 'chat', 'freezer']]);
  assert.equal(stored(v1, 'c').fridgeDaysUsed, 2);
  assert.equal(stored(c1, 'c').fridgeDaysUsed, 2);
  // Chat thaw D15, app freeze D15, app thaw D16, chat freeze D16: the calendar says 1; 0..2; the
  // user's 2 (D15 and D16) = all chat (1 + 1).
  const v2 = await freezeRoute([[15, 'chat', 'fridge'], [15, 'app', 'freezer'], [16, 'app', 'fridge']]);
  const a2 = await updateRefused(v2, FREEZE, 'needs_storage_history');
  assert.match(a2, /so from 0 to 2 between 2026-12-12 and today 2026-12-13/);
  ok(await v2.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 2 }, FREEZE)));
  const c2 = await freezeRoute([[15, 'chat', 'fridge'], [15, 'chat', 'freezer'], [16, 'chat', 'fridge'], [16, 'chat', 'freezer']]);
  assert.equal(stored(v2, 'c').fridgeDaysUsed, 2);
  assert.equal(stored(c2, 'c').fridgeDaysUsed, 2);
  // A chat freeze the app moved out (frozenOn, no fridgeSince): chat freeze D0, app out D0, back D0,
  // out D1, chat freeze D1. The calendar says 1; 0..2 since the freeze; the user's 2 = all chat.
  const v3 = await freezeRoute([[0, 'app', 'fridge'], [0, 'app', 'freezer'], [1, 'app', 'fridge']]);
  const a3 = await updateRefused(v3, FREEZE, 'needs_storage_history');
  assert.match(a3, /"Pork Chop" was frozen on 2026-11-27 \(recorded from chat, 0 fridge days used before that\) and is in the fridge now, moved there in the app, maybe more than once; every fridge day since then still counts once it is frozen again\./);
  assert.match(a3, /since it was frozen on 2026-11-27, counting today \(.*so from 0 to 2 between 2026-11-27 and today 2026-11-28\)/);
  ok(await v3.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 2 }, FREEZE)));
  const c3 = await freezeRoute([[0, 'chat', 'fridge'], [0, 'chat', 'freezer'], [1, 'chat', 'fridge'], [1, 'chat', 'freezer']]);
  assert.equal(stored(v3, 'c').fridgeDaysUsed, 2);
  assert.equal(stored(c3, 'c').fridgeDaysUsed, 2);
});

test('stale freeze: same-day variant - the calendar count already covers the largest answer, so no question', async () => {
  // Chat thaw D15, app out-and-back on D15, chat freeze D15: every move on one day. The largest
  // answer is 1 (a day counts once, the most fridge time a day can hold), and the calendar count
  // (a thawed stint counts at least 1) is already 1, so asking could not make it stricter.
  const b = await freezeRoute([[15, 'chat', 'fridge'], [15, 'app', 'freezer'], [15, 'app', 'fridge']]);
  assert.notEqual(stored(b, 'c').historyAt, stored(b, 'c').updatedAt, 'fixture: stale');
  ok(await b.call('update_pantry_item', FREEZE));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 1);
  assert.equal(stored(b, 'c').historyAt, stored(b, 'c').updatedAt);
  // An answer may still be sent: in range (0..1) it changes nothing; 2 is out of range.
  const b2 = await freezeRoute([[15, 'chat', 'fridge'], [15, 'app', 'freezer'], [15, 'app', 'fridge']]);
  await updateRefused(b2, Object.assign({ fridgeDaysBeforeFreeze: 2 }, FREEZE), 'needs_storage_history');
  ok(await b2.call('update_pantry_item', Object.assign({ fridgeDaysBeforeFreeze: 1 }, FREEZE)));
  assert.equal(stored(b2, 'c').fridgeDaysUsed, 1);
  // Not asked at all when the history is current (only chat wrote it): the normal freeze.
  const current = await freezeRoute([[13, 'chat', 'fridge']]);
  current.setDay(15);
  ok(await current.call('update_pantry_item', FREEZE));
  assert.equal(stored(current, 'c').fridgeDaysUsed, 2);
});

test('stale freeze: fridgeDaysBeforeFreeze with storage "freezer" only answers this question', async () => {
  // Current history, no history, or not a freeze at all: refused, nothing written.
  const current = await freezeRoute([[13, 'chat', 'fridge']]);
  current.setDay(15);
  const a = await updateRefused(current, Object.assign({ fridgeDaysBeforeFreeze: 2 }, FREEZE), /^fridgeDaysBeforeFreeze goes with a move to the freezer only when chat asked for it/);
  assert.match(a, /has no changed storage history to ask about/);
  const plain = bridge(seed(lot('p', 'Pork Chop', { shelfLifeDays: 3, purchaseDate: DAY(-1) })));
  await updateRefused(plain, { ingredientId: 'p', storage: 'freezer', fridgeDaysBeforeFreeze: 1 }, /^fridgeDaysBeforeFreeze goes with a move to the freezer only when chat asked for it/);
  const frozen = bridge(seed(lot('f', 'Pork Chop', { storage: 'freezer', shelfLifeDays: 3, fridgeDaysUsed: 0, frozenOn: TODAY })));
  await updateRefused(frozen, { ingredientId: 'f', storage: 'freezer', fridgeDaysBeforeFreeze: 1 }, /is not being frozen with storage history/);
  const peas = bridge(seed(lot('q', 'Frozen Peas', { category: 'Produce', shelfLifeDays: 5, purchaseDate: DAY(-1) })));
  await updateRefused(peas, { ingredientId: 'q', storage: 'freezer', fridgeDaysBeforeFreeze: 1 }, /is not being frozen with storage history/);
  // With storage "fridge" it is still the thaw's field (unchanged rule).
  await refusedBeforeFirestore('update_pantry_item', { ingredientId: 'c', storage: 'counter', fridgeDaysBeforeFreeze: 1 }, /fridgeDaysBeforeFreeze goes with storage: "fridge"/);
});

// Focused seeded property test: short day gaps (0..2) and many app trips, so chat freezes over stale
// history are common. Every chat freeze and thaw records at least the trip count (the same moves made
// from chat, a calendar day counted once however many trips touched it) and the calendar count; the
// user's answers are the true whole-day counts; the bridge read equals the shared read throughout.
test('property (stale freeze): 4,000 seeded short-gap sequences - a chat freeze never records fewer fridge days than the trips', () => {
  const rand = mulberry32(0x5F2EE2E);
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const counts = { freezes: 0, thaws: 0, asked: 0, derived: 0, expired: 0, thawAsked: 0, tripAboveCalendar: 0, sameDayAppTrips: 0, appSteps: 0 };
  let nowMs = CLOCK_MS;
  for (let s = 0; s < 4000; s += 1) {
    const spec = PROPERTY_LOTS[s % PROPERTY_LOTS.length];
    const label = '#' + s + ' ' + spec.name;
    const args = { name: spec.name, storage: 'freezer', boughtDate: DAY(0), quantity: 1, unit: 'kg' };
    if (!spec.known) args.foodType = spec.type;
    let record = addLot(args, DAY(0), nowMs, rand);
    // Physical state; the trip and calendar counts (as in the main property test); the open stint; the
    // calendar days the window since the latest chat write touched; trips since that write.
    const m = { storage: 'freezer', trip: 0, cal: 0, openStart: null, openVisibleThaw: false, touched: new Set(), sinceChat: 0 };
    const touch = (from, to) => { let n = 0; for (let d = from; d <= to; d += 1) if (!m.touched.has(d)) { m.touched.add(d); n += 1; } return n; };
    let day = 0;
    for (let step = int(3, 12); step > 0; step -= 1) {
      day += pick([0, 0, 0, 1, 1, 2]);
      nowMs += 1000;
      const opts = { today: DAY(day), nowMs };
      const read = pantryItems.readBackItem(record, DAY(day)).safety;
      if (spec.known || spec.shared) {
        assert.equal(FoodSafety.pantryDateSignal(record, DAY(day)).kind === 'expired', read.status === 'expired', label + ' day ' + day + ': bridge = shared');
      }
      if (rand() < 0.5) {
        // App step: a move (or, 1 in 5, another edit), stamped like stampUpdated().
        counts.appSteps += 1;
        const stamp = new Date(nowMs + 1).toISOString();
        if (rand() < 0.2) { record = Object.assign({}, record, { quantity: record.quantity + 1, updatedAt: stamp }); continue; }
        if (m.storage === 'fridge') {
          const len = day - m.openStart;
          if (len === 0) counts.sameDayAppTrips += 1;
          const trip = touch(m.openStart, day);
          m.trip += trip; m.cal += len; m.sinceChat += trip;
          m.storage = 'freezer'; m.openStart = null;
          record = Object.assign({}, record, { storage: 'freezer', updatedAt: stamp });
        } else {
          m.storage = 'fridge'; m.openStart = day; m.openVisibleThaw = isCalendarDayString(record.frozenOn);
          record = Object.assign({}, record, { storage: 'fridge', updatedAt: stamp });
        }
        continue;
      }
      if (m.storage === 'fridge') {
        // Chat freeze; asked over stale history, answered with the true whole-day count.
        const freezeArgs = { ingredientId: record.id, storage: 'freezer' };
        const staleDay = historyMayBeIncomplete(record)
          ? [record.fridgeSince, record.frozenOn].find((value) => isCalendarDayString(value) && value <= DAY(day)) : undefined;
        let result = null;
        let answered = null;
        for (;;) {
          try { result = pantryItems.updatePantryItem([record], {}, freezeArgs, opts); break; } catch (error) {
            const code = codeOf(error);
            if (code === 'needs_storage_history' && answered == null) {
              assert.ok(staleDay !== undefined, label + ': asked only over stale history');
              const from = dayNumberOf(staleDay) - dayNumberOf(DAY(0));
              const days = new Set([...m.touched].filter((d) => d >= from));
              for (let d = Math.max(from, m.openStart); d <= day; d += 1) days.add(d);
              answered = freezeArgs.fridgeDaysBeforeFreeze = days.size;
              counts.asked += 1;
              continue;
            }
            assert.ok(['expired_cannot_freeze', 'not_usable', 'cook_before_refreezing'].includes(code), label + ' freeze day ' + day + ': ' + error.message);
            if (code === 'expired_cannot_freeze' && answered != null) counts.expired += 1;
            break;
          }
        }
        if (!result) continue;
        if (staleDay !== undefined && answered == null) counts.derived += 1;
        const len = day - m.openStart;
        m.cal += m.openVisibleThaw ? Math.max(1, len) : len;
        m.trip += m.openVisibleThaw ? Math.max(len, m.touched.has(m.openStart) ? 0 : 1) : len;
        if (m.trip > m.cal) counts.tripAboveCalendar += 1;
        record = result.record;
        const where = label + ' freeze day ' + day + ' ' + JSON.stringify({ m: Object.assign({}, m, { touched: [...m.touched] }), record });
        assert.ok(record.fridgeDaysUsed >= m.trip, where + ': recorded < trips');
        assert.ok(record.fridgeDaysUsed >= m.cal, where + ': recorded < calendar');
        m.storage = 'freezer'; m.openStart = null; m.touched = new Set(); m.sinceChat = 0;
        counts.freezes += 1;
      } else {
        // Chat thaw (fridge method, today); asked when the history is not recorded or stale.
        const thawArgs = { ingredientId: record.id, storage: 'fridge', thawMethod: 'fridge', thawedToday: true };
        let result = null;
        for (let asked = false; ;) {
          try { result = pantryItems.updatePantryItem([record], {}, thawArgs, opts); break; } catch (error) {
            const code = codeOf(error);
            if (code === 'needs_storage_history' && !asked) {
              asked = true;
              thawArgs.fridgeDaysBeforeFreeze = m.sinceChat;
              counts.thawAsked += 1;
              continue;
            }
            assert.ok(code === 'past_safety_limit' && !spec.known && !spec.shared, label + ' thaw day ' + day + ': ' + error.message);
            break;
          }
        }
        if (!result) continue;
        record = result.record;
        assert.ok(record.fridgeDaysUsed >= m.trip && record.fridgeDaysUsed >= m.cal, label + ' thaw day ' + day + ': recorded ' + record.fridgeDaysUsed + ' < ' + m.trip);
        m.storage = 'fridge'; m.openStart = day; m.openVisibleThaw = true; m.touched = new Set(); m.sinceChat = 0;
        counts.thaws += 1;
      }
    }
  }
  console.log('stale-freeze property counts ' + JSON.stringify(counts));
  assert.ok(counts.freezes > 2000 && counts.thaws > 2000 && counts.appSteps > 5000, JSON.stringify(counts));
  assert.ok(counts.asked > 500 && counts.derived > 200 && counts.expired > 50 && counts.thawAsked > 500, JSON.stringify(counts));
  assert.ok(counts.tripAboveCalendar > 100 && counts.sameDayAppTrips > 500, JSON.stringify(counts));
});
