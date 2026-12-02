const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');

// App-only releases test compatibility with the accepted bridge without shipping its
// held routes, OAuth implementation or deployment configuration. Assertions stay unchanged.
const REF = '9de34e37723fbebcfa73fe9e5c2b20a473156a60';
const ROOT = path.resolve(__dirname, '../..');
const PREFIX = 'workers/conversational-bridge/src/';
const FILES = ['shared/foodSafety.js', PREFIX + 'errors.js',
  ...['inventory', 'quantity', 'nameSafety', 'historyStamp', 'requests'].map(name => PREFIX + 'operations/' + name + '.js')];
let fixtureDir;

function prepareFixture() {
  if (fixtureDir) return fixtureDir;
  fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealprep-accepted-bridge-'));
  process.once('exit', () => {
    // Delete only this process's freshly allocated fixture, never a caller-supplied path.
    if (path.dirname(fixtureDir) === path.resolve(os.tmpdir()) &&
        path.basename(fixtureDir).startsWith('mealprep-accepted-bridge-')) {
      fs.rmSync(fixtureDir, { recursive: true, force: true });
    }
  });
  fs.writeFileSync(path.join(fixtureDir, 'package.json'), '{"type":"module"}');
  for (const file of FILES) {
    const target = path.join(fixtureDir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, execFileSync('git', ['show', REF + ':' + file], {
      cwd: ROOT, maxBuffer: 4 * 1024 * 1024
    }));
  }
  return fixtureDir;
}

function importAcceptedBridge(operation) {
  if (!['inventory', 'requests'].includes(operation)) throw new Error('Unsupported accepted bridge fixture');
  return import(pathToFileURL(path.join(prepareFixture(), PREFIX, 'operations', operation + '.js')).href);
}

module.exports = { importAcceptedBridge };
