import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import entry, { BridgeCompute } from '../src/index.js';
import { resetAccessTokenCache } from '../src/auth.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE } from '../src/mcpAuth.js';
import { createFakeFirestore } from './support/fakeFirestore.js';
import { request, testEnv } from './support/fixtures.js';

// The real provider extends WorkerEntrypoint, which Node does not supply.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'cloudflare:workers') return {
      url: 'data:text/javascript,export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
      shortCircuit: true
    };
    return nextResolve(specifier, context);
  }
});

const originalFetch = globalThis.fetch;
const originalCloudflare = globalThis.Cloudflare;
globalThis.Cloudflare = { compatibilityFlags: { global_fetch_strictly_public: true } };
test.after(() => {
  globalThis.fetch = originalFetch;
  if (originalCloudflare === undefined) delete globalThis.Cloudflare;
  else globalThis.Cloudflare = originalCloudflare;
});

function harness() {
  resetAccessTokenCache();
  const fake = createFakeFirestore({ fields: {
    version: 3, pantry: [{ id: 'eggs', name: 'Eggs', quantity: 6, unit: 'pcs' }],
    cookedMeals: [], deletions: {}
  } });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return fake.fetch(url, init);
  };
  const waits = [];
  const ctx = {
    waitUntil(promise) { waits.push(promise); },
    get storage() { throw new Error('Compute must not access Durable Object storage'); }
  };
  const env = testEnv({ OAUTH_KV: {
    async get() { return null; }, async put() {}, async delete() {},
    async list() { return { keys: [], list_complete: true }; }
  } });
  let object = new BridgeCompute(ctx, env);
  const forwards = [];
  const frontEnv = { BRIDGE_COMPUTE: {
    idFromName(name) { assert.equal(name, 'single-account'); return 'private-object-id'; },
    get(id, options) {
      assert.equal(id, 'private-object-id');
      assert.deepEqual(options, { retry: { maxRetries: 0 } });
      return { fetch(req) { forwards.push(req); return object.fetch(req); } };
    }
  } };
  return { fake, calls, forwards, env, frontEnv, waits,
    fetch(req) { return entry.fetch(req, frontEnv); },
    restart() { object = new BridgeCompute(ctx, env); resetAccessTokenCache(); }
  };
}

test('front entry forwards exact URL, body, authorization and response without secrets', async () => {
  const h = harness();
  const req = request('/v1/inventory?view=all', { headers: { 'X-Untrusted-Owner': 'other' } });
  const response = await h.fetch(req);
  assert.equal(response.status, 200);
  assert.strictEqual(h.forwards[0], req);
  assert.equal(h.forwards[0].headers.get('X-Untrusted-Owner'), 'other');
  assert.equal((await response.json()).revision, 3);
  assert.ok(h.calls.some(call => call.url.includes('/users/test-uid-1')));
  assert.ok(h.calls.every(call => !call.url.includes('/users/other')));
});

test('authorization stays per request, including after successful request and restart', async () => {
  const h = harness();
  assert.equal((await h.fetch(request('/v1/inventory'))).status, 200);
  const reads = h.calls.length;
  for (const token of [null, 'wrong-token']) {
    const response = await h.fetch(request('/v1/inventory', { token }));
    assert.equal(response.status, 401);
  }
  h.restart();
  assert.equal((await h.fetch(request('/v1/inventory', { token: null }))).status, 401);
  assert.equal(h.calls.length, reads, 'unauthorized calls never read Firestore');
});

test('concurrent writes retain Firestore CAS; new instance sees canonical committed state', async () => {
  const h = harness();
  const write = quantity => request('/v1/inventory/set-quantity', {
    method: 'POST', body: { ingredientId: 'eggs', quantity, unit: 'pcs', expectedRevision: 3 }
  });
  const responses = await Promise.all([h.fetch(write(8)), h.fetch(write(10))]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  assert.equal(h.fake.store.fields.version, 4);
  h.restart();
  const read = await h.fetch(request('/v1/inventory'));
  const payload = await read.json();
  assert.equal(payload.revision, 4);
  assert.equal(payload.items[0].quantity, h.fake.store.fields.pantry[0].quantity);
  assert.equal((await h.fetch(write(12))).status, 409);
  assert.equal(h.fake.store.fields.version, 4);
});

test('actual provider discovery and MCP origin/auth refusals survive delegation', async () => {
  const h = harness();
  const metadata = await h.fetch(new Request(MCP_ISSUER + '/.well-known/oauth-authorization-server'));
  assert.equal(metadata.status, 200);
  const body = await metadata.json();
  assert.equal(body.issuer, MCP_ISSUER);
  assert.ok(body.scopes_supported.includes(MCP_SCOPE));
  const mcp = headers => new Request(MCP_RESOURCE, {
    method: 'POST', headers: { Host: new URL(MCP_RESOURCE).host, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  });
  assert.equal((await h.fetch(mcp({}))).status, 401);
  assert.equal((await h.fetch(mcp({ Origin: 'https://attacker.example' }))).status, 403);
  assert.equal((await h.fetch(mcp({ Authorization: 'Bearer untrusted' }))).status, 401);
  assert.equal(h.calls.length, 0, 'discovery and auth refusals never reach Firestore');
});

test('missing binding, rejected stub and lost write response fail closed without retry or local fallback', async () => {
  const h = harness();
  assert.equal((await entry.fetch(request('/v1/inventory'), {})).status, 503);
  let attempts = 0;
  const failedEnv = { BRIDGE_COMPUTE: {
    idFromName() { return 'object'; },
    get(_id, options) {
      assert.deepEqual(options.retry, { maxRetries: 0 });
      return { async fetch() { attempts += 1; throw Object.assign(new Error('private detail'), { retryable: true }); } };
    }
  } };
  const response = await entry.fetch(request('/v1/inventory/set-quantity', {
    method: 'POST', body: { ingredientId: 'eggs', quantity: 8, unit: 'pcs', expectedRevision: 3 }
  }), failedEnv);
  assert.equal(response.status, 503);
  assert.equal(attempts, 1);
  assert.ok(!(await response.text()).includes('private detail'));
  assert.equal(h.calls.length, 0);
  assert.equal(h.fake.store.fields.version, 3);
});

test('a committed write followed by a lost response is never automatically applied twice', async () => {
  const h = harness();
  const originalGet = h.frontEnv.BRIDGE_COMPUTE.get;
  let attempts = 0;
  h.frontEnv.BRIDGE_COMPUTE.get = (id, options) => {
    const stub = originalGet(id, options);
    return { async fetch(req) {
      attempts += 1;
      const response = await stub.fetch(req);
      assert.equal(response.status, 200);
      throw Object.assign(new Error('connection lost after commit'), { retryable: true });
    } };
  };
  const write = () => request('/v1/inventory/set-quantity', {
    method: 'POST', body: { ingredientId: 'eggs', quantity: 8, unit: 'pcs', expectedRevision: 3 }
  });
  assert.equal((await h.fetch(write())).status, 503);
  assert.equal(attempts, 1);
  assert.equal(h.fake.store.fields.version, 4);
  assert.equal(h.fake.store.fields.pantry[0].quantity, 8);
  h.frontEnv.BRIDGE_COMPUTE.get = originalGet;
  h.restart();
  assert.equal((await h.fetch(write())).status, 409);
  assert.equal(h.fake.store.fields.version, 4);
});
