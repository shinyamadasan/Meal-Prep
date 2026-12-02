// Keep the immutable pre-move fixture intact. TASK-114 deliberately corrects its
// single unsafe staple verdict; no other field or historical case may drift.
function expectedAfterHardExpiryCorrection(testCase, today, defaultStorage = false) {
  const expected = (defaultStorage ? (testCase.expectedDefault || testCase.expected) : testCase.expected)[today];
  if (testCase.id !== 'staple-printed-past') return expected;
  if (expected.available !== true || expected.staple !== true ||
      expected.signal.kind !== 'expired' || expected.signal.printed !== true || expected.signal.bestBefore !== false) {
    throw new Error('The frozen expired-staple fixture contract changed');
  }
  return { ...expected, available: false };
}

module.exports = { expectedAfterHardExpiryCorrection };
