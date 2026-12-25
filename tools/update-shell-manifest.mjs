import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
export const SHELL_ASSETS = ['index.html', 'shared/readyFoodContract.js', 'shared/foodSafety.js',
  'shared/shoppingRead.js', 'app.js', 'style.css', 'chart.min.js', 'icon.svg', 'manifest.json'];
const block = /\/\/ BEGIN SHELL MANIFEST[\s\S]*?\/\/ END SHELL MANIFEST/;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

// The runtime assets are text, and GitHub Pages serves the LF Git blobs.
export function shellAssetBytes(bytes) {
  return Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'));
}

export function updateShellManifest(source, readAsset) {
  if (!block.test(source)) throw new Error('Missing shell manifest block in sw.js');
  const manifest = Object.fromEntries(SHELL_ASSETS.map(path => ['./' + path, sha(shellAssetBytes(readAsset(path)))]));
  return source.replace(block, [
    '// BEGIN SHELL MANIFEST',
    'const SHELL_MANIFEST = ' + JSON.stringify(manifest, null, 2) + ';',
    'const CACHE = CACHE_PREFIX + "' + sha(JSON.stringify(manifest)) + '";',
    '// END SHELL MANIFEST'
  ].join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const worker = fileURLToPath(new URL('sw.js', root));
  const source = readFileSync(worker, 'utf8');
  const updated = updateShellManifest(source.replaceAll('\r\n', '\n'), path => readFileSync(new URL(path, root)));
  writeFileSync(worker, source.includes('\r\n') ? updated.replaceAll('\n', '\r\n') : updated);
}
