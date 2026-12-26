const path = require('path');
const { test } = require('@playwright/test');

// Screenshots go to the ignored test output directory. UPDATE_EVIDENCE=1 rewrites the
// committed copies under feature-evidence/ instead (see TESTING.md).
const UPDATE_EVIDENCE = process.env.UPDATE_EVIDENCE === '1';

function evidencePath(task, file) {
  return UPDATE_EVIDENCE
    ? path.join(__dirname, '..', '..', 'feature-evidence', task, file)
    : test.info().outputPath(task, file);
}

module.exports = { UPDATE_EVIDENCE, evidencePath };
