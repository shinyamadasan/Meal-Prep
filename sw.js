// Regenerate the manifest with node tools/update-shell-manifest.mjs.
const CACHE_PREFIX = 'meal-prep-shell-';
// BEGIN SHELL MANIFEST
const SHELL_MANIFEST = {
  "./index.html": "77448e57d2dd405a0fa67093d1bfdc5ba370531496d093c0a0ab71a580fed93f",
  "./shared/readyFoodContract.js": "832706a6e70da71e43e137eb43ab0f93a307384abd5d620caed9a9c0a1461226",
  "./shared/foodSafety.js": "2b91264901262564788605fceb44d9083b936ed40dac478d21a047ebb17aa75b",
  "./shared/shoppingRead.js": "3f48f60c03d68aa1ad068a95e59dddbc838c03da890e84b657eb5cd3adb67f1f",
  "./app.js": "872adfe4a453afe6806ebac94a2b2cbc46383e07e060d475f8d110a002bc529a",
  "./style.css": "800cf058ebf0dc4f15a012920130e8b1cf186449d64d8cce5596e207f227204b",
  "./chart.min.js": "9653a0813db743bbe78332a3896e28c7bc7546e4fff51e7e979e908d1f0471d1",
  "./icon.svg": "e4f62edd71b3db60ee0d4293ecb10256533191576c83648019b11cda924f56aa",
  "./manifest.json": "d863a5c268b4f1c7fd4bce9d885167fd75a6b316aec252b9f0ccdfbc6035e904"
};
const CACHE = CACHE_PREFIX + "714a066571e458218d5d32bf3749ab37aecf8123fd65be491b4d77af54a9652c";
// END SHELL MANIFEST
const STATIC = Object.keys(SHELL_MANIFEST);
const shellURLs = new Set(STATIC.map(path => new URL(path, self.registration.scope).href));
const index = new URL('./index.html', self.registration.scope);
const shellQuery = '?shell=' + CACHE.slice(CACHE_PREFIX.length);

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const verified = await Promise.all(STATIC.map(async path => {
      const url = new URL(path, self.registration.scope);
      const response = await fetch(url, { cache: 'reload' });
      if (!response.ok) throw new Error('Could not fetch shell asset ' + path);
      const bytes = await response.clone().arrayBuffer();
      // GitHub Pages serves LF blobs. Verify the same source from a CRLF checkout.
      let normalized = bytes;
      if (new Uint8Array(bytes).includes(13)) {
        const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
        normalized = new TextEncoder().encode(text.replaceAll('\r\n', '\n'));
      }
      const digest = await crypto.subtle.digest('SHA-256', normalized);
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      if (hash !== SHELL_MANIFEST[path]) throw new Error('Shell asset does not match manifest: ' + path);
      return [url.href, response];
    }));
    const cache = await caches.open(CACHE);
    const source = verified.find(([url]) => url === index.href)[1].clone();
    const entry = STATIC.reduce((html, path) => {
      const asset = path.slice(2);
      return html.replaceAll('"' + asset + '"', '"' + asset + shellQuery + '"');
    }, await source.text());
    await Promise.all(verified.map(([url, response]) => cache.put(url, response)));
    await cache.put(index.href + shellQuery, new Response(entry, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // Keep the previous shell for old pages whose deferred chart or remaining
    // parser requests arrive after the new worker takes control.
    const previous = keys.filter(key => key !== CACHE && key.startsWith(CACHE_PREFIX)).at(-1);
    await Promise.all(keys.filter(key => key.startsWith('meal-prep-') && key !== CACHE && key !== previous)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);

  // Firebase, CDN, and cross-origin requests: let them go through normally
  if (url.origin !== location.origin) return;

  // Only the app itself is served from the shell cache. Other pages in scope (tests.html,
  // prototypes, evidence images) load from the network as they did before TASK-121.
  const appPage = url.pathname === new URL(self.registration.scope).pathname || url.pathname === index.pathname;
  if (e.request.mode === 'navigate' && appPage) {
    // Revalidate the release marker in the background. The next worker installs
    // its complete asset set before handling a navigation.
    e.waitUntil(self.registration.update().catch(() => {}));
    e.respondWith(caches.match(index.href + shellQuery, { cacheName: CACHE }).then(cached => cached || fetch(e.request)));
    return;
  }

  const version = url.searchParams.get('shell');
  url.search = '';
  if (!shellURLs.has(url.href)) return;
  const cacheName = version ? CACHE_PREFIX + version : CACHE;
  e.respondWith(caches.match(url.href, { cacheName }).then(cached => cached || fetch(e.request)));
});

// Notification click. The app raises these from the page (see maybeNotifyAttention
// in app.js) via registration.showNotification(), because Android Chrome forbids
// the page-side Notification constructor. This worker does NOT schedule or send
// anything on its own — there is no push server behind this app. It only routes
// the tap back to the Needs Attention view.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of clients) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus();
        c.postMessage({ type: 'show-attention' });
        return;
      }
    }
    await self.clients.openWindow(self.registration.scope);
  })());
});
