// Explicitly gated, credential-free GET-only post-release verification. Never an inventory writer.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHELL_ASSETS } from './update-shell-manifest.mjs';

// sw.js holds the manifest, so it is not listed in it.
export const ASSETS = [...SHELL_ASSETS, 'sw.js'];
const WORKER_CHECKS = ['unauthenticated', 'oauth-metadata', 'resource-metadata'];
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
function base(value, worker) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      (worker && url.pathname !== '/') || !url.pathname.endsWith('/')) throw new Error('Use a credential-free HTTPS base URL ending in /.');
  return url;
}

export async function verifyRelease({ rootDir, runtimeRef, appBase, workerBase, appOnly = false, approveReadOnly = false, fetchImpl = fetch }) {
  if (approveReadOnly !== true) throw new Error('Explicit read-only smoke authorization is required; no request sent.');
  if (!/^[a-f0-9]{40}$/.test(runtimeRef || '')) throw new Error('A full immutable runtime commit SHA is required.');
  if (appOnly && workerBase) throw new Error('App-only smoke does not take a Worker URL.');
  const app = base(appBase, false), worker = appOnly ? null : base(workerBase, true);
  const checks = [];
  async function get(url) {
    const response = await fetchImpl(url, { method: 'GET', credentials: 'omit', redirect: 'manual',
      headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(20000) });
    return response;
  }
  const contents = {};
  for (const asset of ASSETS) {
    // Git blobs avoid OS checkout newline/filter differences and pin the approved artifact.
    const expected = execFileSync('git', ['show', runtimeRef + ':' + asset], { cwd: rootDir, maxBuffer: 8 * 1024 * 1024 });
    const response = await get(new URL(asset, app));
    if (response.status !== 200) throw new Error('Asset status mismatch: ' + asset);
    const actual = Buffer.from(await response.arrayBuffer());
    if (hash(actual) !== hash(expected)) throw new Error('Asset hash mismatch: ' + asset);
    contents[asset] = actual.toString('utf8');
    checks.push({ check: 'asset', asset, sha256: hash(actual) });
  }
  if (contents['index.html'].indexOf('shared/foodSafety.js') < 0 ||
      contents['index.html'].indexOf('shared/foodSafety.js') > contents['index.html'].indexOf('src="app.js"') ||
      !contents['sw.js'].includes('./shared/foodSafety.js')) throw new Error('Shared safety loading/cache contract missing.');
  if (appOnly) return { ok: true, scope: 'app-only', notRun: WORKER_CHECKS, runtimeRef, credentialFree: true, methods: ['GET'], checks };
  for (const path of ['/mcp', '/mcp/', '/mcp-evil', '/v1/inventory']) {
    const response = await get(new URL(path, worker));
    if (response.status !== 401) throw new Error('Unauthenticated boundary mismatch: ' + path);
    if (path === '/mcp' && !response.headers.get('www-authenticate')) throw new Error('MCP challenge missing.');
    checks.push({ check: 'unauthenticated', path, status: response.status });
  }
  const metadata = await get(new URL('/.well-known/oauth-authorization-server', worker));
  if (metadata.status !== 200) throw new Error('OAuth metadata missing.');
  const auth = await metadata.json();
  for (const scope of ['mealprep:read', 'mealprep:write']) {
    if (!auth.scopes_supported?.includes(scope)) throw new Error('OAuth scope missing: ' + scope);
  }
  if (auth.issuer !== worker.origin || !auth.code_challenge_methods_supported?.includes('S256')) throw new Error('OAuth issuer/PKCE contract mismatch.');
  for (const [key, path] of [['authorization_endpoint', '/authorize'], ['token_endpoint', '/oauth/token']]) {
    if (auth[key] !== new URL(path, worker).href) throw new Error('OAuth endpoint mismatch.');
  }
  checks.push({ check: 'oauth-metadata', status: metadata.status });
  const resource = await get(new URL('/.well-known/oauth-protected-resource/mcp', worker));
  if (resource.status !== 200) throw new Error('Protected resource metadata missing.');
  const protectedResource = await resource.json();
  if (protectedResource.resource !== new URL('/mcp', worker).href ||
      !protectedResource.authorization_servers?.includes(worker.origin) ||
      !protectedResource.scopes_supported?.includes('mealprep:read')) throw new Error('Protected resource metadata mismatch.');
  checks.push({ check: 'resource-metadata', status: resource.status });
  return { ok: true, runtimeRef, credentialFree: true, methods: ['GET'], checks };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (key) => args.includes(key) ? args[args.indexOf(key) + 1] : undefined;
  try {
    const appOnly = args.includes('--app-only');
    if (!args.includes('--app') || args.includes('--worker') === appOnly) throw new Error('Required: --app HTTPS_BASE/ (--worker HTTPS_ORIGIN/ | --app-only) --ref FULL_SHA --approve-read-only');
    const result = await verifyRelease({ rootDir: resolve(value('--root') || '.'), runtimeRef: value('--ref'), appBase: value('--app'),
      workerBase: value('--worker'), appOnly, approveReadOnly: args.includes('--approve-read-only') });
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n'); process.exitCode = 1;
  }
}
