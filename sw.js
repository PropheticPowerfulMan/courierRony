/* Courier Rony only: no other app's caches or requests are touched. */
const CACHE_PREFIX = 'courier-rony-';
const CACHE_NAME = CACHE_PREFIX + 'shell-2026-11-30-v8';
const BASE_URL = new URL('./', self.location.href);
const INDEX_URL = new URL('index.html', BASE_URL).href;
const OFFLINE_URL = new URL('offline.html', BASE_URL).href;
const SHELL_FILES = [
  'index.html', 'offline.html', 'manifest.webmanifest',
  'assets/legacy.css', 'assets/styles.css', 'assets/experience.css', 'assets/brand.css', 'assets/refinements.css', 'assets/glass.css', 'assets/typography.css', 'assets/currency.css', 'assets/finance.css', 'assets/office.css', 'assets/forms.css', 'assets/school-fonts.css',
  'assets/fonts/school-inter-latin.woff2', 'assets/fonts/school-inter-latin-ext.woff2',
  'assets/fonts/school-inter-400.ttf', 'assets/fonts/school-inter-700.ttf',
  ...[300, 400, 500, 600, 700, 800, 900].flatMap(weight => ['latin', 'latin-ext'].map(subset => `assets/fonts/school-poppins-${weight}-${subset}.woff2`)),
  'assets/theme-init.js', 'assets/data.js', 'assets/documents.js',
  'assets/workflow.js', 'assets/currency.js', 'assets/finance.js', 'assets/office.js', 'assets/views.js', 'assets/correspondence.js', 'assets/actions.js',
  'assets/ui.js', 'assets/experience.js', 'assets/recovery.js', 'assets/pwa.js',
  'assets/emblem-rdc.jpg', 'assets/icons/palatin-rdc.svg',
  'assets/icons/palatin-rdc-192.png', 'assets/icons/palatin-rdc-512.png',
  'assets/icons/palatin-rdc-maskable.png', 'assets/icons/palatin-rdc-apple.png'
];
const SHELL_URLS = SHELL_FILES.map(path => new URL(path, BASE_URL).href);
const ALLOWED_ASSETS = new Set(SHELL_URLS);

self.addEventListener('install', event => {
  // A failed download keeps the existing version installed. Activation follows the dedicated update window.
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(
    SHELL_URLS.map(url => new Request(url, { cache: 'reload' }))
  )));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'COURIER_RONY_ACTIVATE_UPDATE' || !event.source?.url) return;
  const source = new URL(event.source.url);
  if (source.origin === BASE_URL.origin && source.pathname.startsWith(BASE_URL.pathname)) {
    self.skipWaiting();
  }
});

function isAppNavigation(request, url) {
  const pathMatches = url.pathname === BASE_URL.pathname || url.href.split('?')[0] === INDEX_URL;
  const allowedQuery = [...url.searchParams.entries()].every(([key, value]) =>
    (key === 'source' && ['courier-rony-pwa', 'courier-rony-shortcut'].includes(value)) || (key === 'section' && ['finance', 'office'].includes(value)));
  return request.mode === 'navigate' && pathMatches && allowedQuery;
}

async function networkWithShellFallback(request, cacheKey, navigation) {
  // Network-first avoids mixing a new online document with old cached scripts.
  // The precached snapshot stays intact for a coherent offline version.
  try {
    const response = await fetch(request);
    if (response.ok) return response;
    const stored = await caches.match(cacheKey, { cacheName: CACHE_NAME });
    return stored || response;
  } catch {
    const stored = await caches.match(cacheKey, { cacheName: CACHE_NAME });
    if (stored) return stored;
    if (navigation) {
      const offline = await caches.match(OFFLINE_URL, { cacheName: CACHE_NAME });
      if (offline) return offline;
    }
    return Response.error();
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== BASE_URL.origin || !url.pathname.startsWith(BASE_URL.pathname)) return;
  if (isAppNavigation(request, url)) {
    event.respondWith(networkWithShellFallback(request, INDEX_URL, true));
  } else if (!url.search && ALLOWED_ASSETS.has(url.href)) {
    event.respondWith(networkWithShellFallback(request, url.href, false));
  }
});
