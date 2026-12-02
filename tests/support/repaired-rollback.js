const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// Keep the repaired pre-UX shell while retaining the accepted mandatory-date safety floor.
// This is source packaging only: no inventory backup is loaded or restored.
function getRepairedRollbackAssets(root, files) {
  const assets = new Map(files.map(file => [file, execFileSync('git', [
    'show', '9de34e37723fbebcfa73fe9e5c2b20a473156a60:' + file
  ], { cwd: root, maxBuffer: 8 * 1024 * 1024 })]));
  const cache = assets.get('sw.js').toString();
  if (!cache.includes("'meal-prep-v5'")) throw new Error('Unexpected repaired rollback cache source');
  assets.set('sw.js', Buffer.from(cache.replace("'meal-prep-v5'", "'meal-prep-v7-rollback'")));
  assets.set('shared/foodSafety.js', fs.readFileSync(path.join(root, 'shared/foodSafety.js')));
  let rollback = assets.get('app.js').toString();
  const current = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  for (const name of ['isKeptToday', 'collectAttentionItems', 'keepAttentionItem', 'canMergePurchase']) {
    // Global classic-script functions close at column zero; nested closures remain indented.
    const pattern = new RegExp('^function ' + name + '\\([^]*?^\\}', 'm');
    const replacement = current.match(pattern);
    if (!replacement || !pattern.test(rollback)) throw new Error('Rollback safety anchor missing: ' + name);
    rollback = rollback.replace(pattern, () => replacement[0]);
  }
  assets.set('app.js', Buffer.from(rollback));
  return assets;
}

module.exports = { getRepairedRollbackAssets };
