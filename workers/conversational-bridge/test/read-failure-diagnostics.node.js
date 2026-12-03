import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_RESOURCE, MCP_ISSUER } from '../src/mcpAuth.js';
import { testEnv } from './support/fixtures.js';

for (const stage of ['calendar', 'token', 'document', 'projection']) {
  test('read failure reports only fixed diagnostic fields at ' + stage, async t => {
    const logs = [];
    t.mock.method(console, 'warn', (...args) => logs.push(args));
    const secret = 'PRIVATE_RECORD_AND_CREDENTIAL_SENTINEL';
    const now = 1800000000;
    const env = testEnv();
    if (stage === 'calendar') env.HOUSEHOLD_TIME_ZONE = secret;
    const fail = () => { throw new TypeError(secret); };
    const doc = { revision: 1, pantry: [], cookedMeals: [] };
    if (stage === 'projection') Object.defineProperty(doc, 'cookedMeals', { get: fail });
    const deps = { nowSeconds: now, now: () => now * 1000,
      getFirestoreAccessToken: stage === 'token' ? fail : async () => 'synthetic',
      getUserDocument: stage === 'document' ? fail : async () => doc,
      fetchImpl: async () => { throw Error('External requests forbidden'); } };
    const ctx = { auth: { token: 'synthetic', audience: MCP_RESOURCE, expiresAt: now + 300,
      scope: ['mealprep:read'], userId: 'test-owner-subject', clientId: 'https://chatgpt.com/oauth/client.json' },
      props: { ownerSubject: 'test-owner-subject', issuer: MCP_ISSUER, resource: MCP_RESOURCE, notBefore: now - 1 } };
    const response = await routeRequest(new Request('https://localhost/mcp', { method: 'POST',
      headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_ready_food', arguments: {} } })
    }), env, deps, ctx);
    const text = await response.text();
    assert.match(text, /The meal-prep data could not be read/);
    assert.equal(logs.length, 1);
    assert.deepEqual(logs[0], ['MCP read failed', { tool: 'get_ready_food', stage, category: stage === 'calendar' ? 'other' : 'type' }]);
    assert.ok(!JSON.stringify(logs).includes(secret));
    assert.ok(!text.includes(secret));
  });
}
