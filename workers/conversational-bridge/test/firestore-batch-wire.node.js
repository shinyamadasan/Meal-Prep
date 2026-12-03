import test from 'node:test';
import assert from 'node:assert/strict';
import { batchGetRequestDocuments, batchCreateRequestRecords, encodeFields, InfrastructureError } from '../src/firestore.js';

const env = { FIRESTORE_PROJECT_ID: 'meal-prep-test', TARGET_UID: 'test-uid-1' };
const path = id => 'projects/meal-prep-test/databases/(default)/documents/users/test-uid-1/mcpRequests/' + id;
const response = body => async () => Response.json(body);
const found = id => ({ found: { name: path(id), fields: encodeFields({ tool: 'mark_in_stock' }), updateTime: '2026-12-03T00:00:00Z' } });

test('batch reads accept unordered complete results and preserve ledger presence', async () => {
  const rows = await batchGetRequestDocuments(env, 'synthetic', ['request-a', 'request-b'],
    response([{ missing: path('request-b') }, found('request-a')]));
  assert.equal(rows[0].record.tool, 'mark_in_stock');
  assert.equal(rows[1], null);
});

for (const [label, rows] of [
  ['duplicate found/missing', [found('request-a'), { missing: path('request-a') }]],
  ['unexpected name', [found('request-a'), found('request-b')]],
  ['ambiguous union', [{ ...found('request-a'), missing: path('request-a') }]],
  ['omitted document', []],
  ['malformed fields', [{ found: { name: path('request-a'), fields: [] } }]],
  ['null row', [null]],
  ['empty row', [{}]]
]) test('batch read rejects ' + label, async () => {
  await assert.rejects(batchGetRequestDocuments(env, 'synthetic', ['request-a'], response(rows)), InfrastructureError);
});

for (const status of [[], null, '', { code: '0' }, { code: -1 }, { code: 99 }, { message: 'success?' }]) {
  test('batch write rejects malformed status ' + JSON.stringify(status), async () => {
    await assert.rejects(batchCreateRequestRecords(env, 'synthetic', [{ requestId: 'request-a', record: {} }],
      response({ status: [status], writeResults: [{}] })), InfrastructureError);
  });
}

test('batch write retains valid independent success and failure status codes', async () => {
  const statuses = await batchCreateRequestRecords(env, 'synthetic',
    ['a', 'b', 'c'].map(id => ({ requestId: 'request-' + id, record: {} })),
    response({ status: [{}, { code: 0 }, { code: 6, message: 'already exists' }], writeResults: [{}, {}, {}] }));
  assert.deepEqual(statuses, [{}, { code: 0 }, { code: 6, message: 'already exists' }]);
});
