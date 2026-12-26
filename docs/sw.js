const CACHE_PREFIX = 'kokan-shell-';
const CACHE_NAME = CACHE_PREFIX + '1.0.0';
const ROOT = new URL('./', self.location);
const FILES = [
  './', './index.html', './style.css', './app.mjs', './rules.mjs', './storage.mjs',
  './manifest.webmanifest', './icons/kokan-32.png', './icons/kokan-180.png',
  './icons/kokan-192.png', './icons/kokan-512.png',
].map(path => new URL(path, ROOT).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(FILES.map(url => new Request(url, { cache: 'reload' })))
  ));
});

self.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
    .map(key => caches.delete(key)))));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(ROOT.href)) return;
  const url = request.mode === 'navigate' ? ROOT.href : request.url;
  if (!FILES.includes(url)) return;
  event.respondWith(caches.open(CACHE_NAME).then(async cache =>
    (await cache.match(url)) ?? fetch(request)
  ));
});
