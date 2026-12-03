// TASK-101: synthetic atomic batches, refusal/confirmation/undo safety, and seeded differential coverage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { historyCurrent } from '../src/operations/historyStamp.js';
import { testEnv } from './support/fixtures.js';
import { createFakeFirestore, simulateAppWrite } from './support/fakeFirestore.js';

const NOW = 1_800_000_000;
// 03:04 UTC = 11:04 in Asia/Manila: the household day is 2026-11-27.
const CLOCK_MS = Date.parse('2026-11-27T03:04:05.678Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = '2026-11-27';
const OWNER = 'test-owner-subject';
const DAY = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
const STAMP = '2026-11-20T00:00:00.000Z';
const HISTORY_FIELDS = ['fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod'];

function lot(id, name, extra = {}) {
  const record = Object.assign({ id, name, quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'fridge', purchaseDate: TODAY,
    shelfLifeDays: 2, updatedAt: STAMP }, extra);
  if (HISTORY_FIELDS.some((key) => key in extra) && !('historyAt' in extra)) record.historyAt = record.updatedAt;
  return record;
}

const CHICKEN = lot('chicken', 'Chicken Breast', { quantity: 1000, unit: 'g', purchaseDate: DAY(-1) });
const GARLIC = lot('garlic', 'Garlic', { quantity: 10, unit: 'pcs', category: 'Vegetable', storage: 'counter', shelfLifeDays: 30, purchaseDate: DAY(-5) });
const SOY = lot('soy', 'Soy Sauce', { quantity: 500, unit: 'ml', category: 'Pantry', staple: true, stockLevel: 'full', storage: 'counter', shelfLifeDays: 365, purchaseDate: DAY(-20) });

function seed(...pantry) {
  return { version: 5, pantry: pantry.map((p) => structuredClone(p)), cookedMeals: [], mealConsumptions: [], deletions: { pantry: {}, cookedMeals: {} } };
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
function nextId(prefix = 'convert') {
  ids += 1;
  return prefix + '-' + String(ids).padStart(5, '0');
}

function bridge(fields = seed()) {
  const fake = createFakeFirestore({ fields });
  let commits = 0;
  const fetchImpl = async (url, init = {}) => {
    if (/\/documents:(commit|batchWrite)$/.test(new URL(url).pathname)) commits += 1;
    return fake.fetch(url, init);
  };
  let draws = 0;
  const random = () => { draws += 1; return (0.123456789 + draws / 100) % 1; };
  const deps = { nowSeconds: NOW, now: () => CLOCK_MS, random, fetchImpl, cryptoImpl: globalThis.crypto };
  const raw = (name, args) => routeRequest(rpc('tools/call', { name, arguments: args }), testEnv(), deps, context()).then(messageOf);
  const call = (name, args) => raw(name, Object.assign({ requestId: nextId(), expectedRevision: fake.store.fields.version }, args));
  const snapshot = () => JSON.stringify({ store: fake.store, requests: [...fake.requests.entries()] });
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


function stored(b, id) {
  return b.fake.store.fields.pantry.find((p) => String(p.id) === id);
}



const MARINADE = { name: 'Marinated chicken', foodType: 'raw-poultry', storage: 'fridge', prepared: true, quantity: 1, unit: 'kg' };
const line = (ingredientId, quantity, expectedUnit) => ({ ingredientId, quantity, expectedUnit });

test('apply_changes: atomic ordered readbacks, replay, undo and dry-run without writes', async () => {
  const b = bridge(seed(GARLIC, SOY));
  const operations = [
    { tool: 'add_stock', args: { ingredientId: 'garlic', quantity: 2, expectedUnit: 'pcs' } },
    { tool: 'consume_stock', args: { ingredientId: 'garlic', quantity: 3, expectedUnit: 'pcs' } }
  ];
  const before = b.snapshot();
  const preview = ok(await b.call('apply_changes', { operations, dryRun: true }));
  assert.equal(b.snapshot(), before);
  assert.equal(preview.operations[0].result.item.quantity, 12);
  assert.equal(preview.operations[1].result.item.quantity, 9);
  const requestId = nextId('batch');
  const r = ok(await b.call('apply_changes', { requestId, operations }));
  assert.equal(r.revision, 6);
  assert.equal(b.commits(), 1);
  assert.equal(b.fake.requests.size, 1);
  assert.equal(stored(b, 'garlic').quantity, 9);
  assert.equal(ok(await b.call('apply_changes', { requestId, operations })).replayed, true);
  assert.equal(b.commits(), 1);
  ok(await b.call('undo_request', { requestId, undoRequestId: nextId('undo') }));
  assert.equal(stored(b, 'garlic').quantity, GARLIC.quantity);
});

const out = (ingredientId) => ({ tool: 'mark_out_of_stock', args: { ingredientId } });
const change = (tool, args) => ({ tool, args });
const stripStamp = (p) => { const copy = { ...p }; delete copy.updatedAt; delete copy.historyAt; return copy; };
const businessPantry = (b) => b.fake.store.fields.pantry.map(stripStamp).sort((a, z) => String(a.id).localeCompare(String(z.id)));

test('confirmation: distinct removals need exact operations and revision token; one removal does not', async () => {
  const b = bridge(seed(CHICKEN, GARLIC, SOY));
  const operations = [out('garlic'), change('consume_stock', { ingredientId: 'chicken', quantity: 1000, expectedUnit: 'g' })];
  await refusedCall(b, 'apply_changes', { operations }, 'confirmation_required');
  const before = b.snapshot();
  const preview = ok(await b.call('apply_changes', { operations, dryRun: true }));
  assert.equal(b.snapshot(), before);
  assert.equal(preview.revision, 5);
  assert.equal(preview.removedCount, 2);
  assert.equal(preview.operations[1].result.removed, true);
  assert.match(preview.confirmToken, /^[a-f0-9]{64}$/);
  await refusedCall(b, 'apply_changes', { operations: [...operations].reverse(), confirmToken: preview.confirmToken }, 'confirmation_required');
  await refusedCall(b, 'apply_changes', { operations, confirmToken: '0'.repeat(64) }, 'confirmation_required');
  ok(await b.call('mark_in_stock', { ingredientId: 'soy' }));
  // A real revision change invalidates a previously previewed token.
  ok(await b.call('add_stock', { ingredientId: 'garlic', quantity: 1, expectedUnit: 'pcs' }));
  await refusedCall(b, 'apply_changes', { operations, confirmToken: preview.confirmToken }, 'confirmation_required');
  const next = ok(await b.call('apply_changes', { operations, dryRun: true }));
  const r = ok(await b.call('apply_changes', { operations, expectedRevision: next.revision, confirmToken: next.confirmToken }));
  assert.equal(r.removedCount, 2);
  assert.deepEqual(b.fake.store.fields.pantry.map((p) => p.id), ['soy']);
  const single = bridge(seed(GARLIC, SOY));
  ok(await single.call('apply_changes', { operations: [out('garlic'), out('soy')] }));
  assert.equal(stored(single, 'soy').stockLevel, 'empty', 'staple emptied, not a second removal');
});

test('refusal: later failed operation rolls back additions, edits, tombstones and request record', async () => {
  const b = bridge(seed(CHICKEN, GARLIC));
  const prefixes = [
    change('add_pantry_item', { name: 'Synthetic Grain', foodType: 'bread-grain', storage: 'counter' }),
    out('garlic'),
    change('update_pantry_item', { ingredientId: 'chicken', storage: 'freezer' })
  ];
  await refusedCall(b, 'apply_changes', { operations: [...prefixes, out('missing')] }, /operation 4 \(mark_out_of_stock\): not_found/);
  const repeated = bridge(seed(GARLIC));
  assert.equal(ok(await repeated.call('apply_changes', { operations: [out('garlic'), out('garlic')] })).removedCount, 1);
  await refusedCall(b, 'apply_changes', { operations: [out('garlic'), change('consume_stock', { ingredientId: 'chicken', quantity: 1001, expectedUnit: 'g' })] }, /operation 2 \(consume_stock\): insufficient_stock/);
  await refusedCall(b, 'apply_changes', { operations: [change('add_pantry_item', { name: 'Synthetic unknown food' })] }, /operation 1 \(add_pantry_item\): needs_food_type/);
});

test('confirmation: a conversion removing two lots requires preview; preview new ids are provisional', async () => {
  const b = bridge(seed(CHICKEN, GARLIC));
  const operations = [change('convert_stock', {
    consume: [line('chicken', 1000, 'g'), line('garlic', 10, 'pcs')], produce: MARINADE
  })];
  await refusedCall(b, 'apply_changes', { operations }, 'confirmation_required');
  const preview = ok(await b.call('apply_changes', { operations, dryRun: true }));
  const result = ok(await b.call('apply_changes', { operations, expectedRevision: preview.revision, confirmToken: preview.confirmToken }));
  assert.equal(result.removedCount, 2);
  const provisional = preview.operations[0].result.produced.item.ingredientId;
  const real = result.operations[0].result.produced.item.ingredientId;
  assert.notEqual(real, provisional);
  assert.equal(stored(b, provisional), undefined);
  assert.ok(stored(b, real));
});

test('class: every raw type and thaw method matches sequential freeze/thaw with exact business undo', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: CLOCK_MS });
  for (const foodType of ['raw-meat', 'raw-poultry', 'raw-seafood', 'cured-meat']) {
    for (const thawMethod of ['fridge', 'cold-water', 'microwave']) {
      const initial = seed(lot('raw', 'Synthetic food', { foodType, purchaseDate: TODAY, fridgeDaysUsed: 0, fridgeSince: TODAY }));
      const b = bridge(initial);
      const seq = bridge(structuredClone(initial));
      const before = businessPantry(b);
      const operations = [change('update_pantry_item', { ingredientId: 'raw', storage: 'freezer' }),
        change('update_pantry_item', { ingredientId: 'raw', storage: 'fridge', thawedToday: true, thawMethod })];
      const requestId = nextId('class-history');
      const r = ok(await b.call('apply_changes', { requestId, operations }));
      for (let i = 0; i < operations.length; i++) {
        const { revision, ...result } = ok(await seq.call(operations[i].tool, operations[i].args));
        assert.deepEqual(r.operations[i].result, result);
      }
      assert.deepEqual(b.fake.store.fields.pantry, seq.fake.store.fields.pantry);
      if (stored(b, 'raw').fridgeDaysUsed > initial.pantry[0].fridgeDaysUsed) {
        await refusedCall(b, 'undo_request', { requestId, undoRequestId: nextId('class-undo') }, 'unsafe_restore');
      } else {
        ok(await b.call('undo_request', { requestId, undoRequestId: nextId('class-undo') }));
        assert.deepEqual(businessPantry(b), before);
        assert.equal(historyCurrent(stored(b, 'raw')), true);
      }
    }
  }
});

test('schema: only 1..10 allowed strict operations and no nested request envelopes', async () => {
  const b = bridge(seed(GARLIC));
  for (const operations of [[], Array(11).fill(out('garlic')), [{ tool: 'undo_request', args: {} }],
    [{ ...out('garlic'), args: { ingredientId: 'garlic', requestId: 'nested-001' } }],
    [{ ...out('garlic'), args: { ingredientId: 'garlic', expectedRevision: 5 } }],
    [change('consume_stock', { ingredientId: 'garlic', quantity: -1, expectedUnit: 'pcs' })],
    [change('update_pantry_item', { ingredientId: 'garlic', surprise: true })]]) {
    const before = b.snapshot();
    const r = await b.call('apply_changes', { operations });
    assert.equal(r.result.isError, true, JSON.stringify(operations));
    assert.equal(b.snapshot(), before);
    assert.equal(b.commits(), 0);
  }
  const ten = Array(10).fill(change('mark_in_stock', { ingredientId: 'soy' }));
  const noops = bridge(seed(SOY));
  const r = ok(await noops.call('apply_changes', { operations: ten }));
  assert.equal(r.operations.length, 10);
  assert.equal(r.revision, 5);
  assert.equal(noops.commits(), 1, 'one request record even for all no-ops');
});

test('history: freeze then thaw uses intermediate history without resetting purchase date; undo restores history', async () => {
  for (const thawMethod of ['fridge', 'cold-water', 'microwave']) {
    const b = bridge(seed(CHICKEN, GARLIC));
    const before = businessPantry(b);
    const requestId = nextId('history');
    const r = ok(await b.call('apply_changes', { requestId, operations: [
      change('update_pantry_item', { ingredientId: 'chicken', storage: 'freezer' }),
      change('update_pantry_item', { ingredientId: 'chicken', storage: 'fridge', thawedToday: true, thawMethod })
    ] }));
    assert.equal(r.operations[0].result.item.storage, 'freezer');
    assert.equal(r.operations[1].result.item.storage, 'fridge');
    assert.equal(stored(b, 'chicken').purchaseDate, CHICKEN.purchaseDate);
    assert.equal(stored(b, 'chicken').fridgeDaysUsed, 1);
    assert.equal(stored(b, 'chicken').fridgeSince, TODAY);
    assert.equal(stored(b, 'chicken').thawMethod, thawMethod);
    assert.equal(historyCurrent(stored(b, 'chicken')), true);
    ok(await b.call('undo_request', { requestId, undoRequestId: nextId('undo') }));
    assert.deepEqual(businessPantry(b), before);
  }
  const legacy = bridge(seed(lot('legacy', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-10) })));
  await refusedCall(legacy, 'apply_changes', { operations: [change('update_pantry_item', {
    ingredientId: 'legacy', storage: 'fridge', thawedToday: true, thawMethod: 'fridge'
  })] }, /operation 1 .*needs_storage_history/);
  ok(await legacy.call('apply_changes', { operations: [change('update_pantry_item', {
    ingredientId: 'legacy', storage: 'fridge', thawedToday: true, thawMethod: 'fridge', fridgeDaysBeforeFreeze: 0
  })] }));
  assert.equal(stored(legacy, 'legacy').purchaseDate, DAY(-10));
});

test('undo: unaffected edits preserved; any touched edit refuses the whole batch', async () => {
  for (const affected of [false, true]) {
    const b = bridge(seed(CHICKEN, GARLIC, SOY));
    const before = businessPantry(b);
    const requestId = nextId('undo-batch');
    const result = ok(await b.call('apply_changes', { requestId, operations: [
      out('garlic'), change('add_pantry_item', { name: 'Synthetic Grain', foodType: 'bread-grain', storage: 'counter' }),
      change('update_pantry_item', { ingredientId: 'chicken', storage: 'freezer' })
    ] }));
    const madeId = result.operations[1].result.item.ingredientId;
    stored(b, affected ? 'chicken' : 'soy').name = 'Changed by app';
    if (affected) await refusedCall(b, 'undo_request', { requestId, undoRequestId: nextId('undo') }, 'changed_since');
    else {
      ok(await b.call('undo_request', { requestId, undoRequestId: nextId('undo') }));
      assert.equal(stored(b, 'soy').name, 'Changed by app');
      assert.deepEqual(stripStamp(stored(b, 'chicken')), before.find((p) => p.id === 'chicken'));
      assert.deepEqual(stripStamp(stored(b, 'garlic')), before.find((p) => p.id === 'garlic'));
      assert.equal(stored(b, madeId), undefined);
      assert.ok(b.fake.store.fields.deletions.pantry[madeId]);
      assert.equal(Object.hasOwn(b.fake.store.fields.deletions.pantry, 'garlic'), false);
    }
  }
});

test('undo: thaw batch cannot hide elapsed fridge time by returning to freezer', async () => {
  const b = bridge(seed(lot('frozen', 'Chicken Breast', { storage: 'freezer', frozenOn: DAY(-5), fridgeDaysUsed: 0 })));
  const requestId = nextId('thaw-batch');
  ok(await b.call('apply_changes', { requestId, operations: [change('update_pantry_item', {
    ingredientId: 'frozen', storage: 'fridge', thawedToday: true, thawMethod: 'cold-water'
  })] }));
  b.setDay(1);
  await refusedCall(b, 'undo_request', { requestId, undoRequestId: nextId('undo') }, 'unsafe_restore');
});

test('authorization: actual and preview both require owner write scope before any I/O', async () => {
  for (const dryRun of [true, false]) {
    for (const kind of ['scope', 'owner', 'expired']) {
      const ctx = context();
      if (kind === 'scope') ctx.auth.scope = [MCP_SCOPE];
      if (kind === 'owner') ctx.auth.userId = 'another-owner';
      if (kind === 'expired') ctx.auth.expiresAt = NOW - 1;
      let reads = 0;
      const deps = { nowSeconds: NOW, fetchImpl: () => { reads++; throw new Error('unexpected I/O'); } };
      const message = await routeRequest(rpc('tools/call', { name: 'apply_changes', arguments: {
        requestId: nextId('auth'), expectedRevision: 5, dryRun, operations: [out('garlic')]
      } }), testEnv(), deps, ctx).then(messageOf);
      assert.equal(message.result.isError, true);
      assert.equal(reads, 0);
      assert.ok(message.result._meta['mcp/www_authenticate']);
    }
  }
});

test('undo: edited then removed lots cannot erase intervening thaw history', async () => {
  for (const method of ['fridge', 'cold-water', 'microwave']) {
    for (const remove of ['consume_stock', 'convert_stock']) {
      for (const undoDay of [0, 1]) {
        const b = bridge(seed(lot('frozen', 'Chicken Breast', { storage: 'freezer', frozenOn: DAY(-5), fridgeDaysUsed: 0 })));
        const requestId = nextId('removed-thaw');
        const removal = remove === 'consume_stock'
          ? change(remove, { ingredientId: 'frozen', quantity: 1, expectedUnit: 'kg' })
          : change(remove, { consume: [line('frozen', 1, 'kg')], produce: MARINADE });
        ok(await b.call('apply_changes', { requestId, operations: [change('update_pantry_item', {
          ingredientId: 'frozen', storage: 'fridge', thawedToday: true, thawMethod: method
        }), removal] }));
        assert.equal(stored(b, 'frozen'), undefined);
        b.setDay(undoDay);
        await refusedCall(b, 'undo_request', { requestId, undoRequestId: nextId('undo') }, 'unsafe_restore');
      }
    }
  }
});

test('races: stale read and commit conflict leave no partial data or spent request id', async () => {
  const b = bridge(seed(CHICKEN, GARLIC));
  const operations = [out('garlic'), change('update_pantry_item', { ingredientId: 'chicken', storage: 'freezer' })];
  await refusedCall(b, 'apply_changes', { expectedRevision: 4, operations }, 'revision_conflict');
  const priorFetch = b.deps.fetchImpl;
  let raced;
  b.deps.fetchImpl = async (url, init) => {
    if (new URL(url).pathname.endsWith('/documents:commit')) {
      simulateAppWrite(b.fake, (fields) => { fields.pantry[0].name = 'App edit won'; });
      raced = structuredClone(b.fake.store);
    }
    return priorFetch(url, init);
  };
  const requestId = nextId('race');
  const r = await b.call('apply_changes', { requestId, operations });
  assert.equal(r.result.isError, true);
  assert.match(text(r), /^revision_conflict:/);
  assert.deepEqual(b.fake.store, raced);
  assert.equal(b.fake.requests.size, 0);
  assert.equal(b.fake.counters.commits, 0);
});

test('concurrency: identical simultaneous batch writes replay once, different ids conflict', async () => {
  for (const sameId of [true, false]) {
    const b = bridge(seed(GARLIC));
    const operations = [change('add_stock', { ingredientId: 'garlic', quantity: 1, expectedUnit: 'pcs' })];
    const requestId = nextId('race');
    const results = await Promise.all([
      b.raw('apply_changes', { requestId, expectedRevision: 5, operations }),
      b.raw('apply_changes', { requestId: sameId ? requestId : nextId('race'), expectedRevision: 5, operations })
    ]);
    assert.equal(stored(b, 'garlic').quantity, 11);
    assert.equal(b.fake.requests.size, 1);
    assert.equal(b.fake.counters.commits, 1);
    if (sameId) assert.equal(results.filter((r) => ok(r).replayed === true).length, 1);
    else {
      assert.equal(results.filter((r) => r.result.isError).length, 1);
      assert.match(text(results.find((r) => r.result.isError)), /^revision_conflict:/);
    }
  }
});

test('replay: canonical key order survives; changing operation order or arguments reuses id', async () => {
  const b = bridge(seed(GARLIC));
  const requestId = nextId('replay');
  const operations = [change('add_stock', { ingredientId: 'garlic', quantity: 2, expectedUnit: 'pcs' }),
    change('consume_stock', { ingredientId: 'garlic', quantity: 1, expectedUnit: 'pcs' })];
  ok(await b.call('apply_changes', { requestId, operations }));
  assert.equal(ok(await b.call('apply_changes', { requestId, operations: operations.map((op) => ({
    args: Object.fromEntries(Object.entries(op.args).reverse()), tool: op.tool
  })) })).replayed, true);
  await refusedCall(b, 'apply_changes', { requestId, operations: [...operations].reverse() }, 'request_id_reused');
});

test('property: 120 seeded batches equal sequential canonical tools; atomic undo restores every business field', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: CLOCK_MS });
  let state = 0xA99101;
  const pick = (n) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % n; };
  const counts = new Set();
  for (let sample = 0; sample < 120; sample++) {
    const initial = seed(CHICKEN, GARLIC, SOY);
    const b = bridge(initial);
    const sequential = bridge(structuredClone(initial));
    const operations = [];
    const length = 1 + pick(10);
    for (let i = 0; i < length; i++) {
      const kind = pick(9);
      if (kind === 0) operations.push(change('add_stock', { ingredientId: 'garlic', quantity: 1 + pick(3), expectedUnit: 'pcs' }));
      if (kind === 1) operations.push(change('consume_stock', { ingredientId: 'chicken', quantity: 1 + pick(5), expectedUnit: 'g' }));
      if (kind === 2) operations.push(change('set_inventory_quantity', { ingredientId: 'garlic', quantity: 5 + pick(20), expectedUnit: 'pcs' }));
      if (kind === 3) operations.push(change('set_stock_level', { ingredientId: 'soy', level: ['full', 'ok', 'low', 'empty'][pick(4)] }));
      if (kind === 4) operations.push(change('mark_in_stock', { ingredientId: 'soy' }));
      if (kind === 5) operations.push(out('soy'));
      if (kind === 6) operations.push(change('update_pantry_item', { ingredientId: 'garlic', storage: ['counter', 'fridge'][pick(2)] }));
      if (kind === 7) operations.push(change('add_pantry_item', { name: 'Synthetic Grain ' + i, foodType: 'bread-grain', storage: 'counter' }));
      if (kind === 8) operations.push(change('convert_stock', { consume: [line('chicken', 1, 'g')],
        produce: { name: 'Prepared poultry ' + i, foodType: 'raw-poultry', storage: 'fridge', prepared: true, quantity: 1, unit: 'g' } }));
    }
    const requestId = nextId('property');
    const before = businessPantry(b);
    const actual = ok(await b.call('apply_changes', { requestId, operations }));
    for (let i = 0; i < operations.length; i++) {
      const op = operations[i]; counts.add(op.tool);
      const { revision, ...expected } = ok(await sequential.call(op.tool, op.args));
      assert.deepEqual(actual.operations[i], { index: i + 1, tool: op.tool, result: expected }, 'sample ' + sample + ' op ' + i);
    }
    assert.deepEqual(b.fake.store.fields.pantry, sequential.fake.store.fields.pantry, 'sample ' + sample);
    assert.deepEqual(b.fake.store.fields.deletions, sequential.fake.store.fields.deletions);
    assert.deepEqual(b.fake.store.fields.cookedMeals, initial.cookedMeals);
    assert.deepEqual(b.fake.store.fields.mealConsumptions, initial.mealConsumptions);
    const original = b.fake.requestRecord(requestId);
    const hasChanges = original.before.pantry.length || (original.added.pantry || []).length;
    if (hasChanges) {
      ok(await b.call('undo_request', { requestId, undoRequestId: nextId('property-undo') }));
      assert.deepEqual(businessPantry(b), before, 'sample ' + sample + ' exact business fields after undo');
      for (const p of initial.pantry) {
        assert.equal(stored(b, p.id).purchaseDate, p.purchaseDate);
        if (HISTORY_FIELDS.some((key) => key in p)) assert.equal(historyCurrent(stored(b, p.id)), true);
      }
      for (const p of original.added.pantry || []) assert.ok(b.fake.store.fields.deletions.pantry[p.id]);
      assert.deepEqual(b.fake.store.fields.cookedMeals, initial.cookedMeals);
      assert.deepEqual(b.fake.store.fields.mealConsumptions, initial.mealConsumptions);
    }
  }
  assert.equal(counts.size, 9, 'all allowlisted operations exercised');
});
