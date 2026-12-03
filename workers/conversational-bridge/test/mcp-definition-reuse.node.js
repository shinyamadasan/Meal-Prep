import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/server';
import { createReadServer, handleMcpRequest } from '../src/mcp.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { testEnv } from './support/fixtures.js';

const BASELINE = '895022ff5bcb77999f6258e7eadea0937399b667';
const NOW = 1_800_000_000;
const oracle = JSON.parse(readFileSync(new URL('./fixtures/mcp-definition-oracle.json', import.meta.url), 'utf8'));
assert.equal(oracle.baseline, BASELINE);

const VALIDATION_INPUTS = [null, undefined, false, 2, '', [], {}, { unexpected: true },
    { requestId: 'valid-request', expectedRevision: 0 },
    { requestId: 'bad space', expectedRevision: -1 },
    { name: 'Synthetic meal', servings: 2, storage: 'fridge', cookedDate: '2026-11-27',
      requestId: 'valid-request', expectedRevision: 0 },
    { ingredientId: 'one', quantity: 2, expectedUnit: 'kg', requestId: 'valid-request', expectedRevision: 0 },
    { ok: true, revision: 0, items: [] }, { ok: true, revision: NaN, items: [] }];

function context(scope = [MCP_SCOPE], overrides = {}) {
  return {
    auth: { token: 'synthetic', audience: MCP_RESOURCE, expiresAt: NOW + 300, scope,
      userId: 'test-owner-subject', clientId: 'https://chatgpt.com/oauth/client.json', ...overrides.auth },
    props: { ownerSubject: 'test-owner-subject', issuer: MCP_ISSUER, resource: MCP_RESOURCE,
      notBefore: NOW - 1, ...overrides.props }
  };
}

function request(method, params = {}) {
  return new Request('https://localhost/mcp', { method: 'POST', headers: {
    Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json'
  }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
}

async function message(response) {
  const text = await response.text();
  const data = text.split(/\r?\n/).find(line => line.startsWith('data: '));
  return JSON.parse(data ? data.slice(6) : text);
}

function captureDefinitions(build) {
  const definitions = new Map();
  const original = McpServer.prototype.registerTool;
  McpServer.prototype.registerTool = function (name, definition, callback) {
    definitions.set(name, { definition, callback });
    return original.call(this, name, definition, callback);
  };
  try { return { server: build(), definitions }; }
  finally { McpServer.prototype.registerTool = original; }
}

test('fresh servers reuse all static definitions, schemas and JSON conversions, never callbacks', () => {
  const first = captureDefinitions(() => createReadServer(testEnv(), {}, context()));
  const second = captureDefinitions(() => createReadServer(testEnv(), {}, context([MCP_WRITE_SCOPE])));
  assert.notEqual(first.server, second.server);
  assert.equal(first.definitions.size, 20);
  for (const [name, current] of first.definitions) {
    const next = second.definitions.get(name);
    assert.equal(current.definition, next.definition, name + ' definition must not be rebuilt per request');
    assert.notEqual(current.callback, next.callback, name + ' callback must retain its own request context');
    for (const io of ['input', 'output']) {
      const schema = current.definition[io + 'Schema'];
      const standard = schema['~standard'];
      assert.equal(schema, next.definition[io + 'Schema']);
      assert.equal(standard.jsonSchema[io]({ target: 'draft-2020-12' }),
        standard.jsonSchema[io]({ target: 'draft-2020-12' }), name + ' JSON schema conversion must be reused');
    }
  }
});

test('existing-tool discovery retains accepted baseline except the corrected add_stock guidance', async () => {
  const current = await message(await handleMcpRequest(request('tools/list'), testEnv(), { nowSeconds: NOW }, context()));
  const prior = oracle.tools;
  assert.equal(current.result.tools.length, 20);
  const existing = structuredClone(current);
  existing.result.tools = existing.result.tools.filter(t => !['split_stock', 'set_ready_food_storage', 'get_recipes', 'get_flavors', 'get_shopping_list'].includes(t.name));
  const addStock = existing.result.tools.find(t => t.name === 'add_stock');
  assert.match(addStock.description, /new purchase with add_pantry_item/);
  addStock.description = addStock.description.replace('new purchase with add_pantry_item.', 'new purchase separately in the app.').replace('with add_pantry_item. On needs_bought_date', 'separately in the app. On needs_bought_date');
  assert.deepEqual(existing, prior);
});

test('precompiled standard adapters preserve all tool validation outcomes and issues', async () => {
  const current = captureDefinitions(() => createReadServer()).definitions;

  for (const [name, { definition }] of current) {
    if (!oracle.validation[name]) continue; // New workflow tools have independent MCP scenario/schema coverage.
    for (const io of ['input', 'output']) {
      const after = definition[io + 'Schema']['~standard'];
      for (const [index, value] of VALIDATION_INPUTS.entries()) {
        const result = JSON.parse(JSON.stringify(await after.validate(value)));
        assert.deepEqual(result, oracle.validation[name][io][index], name + ' ' + io + ' case ' + index);
      }
      assert.deepEqual(after.jsonSchema[io]({ target: 'draft-07' }), oracle.alternateSchemas[name][io],
        name + ' retains conversion behavior for a different target');
    }
  }
});

test('shared definitions never share owner, scope, expiry, environment or document dependencies', async () => {
  const envA = testEnv();
  const envB = testEnv({ MCP_AUTHORIZED_OWNER_SUBJECT: 'owner-b' });
  const calls = { a: 0, b: 0 };
  const dependencies = key => ({ nowSeconds: NOW, now: () => new Date(NOW * 1000),
    getFirestoreAccessToken: async () => 'synthetic',
    getUserDocument: async () => { calls[key]++; return { revision: key === 'a' ? 11 : 22, pantry: [], cookedMeals: [] }; }
  });
  const validA = context();
  const validB = context([MCP_SCOPE], { auth: { userId: 'owner-b' }, props: { ownerSubject: 'owner-b' } });
  const args = { name: 'get_inventory', arguments: {} };
  const [a, b] = await Promise.all([
    handleMcpRequest(request('tools/call', args), envA, dependencies('a'), validA).then(message),
    handleMcpRequest(request('tools/call', args), envB, dependencies('b'), validB).then(message)
  ]);
  assert.equal(a.result.structuredContent.revision, 11);
  assert.equal(b.result.structuredContent.revision, 22);
  assert.deepEqual(calls, { a: 1, b: 1 });
  for (const denied of [context([MCP_WRITE_SCOPE]), context([MCP_SCOPE], { auth: { expiresAt: NOW } }),
    context([MCP_SCOPE], { auth: { userId: 'wrong-owner' } })]) {
    const result = await message(await handleMcpRequest(request('tools/call', args), envA, dependencies('a'), denied));
    assert.equal(result.result.isError, true);
  }
  assert.deepEqual(calls, { a: 1, b: 1 }, 'denied contexts must never inherit an earlier authorized read');
});

test('invalid tool input and malformed output still use the accepted SDK refusal behavior', async () => {
  const deps = { nowSeconds: NOW, now: () => new Date(NOW * 1000),
    getFirestoreAccessToken: async () => 'synthetic',
    getUserDocument: async () => ({ revision: NaN, pantry: [], cookedMeals: [] }) };
  const cases = [{ name: 'get_inventory', arguments: { extra: true } }, { name: 'get_inventory', arguments: {} }];
  for (const [index, args] of cases.entries()) {
    const after = await message(await handleMcpRequest(request('tools/call', args), testEnv(), deps, context()));
    const before = oracle.refusals[index];
    assert.deepEqual(after, before);
    assert.ok(after.error || after.result?.isError, 'invalid data must still be refused');
  }
});
