import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMcpRequest } from '../src/mcp.js';
import { encodeRequestRecord } from '../src/firestore.js';
import { buildRequestRecord } from '../src/operations/requests.js';
import { resetAccessTokenCache } from '../src/auth.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { createFakeFirestore } from './support/fakeFirestore.js';
import { testEnv } from './support/fixtures.js';

const NOW = 1_800_000_000;
function context() { return { auth: { token: 'synthetic', audience: MCP_RESOURCE, expiresAt: NOW + 300,
  scope: [MCP_SCOPE, MCP_WRITE_SCOPE], userId: 'test-owner-subject', clientId: 'https://chatgpt.com/oauth/client.json' },
  props: { ownerSubject: 'test-owner-subject', issuer: MCP_ISSUER, resource: MCP_RESOURCE, notBefore: NOW - 1 } }; }
function call(i, name, args) { return { jsonrpc: '2.0', id: i, method: 'tools/call', params: { name, ...(args ? { arguments: args } : {}) } }; }
async function run(fake, calls, ctx = context(), overrides = {}) {
  resetAccessTokenCache();
  const urls = [];
  const response = await handleMcpRequest(new Request('https://localhost/mcp', { method: 'POST', headers: {
    Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json'
  }, body: JSON.stringify(calls) }), testEnv(), { nowSeconds: NOW, now: () => NOW * 1000,
    fetchImpl: async (url, init) => { urls.push(String(url)); assert.ok(urls.length <= 50, 'Free external fetch budget exceeded'); return fake.fetch(url, init); }, ...overrides }, ctx);
  const text = await response.text();
  const messages = text.startsWith('data:') || text.includes('\ndata:') ? text.split(/\r?\n/).filter(line => line.startsWith('data: ')).flatMap(line => JSON.parse(line.slice(6))) : JSON.parse(text);
  return { urls, messages: Array.isArray(messages) ? messages : [messages] };
}
function fixture() { return createFakeFirestore({ fields: { version: 0, pantry: Array.from({ length: 1000 }, (_, i) => ({
  id: i ? 'lot-' + i : 'a', name: 'Dry rice', quantity: 1, unit: 'kg', staple: true, inStock: true, stockLevel: 'full'
})), cookedMeals: [], deletions: {} } }); }

test('real SDK/Firestore transport: cold100-read8191-byte batch uses two external fetches with1000lots', async () => {
  const calls = Array.from({ length: 100 }, (_, i) => call(i, 'get_inventory'));
  assert.equal(Buffer.byteLength(JSON.stringify(calls)), 8191);
  const result = await run(fixture(), calls);
  assert.equal(result.messages.length, 100);
  assert.ok(result.messages.every(message => message.result.structuredContent.items.length === 1000));
  assert.equal(result.urls.length, 2);
});

test('real SDK/Firestore transport:51 independent noop ledger records fit Free capacity and replay', async () => {
  const fake = fixture();
  const calls = Array.from({ length: 51 }, (_, i) => call(i, 'mark_in_stock', { ingredientId: 'a', requestId: String(i).padStart(8, '0'), expectedRevision: 0 }));
  assert.equal(Buffer.byteLength(JSON.stringify(calls)), 8100);
  const result = await run(fake, calls);
  assert.equal(result.messages.length, 51);
  assert.ok(result.messages.every(message => message.result.structuredContent?.ok));
  assert.equal(fake.requests.size, 51);
  assert.equal(fake.store.fields.version, 0);
  assert.equal(result.urls.length, 4);
  const replay = await run(fake, calls);
  assert.ok(replay.messages.every(message => message.result.structuredContent?.replayed));
  assert.equal(replay.urls.length, 2);
});

test('invalid tool callbacks settle enrollment; mixed discovery retains decoration', async () => {
  const calls = [call(1, 'mark_in_stock', { ingredientId: 'a', expectedRevision: 0 }),
    call(2, 'get_inventory'), { jsonrpc: '2.0', id: 3, method: 'tools/list' }];
  const result = await run(fixture(), calls);
  assert.equal(result.messages.length, 3);
  assert.ok(result.messages.find(message => message.result?.tools)?.result.tools.every(tool => tool.securitySchemes));
  assert.equal(result.urls.length, 2);
  const ctx = context(); ctx.auth.scope = [];
  const denied = await run(fixture(), [call(1, 'get_inventory')], ctx);
  assert.equal(denied.urls.length, 0);
});

function undoFixture() {
  const fake = fixture();
  const after = fake.store.fields.pantry[0];
  const before = { ...after, quantity: 2 };
  const record = buildRequestRecord({ tool: 'set_inventory_quantity', argsHash: 'synthetic', actor: 'test-owner-subject',
    nowMs: NOW * 1000, revisionBefore: 0, revisionAfter: 1, result: { ok: true, revision: 1 },
    before: { pantry: [before], cookedMeals: [], deletions: {} }, after: { pantry: [after], cookedMeals: [], deletions: {} }, added: {} });
  fake.requests.set('original', { fields: encodeRequestRecord(record), updateTime: fake.store.updateTime });
  return fake;
}
test('49undo8125-byte batch commits exactly one atomic undo then refreshes originals once', async () => {
  const fake = undoFixture();
  const calls = Array.from({ length: 49 }, (_, i) => call(i, 'undo_request', { requestId: 'original', undoRequestId: String(i).padStart(8, '0'), expectedRevision: 0 }));
  assert.equal(Buffer.byteLength(JSON.stringify(calls)), 8125);
  const result = await run(fake, calls);
  assert.equal(result.messages.filter(message => message.result.structuredContent?.ok).length, 1);
  assert.equal(result.messages.filter(message => message.result.content[0].text.startsWith('already_undone:')).length, 48);
  assert.equal(fake.store.fields.version, 1);
  assert.equal(fake.requests.size, 2);
  assert.equal(result.urls.length, 5);
});

test('delayed hash completion cannot split ledger reads or noop writes into individual calls', async () => {
  const fake = fixture();
  const original = globalThis.crypto;
  let n = 0;
  const cryptoImpl = { randomUUID: () => original.randomUUID(), subtle: { ...original.subtle,
    importKey: (...args) => original.subtle.importKey(...args), sign: (...args) => original.subtle.sign(...args),
    async digest(...args) { await new Promise(resolve => setTimeout(resolve, ++n * 2)); return original.subtle.digest(...args); }
  } };
  const calls = Array.from({ length: 51 }, (_, i) => call(i, 'mark_in_stock', { ingredientId: 'a', requestId: String(i).padStart(8, '0'), expectedRevision: 0 }));
  const result = await run(fake, calls, context(), { cryptoImpl });
  assert.equal(result.urls.length, 4);
  assert.equal(fake.requests.size, 51);
});

test('duplicate IDs singleflight per create while every caller retains its hash check', async () => {
  const fake = fixture();
  const calls = Array.from({ length: 51 }, (_, i) => call(i, 'mark_in_stock', { ingredientId: i % 2 ? 'lot-1' : 'a', requestId: 'same-id0', expectedRevision: 0 }));
  // Longer lot IDs need a smaller supported envelope.
  calls.length = 49;
  const transport = fake.fetch;
  let writes = 0;
  fake.fetch = async (url, init) => {
    if (/\/documents:(batchWrite|commit)$/.test(String(url))) writes += JSON.parse(init.body).writes.length;
    return transport(url, init);
  };
  const result = await run(fake, calls);
  assert.equal(result.messages.length, 49);
  assert.equal(fake.requests.size, 1);
  assert.equal(writes, 1);
  // Either payload may reach the create first; the one real write (ok, not replayed) names the winner.
  const real = result.messages.filter(message => message.result.structuredContent?.ok && !message.result.structuredContent.replayed);
  assert.equal(real.length, 1);
  for (const message of result.messages) {
    if (message.id % 2 === real[0].id % 2) {
      assert.equal(message.result.structuredContent?.ok, true);
      assert.equal(message.result.structuredContent.replayed === true, message.id !== real[0].id);
    } else {
      assert.equal(message.result.isError, true);
      assert.match(message.result.content[0].text, /^request_id_reused:/);
    }
  }
  assert.equal(result.urls.length, 4);
});

test('each independent noop batchWrite status is respected without losing successful siblings', async () => {
  const fake = fixture(), transport = fake.fetch;
  fake.fetch = async (url, init) => {
    if (String(url).endsWith('/documents:batchWrite')) {
      const body = JSON.parse(init.body), status = [], writeResults = [];
      for (let i = 0; i < body.writes.length; i++) {
        if (i % 2) { status.push({ code: 7 }); writeResults.push({}); continue; }
        const response = await transport(url, { ...init, body: JSON.stringify({ writes: [body.writes[i]] }) });
        const result = await response.json(); status.push(result.status[0]); writeResults.push(result.writeResults[0]);
      }
      return Response.json({ status, writeResults });
    }
    return transport(url, init);
  };
  const calls = Array.from({ length: 51 }, (_, i) => call(i, 'mark_in_stock', { ingredientId: 'a', requestId: String(i).padStart(8, '0'), expectedRevision: 0 }));
  const result = await run(fake, calls);
  assert.equal(result.messages.filter(message => message.result.structuredContent?.ok).length, 26);
  assert.equal(result.messages.filter(message => message.result.isError).length, 25);
  assert.equal(fake.requests.size, 26);
  assert.equal(fake.store.fields.version, 0);
  assert.equal(result.urls.length, 4);
});

test('51 concurrent external noop ledger winners are bulk reread once and individually replayed', async () => {
  const fake = fixture(), transport = fake.fetch;
  fake.fetch = async (url, init) => {
    if (String(url).endsWith('/documents:batchWrite')) {
      for (const write of JSON.parse(init.body).writes) fake.requests.set(write.update.name.split('/').at(-1), { fields: write.update.fields, updateTime: fake.store.updateTime });
    }
    return transport(url, init);
  };
  const calls = Array.from({ length: 51 }, (_, i) => call(i, 'mark_in_stock', { ingredientId: 'a', requestId: String(i).padStart(8, '0'), expectedRevision: 0 }));
  const result = await run(fake, calls);
  assert.equal(result.messages.filter(message => message.result.structuredContent?.replayed).length, 51);
  assert.equal(fake.store.fields.version, 0);
  assert.equal(result.urls.length, 5);
});

test('outside app update defeats original Firestore CAS with one commit and one bulk conflict refresh', async () => {
  const fake = fixture(), transport = fake.fetch;
  let commits = 0;
  fake.fetch = async (url, init) => {
    if (String(url).endsWith('/documents:commit')) {
      commits++;
      fake.store.fields.version = 7;
      fake.store.fields.pantry[0].quantity = 77;
      fake.store.updateTime = '2026-12-01T00:00:00Z';
    }
    return transport(url, init);
  };
  const calls = Array.from({ length: 49 }, (_, i) => call(i, 'mark_out_of_stock', { ingredientId: 'a', requestId: String(i).padStart(8, '0'), expectedRevision: 0 }));
  const result = await run(fake, calls);
  assert.equal(commits, 1);
  assert.equal(fake.requests.size, 0);
  assert.equal(fake.store.fields.version, 7);
  assert.equal(fake.store.fields.pantry[0].quantity, 77);
  assert.ok(result.messages.every(message => message.result.content[0].text.startsWith('revision_conflict:')));
  assert.equal(result.urls.length, 7);
});

test('a future revision cannot become eligible after an earlier batch mutation succeeds', async () => {
  const fake = fixture();
  const result = await run(fake, [call(1, 'mark_out_of_stock', { ingredientId: 'a', requestId: 'first000', expectedRevision: 0 }),
    call(2, 'mark_out_of_stock', { ingredientId: 'lot-1', requestId: 'future00', expectedRevision: 1 })]);
  assert.equal(fake.store.fields.version, 1);
  assert.equal(fake.requests.size, 1);
  assert.ok(fake.store.fields.pantry[1].inStock);
  assert.match(result.messages.find(message => message.id === 2).result.content[0].text, /^revision_conflict:/);
});

test('endless external ledger contention fails retryably within Free budget without spending remaining IDs', async () => {
  const fake = fixture(), transport = fake.fetch;
  let commits = 0;
  fake.fetch = async (url, init) => {
    if (String(url).endsWith('/documents:commit')) {
      commits++;
      const write = JSON.parse(init.body).writes.find(write => write.update.name.includes('/mcpRequests/'));
      fake.requests.set(write.update.name.split('/').at(-1), { fields: write.update.fields, updateTime: fake.store.updateTime });
    }
    return transport(url, init);
  };
  const calls = Array.from({ length: 49 }, (_, i) => call(i, 'mark_out_of_stock', { ingredientId: 'a', requestId: String(i).padStart(8, '0'), expectedRevision: 0 }));
  const result = await run(fake, calls);
  assert.equal(commits, 10);
  assert.equal(fake.requests.size, 10);
  assert.equal(fake.store.fields.version, 0);
  assert.equal(result.messages.filter(message => message.result.structuredContent?.replayed).length, 10);
  assert.equal(result.messages.filter(message => message.result.content[0].text.startsWith('request_contention:')).length, 39);
  assert.equal(result.urls.length, 24);
});

test('failed bulk reads and rejected invalid callbacks never hang enrollment or touch user state', async () => {
  const fake = fixture(), transport = fake.fetch;
  fake.fetch = (url, init) => String(url).endsWith('/documents:batchGet') ? Promise.resolve(Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 })) : transport(url, init);
  const result = await run(fake, [call(1, 'mark_in_stock', { ingredientId: 'a', requestId: 'failed00', expectedRevision: 0 }), call(2, 'missing_tool')]);
  assert.equal(result.messages.length, 2);
  assert.equal(fake.requests.size, 0);
  assert.equal(result.urls.length, 2);
});

test('a failed conflict-ledger refresh is singleflight including rejection, never a fetch storm', async () => {
  const fake = fixture(), transport = fake.fetch;
  let reads = 0;
  fake.fetch = (url, init) => {
    if (String(url).endsWith('/documents:batchGet') && ++reads > 1) return Promise.resolve(Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 }));
    return transport(url, init);
  };
  const calls = Array.from({ length: 49 }, (_, i) => call(i, 'mark_out_of_stock', { ingredientId: 'a', requestId: String(i).padStart(8, '0'), expectedRevision: 0 }));
  const result = await run(fake, calls);
  assert.equal(fake.store.fields.version, 1);
  assert.equal(fake.requests.size, 1);
  assert.equal(result.messages.filter(message => message.result.structuredContent?.ok).length, 1);
  assert.equal(result.messages.filter(message => message.result.isError).length, 48);
  assert.equal(result.urls.length, 5);
});
