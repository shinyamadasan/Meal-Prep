import test from 'node:test';
import assert from 'node:assert/strict';
import { McpServer } from '@modelcontextprotocol/server';
import { handleMcpRequest } from '../src/mcp.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE } from '../src/mcpAuth.js';
import { testEnv } from './support/fixtures.js';
import { createFakeFirestore } from './support/fakeFirestore.js';

const NOW = 1_800_000_000;
const PROTOCOL_META = 'io.modelcontextprotocol/protocolVersion';
function context() {
  return { auth: { token: 'synthetic', audience: MCP_RESOURCE, expiresAt: NOW + 300,
    scope: [MCP_SCOPE], userId: 'test-owner-subject', clientId: 'https://chatgpt.com/oauth/client.json' },
  props: { ownerSubject: 'test-owner-subject', issuer: MCP_ISSUER, resource: MCP_RESOURCE, notBefore: NOW - 1 } };
}
function rpc(id, method, params = {}, modern = false) {
  return { jsonrpc: '2.0', id, method, params: modern ? { ...params, _meta: {
    [PROTOCOL_META]: '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}
  } } : params };
}
function request(body, { modern = false, accept = 'application/json, text/event-stream' } = {}) {
  return new Request('https://localhost/mcp', { method: 'POST', headers: {
    Host: 'localhost', Accept: accept, 'Content-Type': 'application/json',
    ...(modern ? { 'MCP-Protocol-Version': '2026-07-28',
      ...(body.method ? { 'Mcp-Method': body.method } : {}),
      ...(body.params?.name ? { 'Mcp-Name': body.params.name } : {}) } : {})
  }, body: typeof body === 'string' ? body : JSON.stringify(body) });
}
function dependencies(overrides = {}) {
  return { nowSeconds: NOW, now: () => new Date(NOW * 1000), getFirestoreAccessToken: async () => 'synthetic',
    getUserDocument: async () => ({ revision: 7, pantry: [], cookedMeals: [] }), ...overrides };
}
async function messages(response) {
  const text = await response.text();
  if (!(response.headers.get('Content-Type') || '').includes('text/event-stream')) {
    const value = JSON.parse(text); return Array.isArray(value) ? value : [value];
  }
  return text.split(/\r?\n/).filter(line => line.startsWith('data: ') && line.slice(6).trim())
    .flatMap(line => { const value = JSON.parse(line.slice(6)); return Array.isArray(value) ? value : [value]; });
}
async function countResponseClones(run) {
  const clone = Response.prototype.clone;
  const copies = [];
  Response.prototype.clone = function () { copies.push(this); return clone.call(this); };
  try { return { value: await run(), copies }; }
  finally { Response.prototype.clone = clone; }
}

test('executed tool responses avoid the full-response clone and remain streamed intact', async () => {
  for (const modern of [false, true]) {
    const measured = await countResponseClones(() => handleMcpRequest(
      request(rpc(1, 'tools/call', { name: 'get_inventory', arguments: {} }, modern), { modern }),
      testEnv(), dependencies(), context()));
    assert.equal(measured.copies.length, 0, 'tool payload must not be cloned for discovery decoration; modern=' + modern);
    assert.equal(measured.value.bodyUsed, false);
    const [message] = await messages(measured.value);
    assert.equal(message.result.structuredContent.revision, 7);
  }
});

test('legacy mixed discovery/tool batches keep all discovery security schemes', async () => {
  for (const methods of [['tools/list', 'tools/call'], ['tools/call', 'tools/list']]) {
    const body = methods.map((method, id) => rpc(id + 1, method,
      method === 'tools/call' ? { name: 'get_inventory', arguments: {} } : {}));
    const measured = await countResponseClones(() => handleMcpRequest(request(body), testEnv(), dependencies(), context()));
    const result = await messages(measured.value);
    const listed = result.find(message => message.result?.tools);
    assert.ok(listed, 'supported legacy batch must retain discovery');
    assert.equal(listed.result.tools.length, 15);
    for (const tool of listed.result.tools) assert.deepEqual(tool.securitySchemes, tool._meta.securitySchemes);
    assert.equal(result.find(message => message.result?.structuredContent)?.result.structuredContent.revision, 7);
    assert.equal(measured.copies.length, 1, 'mixed discovery must retain its decorator');
  }
});

test('discovery keeps security schemes for supported JSON and SSE response modes', async () => {
  const contentTypes = new Set();
  for (const options of [{ modern: false }, { modern: true }, { modern: true, accept: 'application/json' }]) {
    const measured = await countResponseClones(() => handleMcpRequest(
      request(rpc(1, 'tools/list', {}, options.modern), options), testEnv(), dependencies(), context()));
    assert.equal(measured.value.status, 200);
    contentTypes.add(measured.value.headers.get('Content-Type').split(';')[0]);
    const [listed] = await messages(measured.value);
    assert.equal(listed.result.tools.length, 15);
    for (const tool of listed.result.tools) assert.deepEqual(tool.securitySchemes, tool._meta.securitySchemes);
    assert.equal(measured.copies.length, 1);
  }
  assert.ok(contentTypes.has('application/json'));
  assert.ok(contentTypes.has('text/event-stream'));
});

test('modern and mixed-era discovery/tool batch arrays are rejected without executing a tool', async () => {
  const original = McpServer.prototype.registerTool;
  let executed = 0;
  McpServer.prototype.registerTool = function (name, definition, callback) {
    return original.call(this, name, definition, (...args) => { executed++; return callback(...args); });
  };
  try {
    for (const modes of [[true, true], [false, true], [true, false]]) {
      const body = [rpc(1, 'tools/list', {}, modes[0]),
        rpc(2, 'tools/call', { name: 'get_inventory', arguments: {} }, modes[1])];
      const response = await handleMcpRequest(request(body, { modern: true }), testEnv(), dependencies(), context());
      assert.equal(response.status, 400);
      const result = await messages(response);
      assert.ok(result[0].error);
      assert.match(result[0].error.message, /batch/i);
    }
  } finally { McpServer.prototype.registerTool = original; }
  assert.equal(executed, 0);
});

test('interleaved requests keep independent markers and await tool completion without consuming its body', { timeout: 5000 }, async () => {
  let finishRead;
  const pending = new Promise(resolve => { finishRead = resolve; });
  let enteredRead;
  const entered = new Promise(resolve => { enteredRead = resolve; });
  const env = Object.freeze(testEnv());
  const ctx = context();
  Object.freeze(ctx.auth); Object.freeze(ctx.props); Object.freeze(ctx);
  const deps = Object.freeze(dependencies({ getUserDocument: () => { enteredRead(); return pending; } }));
  try {
    const measured = await countResponseClones(async () => {
      let returned = false;
      const completed = handleMcpRequest(request(rpc(1, 'tools/call', { name: 'get_inventory', arguments: {} })), env, deps, ctx)
        .then(response => { returned = true; return response; });
      await entered;
      assert.equal(returned, false, 'tool completion remains part of the existing await contract');
      const listed = await handleMcpRequest(request(rpc(2, 'tools/list')), env, dependencies(), ctx);
      const [discovery] = await messages(listed);
      assert.equal(discovery.result.tools.length, 15);
      for (const item of discovery.result.tools) assert.deepEqual(item.securitySchemes, item._meta.securitySchemes);
      assert.equal(returned, false);
      finishRead({ revision: 9, pantry: [], cookedMeals: [] });
      const tool = await completed;
      assert.equal(tool.bodyUsed, false, 'completion must not require consuming or cloning the body');
      assert.equal((await messages(tool))[0].result.structuredContent.revision, 9);
      return tool;
    });
    assert.equal(measured.copies.length, 1, 'only the independent discovery request may be cloned');
    const next = await countResponseClones(() => handleMcpRequest(
      request(rpc(3, 'tools/call', { name: 'get_inventory', arguments: {} })), env, dependencies(), ctx));
    assert.equal(next.copies.length, 0, 'an earlier discovery cannot leak into the next request');
    assert.equal((await messages(next.value))[0].result.structuredContent.revision, 7);
  } finally { finishRead({ revision: 9, pantry: [], cookedMeals: [] }); }
});

test('a tool-only legacy batch waits for every pending handler without cloning any response', { timeout: 5000 }, async () => {
  const pending = [];
  let enteredAll;
  const entered = new Promise(resolve => { enteredAll = resolve; });
  const deps = dependencies({ getUserDocument: () => new Promise(resolve => {
    pending.push(resolve);
    if (pending.length === 2) enteredAll();
  }) });
  try {
    const measured = await countResponseClones(async () => {
      let returned = false;
      const completed = handleMcpRequest(request([
        rpc(1, 'tools/call', { name: 'get_inventory', arguments: {} }),
        rpc(2, 'tools/call', { name: 'get_ready_food', arguments: {} })
      ]), testEnv(), deps, context()).then(response => { returned = true; return response; });
      await entered;
      pending[0]({ revision: 11, pantry: [], cookedMeals: [] });
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(returned, false, 'settling one batch member must not finish the exchange');
      pending[1]({ revision: 22, pantry: [], cookedMeals: [] });
      const response = await completed;
      assert.equal(response.bodyUsed, false);
      return messages(response);
    });
    assert.equal(measured.copies.length, 0);
    assert.deepEqual(measured.value.map(item => item.result.structuredContent.revision).sort(), [11, 22]);
  } finally {
    for (const finish of pending) finish({ revision: 0, pantry: [], cookedMeals: [] });
  }
});

test('a mixed read/write tool batch commits before returning while preserving its unconsumed response', { timeout: 5000 }, async () => {
  const fake = createFakeFirestore({ fields: { version: 0, pantry: [
    { id: 'eggs', name: 'Eggs', quantity: 4, unit: 'pcs', staple: false }
  ], cookedMeals: [], deletions: {} } });
  let releaseCommit;
  const pending = new Promise(resolve => { releaseCommit = resolve; });
  let enteredCommit;
  const entered = new Promise(resolve => { enteredCommit = resolve; });
  const deps = dependencies({ fetchImpl: async (url, init) => {
    if (new URL(url).pathname.endsWith('/documents:commit')) { enteredCommit(); await pending; }
    return fake.fetch(url, init);
  } });
  delete deps.getUserDocument;
  const ctx = context(); ctx.auth.scope = [MCP_SCOPE, 'mealprep:write'];
  try {
    const measured = await countResponseClones(async () => {
      let returned = false;
      const completed = handleMcpRequest(request([
        rpc(1, 'tools/call', { name: 'get_inventory', arguments: {} }),
        rpc(2, 'tools/call', { name: 'set_inventory_quantity', arguments: {
          requestId: 'stream-batch-write', expectedRevision: 0, ingredientId: 'eggs', expectedUnit: 'pcs', quantity: 5
        } })
      ]), testEnv(), deps, ctx).then(response => { returned = true; return response; });
      await entered;
      assert.equal(returned, false);
      assert.equal(fake.counters.commits, 0);
      releaseCommit();
      const response = await completed;
      assert.equal(fake.counters.commits, 1);
      assert.equal(fake.store.fields.pantry[0].quantity, 5);
      assert.equal(response.bodyUsed, false);
      return messages(response);
    });
    assert.equal(measured.copies.length, 0);
    assert.ok(measured.value.every(item => !item.error && !item.result.isError));
  } finally { releaseCommit(); }
});

test('SDK malformed, oversized and invalid-tool validation remains intact before data access', async () => {
  let reads = 0;
  const deps = dependencies({ getUserDocument: async () => { reads++; throw new Error('must not read'); } });
  const oversized = rpc(1, 'tools/call', { name: 'get_inventory', arguments: { padding: 'é'.repeat(4096) } });
  assert.ok(new TextEncoder().encode(JSON.stringify(oversized)).length > 8 * 1024);
  for (const [body, status] of [['{malformed', 400], [oversized, 413]]) {
    const response = await handleMcpRequest(request(body), testEnv(), deps, context());
    assert.equal(response.status, status);
    assert.ok((await messages(response))[0].error);
  }
  const invalid = await countResponseClones(() => handleMcpRequest(
    request(rpc(2, 'tools/call', { name: 'get_inventory', arguments: { unexpected: true } })), testEnv(), deps, context()));
  assert.equal(invalid.copies.length, 0);
  assert.equal((await messages(invalid.value))[0].result.isError, true);
  assert.equal(reads, 0);
});

test('a rejected SDK tool handler still returns its protocol error rather than rejecting fetch', async () => {
  const measured = await countResponseClones(() => handleMcpRequest(
    request(rpc(1, 'tools/call', { name: 'missing-tool', arguments: {} })), testEnv(), dependencies(), context()));
  assert.equal(measured.copies.length, 0);
  const [result] = await messages(measured.value);
  assert.equal(result.error.code, -32602);
  assert.match(result.error.message, /not found/);
});

test('scope and expiry refusals retain challenge metadata without cloning or reading inventory', async () => {
  let reads = 0;
  for (const change of ['scope', 'expiry']) {
    const denied = context();
    if (change === 'scope') denied.auth.scope = ['mealprep:write'];
    else denied.auth.expiresAt = NOW;
    const measured = await countResponseClones(() => handleMcpRequest(
      request(rpc(1, 'tools/call', { name: 'get_inventory', arguments: {} })), testEnv(),
      dependencies({ getUserDocument: async () => { reads++; throw new Error('must not read'); } }), denied));
    assert.equal(measured.copies.length, 0);
    const [result] = await messages(measured.value);
    assert.equal(result.result.isError, true);
    assert.ok(result.result._meta['mcp/www_authenticate'][0].includes(change === 'scope' ? 'insufficient_scope' : 'invalid_token'));
  }
  assert.equal(reads, 0);
});
