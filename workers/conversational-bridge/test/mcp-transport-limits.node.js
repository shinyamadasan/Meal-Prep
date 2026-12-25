// Behaviour the Worker takes from @modelcontextprotocol/server, pinned across SDK upgrades
// (AP-MP-20261224-096): tool securitySchemes, the request body cap and Host/Origin validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMcpRequest } from '../src/mcp.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { testEnv } from './support/fixtures.js';

const NOW = 1_800_000_000;
const MAX_BODY = 8 * 1024;
const PRODUCTION = 'meal-prep-conversational-bridge.shinyamadasan.workers.dev';
const LIST = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} };

function context() {
  return { auth: { token: 'synthetic', audience: MCP_RESOURCE, expiresAt: NOW + 300,
    scope: [MCP_SCOPE], userId: 'test-owner-subject', clientId: 'https://chatgpt.com/oauth/client.json' },
  props: { ownerSubject: 'test-owner-subject', issuer: MCP_ISSUER, resource: MCP_RESOURCE, notBefore: NOW - 1 } };
}
// No test here may reach data: every dependency that would is a failure.
let dataAccess = 0;
const forbidden = async () => { dataAccess++; throw new Error('must not reach data'); };
const deps = { nowSeconds: NOW, getFirestoreAccessToken: forbidden, getUserDocument: forbidden, fetchImpl: forbidden };

function send(body, { headers = {}, host = 'localhost', ...init } = {}) {
  return handleMcpRequest(new Request('https://localhost/mcp', { method: 'POST', body, ...init, headers: {
    ...(host === null ? {} : { Host: host }),
    Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', ...headers
  } }), testEnv(), deps, context());
}
async function message(response) {
  const text = await response.text();
  const data = (response.headers.get('Content-Type') || '').includes('text/event-stream')
    ? text.split(/\r?\n/).find(line => line.startsWith('data: ')).slice(6) : text;
  return JSON.parse(data);
}
// A tools/list request padded to an exact UTF-8 size.
function listOfSize(bytes) {
  const body = padding => JSON.stringify({ ...LIST, params: { _meta: { padding } } });
  return body('x'.repeat(bytes - body('').length));
}

test('every listed tool carries the top-level securitySchemes that match its read/write access', async () => {
  const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
  const modern = { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/list' };
  for (const [params, headers] of [[{}, {}], [{ _meta: meta }, modern],
    [{ _meta: meta }, { ...modern, Accept: 'application/json' }]]) {
    const response = await send(JSON.stringify({ ...LIST, params }), { headers });
    assert.equal(response.status, 200);
    const { tools } = (await message(response)).result;
    assert.equal(tools.length, 20);
    for (const tool of tools) {
      const scope = tool.annotations.readOnlyHint ? MCP_SCOPE : MCP_WRITE_SCOPE;
      assert.deepEqual(tool.securitySchemes, [{ type: 'oauth2', scopes: [scope] }], tool.name);
      assert.deepEqual(tool._meta.securitySchemes, tool.securitySchemes, tool.name);
    }
  }
});

test('a body of exactly 8 KiB is served and one byte more is rejected', async () => {
  const atLimit = listOfSize(MAX_BODY);
  assert.equal(new TextEncoder().encode(atLimit).length, MAX_BODY);
  assert.equal((await send(atLimit)).status, 200);
  assert.equal((await send(listOfSize(MAX_BODY + 1))).status, 413);
});

test('the body cap holds without a truthful Content-Length', async () => {
  const bytes = new TextEncoder().encode(listOfSize(MAX_BODY * 4));
  const stream = () => new ReadableStream({ start(controller) {
    for (let i = 0; i < bytes.length; i += 1024) controller.enqueue(bytes.slice(i, i + 1024));
    controller.close();
  } });
  for (const headers of [{}, { 'Content-Length': '10' }]) {
    assert.equal((await send(stream(), { headers, duplex: 'half' })).status, 413);
  }
  assert.equal((await send('{}', { headers: { 'Content-Length': String(MAX_BODY + 1) } })).status, 413);
});

test('only local and production Host values are accepted', async () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]', 'localhost:8787', PRODUCTION]) {
    assert.equal((await send(JSON.stringify(LIST), { host })).status, 200, host);
  }
  for (const host of [null, '', 'attacker.example', 'localhost.attacker.example', PRODUCTION + '.attacker.example',
    'other.shinyamadasan.workers.dev', 'localhost@attacker.example']) {
    assert.equal((await send(JSON.stringify(LIST), { host })).status, 403, String(host));
  }
});

test('a browser Origin must be local or production', async () => {
  for (const origin of ['http://localhost:3000', 'https://' + PRODUCTION]) {
    assert.equal((await send(JSON.stringify(LIST), { headers: { Origin: origin } })).status, 200, origin);
  }
  for (const origin of ['null', 'not a url', 'https://attacker.example', 'https://chatgpt.com',
    'https://localhost.attacker.example', 'https://' + PRODUCTION + '.attacker.example']) {
    assert.equal((await send(JSON.stringify(LIST), { headers: { Origin: origin } })).status, 403, origin);
  }
  assert.equal(dataAccess, 0);
});
