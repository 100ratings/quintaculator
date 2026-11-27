// Install a complete versioned shell, then keep it intact for offline use.
// Online navigations always request fresh HTML. version.json never enters the SW cache.
const VERSION = "1.0.0";
const CACHE_NAME = 'quintaculator-shell-' + VERSION;
const SCOPE = new URL(self.registration.scope);
const versioned = file => new URL(file + '?v=' + VERSION, SCOPE).href;
const INDEX_URL = versioned('index.html');
const ASSET_FILES = ['style.css', 'quinta.css', 'quinta.js', 'app.js', 'updates.js', 'manifest.webmanifest', 'calc-icon.png'];
const ASSET_PATHS = new Set(ASSET_FILES.map(file => new URL(file, SCOPE).pathname));
const APP_SHELL = [INDEX_URL, ...ASSET_FILES.map(versioned)];
const ENTRY_PATHS = new Set([SCOPE.pathname, new URL('index.html', SCOPE).pathname]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Fetch everything successfully before activation. Reject deployment propagation mismatches.
    const requests = APP_SHELL.map(url => new Request(url, { cache: 'no-store' }));
    const responses = await Promise.all(requests.map(request => fetch(request)));
    if (responses.some(response => !response.ok)) throw Error('Incomplete release');
    const html = await responses[0].clone().text();
    if (!html.includes('<meta name="quintaculator-version" content="' + VERSION + '">')) throw Error('Release HTML mismatch');
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(requests.map((request, index) => cache.put(request, responses[index])));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith('quintaculator-') && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE.origin) return;

  if (request.mode === 'navigate' && ENTRY_PATHS.has(url.pathname)) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request, { cache: 'no-store' });
        if (fresh.ok) return fresh;
      } catch {}
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(INDEX_URL)) || Response.error();
    })());
    return;
  }

  // Never serve a cached asset with a different version than the page requests.
  // New-version requests bypass the old worker's immutable release cache.
  if (!ASSET_PATHS.has(url.pathname)) return;
  if (url.searchParams.get('v') !== VERSION) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }
  const assetURL = new URL(url.origin + url.pathname);
  assetURL.searchParams.set('v', VERSION);
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(assetURL.href)) || fetch(request, { cache: 'no-store' });
  })());
});
