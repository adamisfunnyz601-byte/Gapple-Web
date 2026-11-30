/* Gapple static-host cache.
 * First visit downloads only what the game requests. Later visits reuse cached
 * engine, chart, image and modest audio assets; large media is not forced into cache.
 */
const CACHE_NAME = 'gapple-static-v2';
const MAX_ENTRIES = 100;
const MAX_CACHEABLE_BYTES = 8 * 1024 * 1024;
const CACHEABLE_EXT = /\.(?:html?|js|css|json|xml|txt|woff2?|ttf|otf|png|jpe?g|webp|svg|mp3|ogg|wav)$/i;

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('gapple-static-') && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function trimCache(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_ENTRIES) {
    await Promise.all(keys.slice(0, keys.length - MAX_ENTRIES).map(key => cache.delete(key)));
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !CACHEABLE_EXT.test(url.pathname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const network = fetch(request).then(async response => {
      if (response && response.ok && response.type === 'basic') {
        const length = Number(response.headers.get('content-length') || 0);
        const type = response.headers.get('content-type') || '';
        const eligible = !length || length <= MAX_CACHEABLE_BYTES;
        if (eligible && !type.includes('text/html') || (eligible && request.mode === 'navigate')) {
          await cache.put(request, response.clone());
          await trimCache(cache);
        }
      }
      return response;
    }).catch(error => {
      if (cached) return cached;
      throw error;
    });

    // Use cached assets immediately, but refresh them in the background.
    if (cached) {
      event.waitUntil(network.catch(() => {}));
      return cached;
    }
    return network;
  })());
});
