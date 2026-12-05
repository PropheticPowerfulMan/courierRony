/* Courier Rony only: no other app's caches or requests are touched. */
const CACHE_PREFIX = 'courier-rony-';
const CACHE_NAME = CACHE_PREFIX + 'shell-2026-12-05-siga-training-1';
const BASE_URL = new URL('./', self.location.href);
const INDEX_URL = new URL('index.html', BASE_URL).href;
const OFFLINE_URL = new URL('offline.html', BASE_URL).href;
const VERIFY_URL = new URL('verify.html', BASE_URL).href;
const SHELL_FILES = [
  "index.html",
  "offline.html",
  "verify.html",
  "manifest.webmanifest",
  "assets/siga-base.css",
  "assets/siga-design.css",
  "assets/siga-print.css",
  "assets/typography.css",
  "assets/finance.css",
  "assets/currency.css",
  "assets/office.css",
  "assets/theme-init.js",
  "assets/siga-core.js",
  "assets/siga-shell.js",
  "assets/siga-tables.js",
  "assets/siga-bootstrap.js",
  "assets/currency.js",
  "assets/finance.js",
  "assets/office.js",
  "assets/correspondence.js",
  "assets/experience.js",
  "assets/recovery.js",
  "assets/siga-recovery.js",
  "assets/pwa.js",
  "assets/emblem-rdc.jpg",
  "assets/icons/siga-rdc.svg",
  "assets/icons/siga-rdc-192.png",
  "assets/icons/siga-rdc-512.png",
  "assets/icons/siga-rdc-maskable.png",
  "assets/icons/siga-rdc-apple.png",
  "assets/siga-fonts.css",
  "assets/siga-watermark.css",
  "assets/siga-motion.css",
  "assets/siga-scrollbars.css",
  "assets/siga-focus.css",
  "assets/siga-focus.js",
  "assets/feedback.css",
  "assets/feedback.js",
  "assets/branches.css",
  "assets/branches.js",
  "assets/decisions.css",
  "assets/decisions.js",
  "assets/resources.css",
  "assets/resources.js",
  "assets/navigation.css",
  "assets/navigation.js",
  "assets/personnel.css",
  "assets/personnel.js",
  "assets/attendance.css",
  "assets/attendance-roster.js",
  "assets/attendance-model.js",
  "assets/attendance.js",
  "assets/account-auth.js",
  "assets/account-seeds.js",
  "assets/account-bridge.js",
  "assets/account.js",
  "assets/account.css",
  "assets/keyboard.js",
  "assets/keyboard.css",
  "assets/workspace-hub.js",
  "assets/workspace-hub.css",
  "assets/training.js",
  "assets/training.css",
  "assets/docs/training/catalog.json",
  "assets/docs/training/covers/manuel-complet.webp",
  "assets/docs/training/covers/volume-1.webp",
  "assets/docs/training/covers/volume-2.webp",
  "assets/docs/training/covers/volume-3.webp",
  "assets/docs/training/covers/volume-4.webp",
  "assets/docs/training/covers/volume-5.webp",
  "assets/vendor/pdfjs-6.5.438/pdf.mjs",
  "assets/vendor/pdfjs-6.5.438/pdf.worker.mjs",
  "assets/print-kit.js",
  "assets/vendor/pdfmake-0.3.15.min.js",
  "assets/print-content.js",
  "assets/print-pdf.js",
  "assets/print-pdf-worker.js",
  "assets/print-documents.css",
  "assets/print-emblem.svg",
  "assets/document-seal.js",
  "assets/vendor/qrcodegen-v1.8.0.js",
  "assets/verify.css",
  "assets/verify.js",
  "assets/fonts/v9-source-sans-3-latin.woff2",
  "assets/fonts/v9-source-sans-3-latin-ext.woff2",
  "assets/fonts/v9-plus-jakarta-sans-latin.woff2",
  "assets/fonts/v9-plus-jakarta-sans-latin-ext.woff2",
  "assets/fonts/v9-source-sans-3-400.ttf",
  "assets/fonts/v9-source-sans-3-700.ttf"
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
    (key === 'source' && ['courier-rony-pwa', 'courier-rony-shortcut'].includes(value)) || (key === 'section' && ['finance', 'office', 'attendance', 'training'].includes(value)));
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
  } else if (request.mode === 'navigate' && url.pathname === new URL(VERIFY_URL).pathname && !url.search) {
    // QR data stays in the fragment; the public reader also works with the cached shell.
    event.respondWith(networkWithShellFallback(request, VERIFY_URL, true));
  } else if (!url.search && ALLOWED_ASSETS.has(url.href)) {
    event.respondWith(networkWithShellFallback(request, url.href, false));
  }
});
