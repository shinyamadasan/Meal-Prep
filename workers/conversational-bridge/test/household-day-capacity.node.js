import test from 'node:test';
import assert from 'node:assert/strict';
import { InfrastructureError } from '../src/firestore.js';

let moduleId = 0;
async function freshClock() {
  return import('../src/householdDay.js?capacity=' + (++moduleId));
}

test('a validated zone constructs one formatter while every supplied instant is formatted anew', async () => {
  const Original = Intl.DateTimeFormat;
  let constructions = 0;
  Intl.DateTimeFormat = class extends Original { constructor(...args) { constructions++; super(...args); } };
  try {
    const { householdDay, householdDayFromEnv } = await freshClock();
    for (let i = 0; i < 100; i++) {
      assert.equal(householdDay('Asia/Manila', Date.parse('2026-11-27T15:59:59.999Z')), '2026-11-27');
      assert.equal(householdDay('Asia/Manila', Date.parse('2026-11-27T16:00:00.000Z')), '2026-11-28');
    }
    assert.equal(constructions, 1, 'repeated operations must not rebuild the same timezone formatter');
    assert.equal(householdDayFromEnv({ HOUSEHOLD_TIME_ZONE: 'Asia/Manila' }, () => new Date('2028-02-29T16:00:00Z')), '2028-03-01');
    assert.equal(constructions, 1);
    assert.equal(householdDay('UTC', Date.parse('2026-11-27T16:00:00Z')), '2026-11-27');
    assert.equal(constructions, 2, 'a changed zone must use its own formatter');
    assert.equal(householdDay('Asia/Manila', Date.parse('2026-12-31T16:00:00Z')), '2027-01-01');
    assert.equal(constructions, 2, 'a cached formatter must not retain the previous date');
  } finally { Intl.DateTimeFormat = Original; }
});

test('cached formatters preserve DST transitions, date rollover and explicit-zone independence', async () => {
  const { householdDay } = await freshClock();
  for (const [zone, instant, expected] of [
    ['America/New_York', '2026-03-08T04:59:59Z', '2026-03-07'],
    ['America/New_York', '2026-03-08T05:00:00Z', '2026-03-08'],
    ['America/New_York', '2026-03-08T06:59:59Z', '2026-03-08'],
    ['America/New_York', '2026-03-08T07:00:00Z', '2026-03-08'],
    ['America/New_York', '2026-11-01T05:59:59Z', '2026-11-01'],
    ['America/New_York', '2026-11-01T06:00:00Z', '2026-11-01'],
    ['America/New_York', '2026-11-02T04:59:59Z', '2026-11-01'],
    ['America/New_York', '2026-11-02T05:00:00Z', '2026-11-02'],
    ['Pacific/Auckland', '2026-12-31T11:00:00Z', '2027-01-01'],
    ['Asia/Manila', '2028-02-28T16:00:00Z', '2028-02-29'],
    ['UTC', '2028-02-28T16:00:00Z', '2028-02-28']
  ]) assert.equal(householdDay(zone, Date.parse(instant)), expected, zone + ' ' + instant);
});

test('invalid clock and missing or invalid exact zone still fail closed after warming valid zones', async () => {
  const { householdDay, householdDayFromEnv } = await freshClock();
  householdDay('Asia/Manila', 0);
  for (const zone of [undefined, null, '', ' ', {}, 8, 'Not/AZone', ' Asia/Manila', 'Asia/Manila ']) {
    assert.throws(() => householdDay(zone, 0), InfrastructureError, String(zone));
  }
  for (const instant of [undefined, null, NaN, Infinity, -Infinity, '2026-11-27', {}, new Date(NaN)]) {
    if (instant === undefined) continue; // Existing default argument intentionally reads the real clock.
    assert.throws(() => householdDay('Asia/Manila', instant), InfrastructureError, String(instant));
  }
  assert.throws(() => householdDayFromEnv({}, () => 0), InfrastructureError);
  assert.equal(householdDay('Asia/Manila', 0), '1970-01-01');
});

test('formatter storage is bounded without rejecting valid zones or caching invalid ones', async () => {
  const Original = Intl.DateTimeFormat;
  let constructions = 0;
  Intl.DateTimeFormat = class extends Original { constructor(...args) { constructions++; super(...args); } };
  try {
    const { householdDay } = await freshClock();
    const zones = ['UTC', 'Asia/Manila', 'Asia/Tokyo', 'Europe/London', 'America/New_York',
      'America/Los_Angeles', 'Australia/Sydney', 'Pacific/Auckland', 'Europe/Paris'];
    const instant = Date.parse('2026-11-27T12:00:00Z');
    for (const zone of zones) assert.match(householdDay(zone, instant), /^2026-11-\d{2}$/);
    assert.equal(constructions, zones.length);
    assert.equal(householdDay(zones[0], instant), '2026-11-27');
    assert.equal(constructions, zones.length + 1, 'the oldest instance is evicted when the bounded cache fills');
    assert.throws(() => householdDay('Not/AZone', instant), InfrastructureError);
    assert.throws(() => householdDay('Not/AZone', instant), InfrastructureError);
    assert.equal(constructions, zones.length + 3, 'each invalid zone still reaches validation; failed instances are not cached');
  } finally { Intl.DateTimeFormat = Original; }
});
