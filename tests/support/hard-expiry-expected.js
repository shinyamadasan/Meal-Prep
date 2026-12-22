// Keep the immutable pre-move fixture intact. TASK-114 deliberately corrects its
// single unsafe staple verdict; no other field or historical case may drift.
// SAFETY-20261222-MEAT: on the app's storage path only, two names take the chat bridge's shorter
// limit. Each correction may only add or shorten a limit; the no-hook (Worker) path keeps the fixture.
const APP_NAME_LIMITS = {
  'default-path-beef-tapa-no-storage': { was: 3, limitDays: 2 },
  'smoked-sausage-excluded-from-raw-sausage': { was: null, limitDays: 7 }
};

function tightened(expected, { was, limitDays }) {
  if ((expected.fridge ? expected.fridge.limitDays : null) !== was || (was != null && limitDays >= was)) {
    throw new Error('The frozen name-limit fixture contract changed');
  }
  const age = { 2: 1, 7: 5 }[limitDays]; // days since the fixture's bought date
  const daysLeft = limitDays - age;
  return {
    ...expected,
    fridge: { daysLeft, limitDays, safetyClass: 'cured-processed', fromName: true },
    signal: { ...expected.signal, daysLeft: Math.min(expected.signal.daysLeft, daysLeft), limitDays, safetyClass: 'cured-processed' }
  };
}

function expectedAfterHardExpiryCorrection(testCase, today, defaultStorage = false) {
  const expected = (defaultStorage ? (testCase.expectedDefault || testCase.expected) : testCase.expected)[today];
  if (!defaultStorage && APP_NAME_LIMITS[testCase.id]) return tightened(expected, APP_NAME_LIMITS[testCase.id]);
  if (testCase.id !== 'staple-printed-past') return expected;
  if (expected.available !== true || expected.staple !== true ||
      expected.signal.kind !== 'expired' || expected.signal.printed !== true || expected.signal.bestBefore !== false) {
    throw new Error('The frozen expired-staple fixture contract changed');
  }
  return { ...expected, available: false };
}

module.exports = { expectedAfterHardExpiryCorrection };
