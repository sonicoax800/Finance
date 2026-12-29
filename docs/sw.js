// Keeps the app's own files available offline. Your financial data is never stored here.
const CACHE = 'mfs-shell-1.70';
const SHELL = ['./', 'version.json', 'index.html', 'app.js', 'style.css', 'config.js', 'manifest.webmanifest', 'fonts/source-serif-4.woff2',
  'guilloche.svg', 'welcome.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'vendor/exceljs.min.js', 'odds-worker.js', 'vendor/pdf-lib/pdf-lib.esm.min.js'];
const CHUNKS = ["chunks/BrowserPerformanceMeasurement-2ZIMID2G.js","chunks/chunk-5JIZCRMY.js","chunks/chunk-PV632J6I.js","chunks/chunk-VC46IEJQ.js","chunks/chunk-WEU6SNGS.js","chunks/demo-5QNRWUNP.js","chunks/demo-big-VGC2RDG6.js","chunks/help-NZ2KDIAH.js","chunks/localcache-BKQFEBZK.js"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll([...SHELL, ...CHUNKS])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/vendor/tesseract/')) return;
  // Network first so updates arrive straight away; the cached copy is the fallback offline.
  // A page navigation can't be re-fetched with options, so fetch its address instead
  e.respondWith(fetch(e.request.mode === 'navigate' ? e.request.url : e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((m) => m || caches.match('index.html'))));
});
