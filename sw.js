/* Offline support: after the first visit over https the whole app,
   including the logos and background video, is served from the
   device's cache, so it keeps working with no internet.
   Bump VERSION whenever you upload changed files. */
const VERSION = 'puzzle-challenge-v6';

const CORE = [
  './', './index.html', './css/style.css', './js/app.js', './manifest.webmanifest',
  './assets/icons/icon-192.png', './assets/icons/icon-512.png',
];
// Your own files: cached if present, skipped if not yet uploaded.
const OPTIONAL = ['./assets/brand-logo.png', './assets/bg.mp4'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(CORE);
    await Promise.all(OPTIONAL.map(async (url) => {
      try { const res = await fetch(url, { cache: 'reload' }); if (res.ok && res.status === 200) await cache.put(url, res); } catch { /* missing */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.headers.has('range')) { event.respondWith(rangeResponse(req)); return; }
  event.respondWith(staleWhileRevalidate(req, event));
});

// Serve from cache straight away, refresh the cache in the background when online.
async function staleWhileRevalidate(req, event) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(req, { ignoreSearch: true })
    || (req.mode === 'navigate' ? await cache.match('./index.html') : undefined);
  const network = fetch(req).then((res) => {
    if (res.ok && res.status === 200) cache.put(req, res.clone());
    return res;
  }).catch(() => cached || Response.error());
  if (cached) { event.waitUntil(network.catch(() => {})); return cached; }
  return network;
}

// Videos are requested in byte ranges; answer them from the cached full file.
async function rangeResponse(req) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(req.url, { ignoreSearch: true });
  if (!cached) {
    fetch(req.url).then((res) => { if (res.ok && res.status === 200) cache.put(req.url, res); }).catch(() => {});
    return fetch(req);
  }
  const buf = await cached.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  let start = m && m[1] ? +m[1] : 0;
  let end = m && m[2] ? +m[2] : buf.byteLength - 1;
  if (m && !m[1] && m[2]) { start = buf.byteLength - +m[2]; end = buf.byteLength - 1; }
  end = Math.min(end, buf.byteLength - 1);
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'video/mp4',
      'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}
