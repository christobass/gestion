// Service worker : fonctionnement hors-ligne (stratégie « réseau d'abord, cache en secours »).
const CACHE = 'gc-v5';
const ASSETS = [
  './', './index.html', './css/style.css', './manifest.webmanifest', './icons/icon.svg',
  './js/app.js', './js/config.js', './js/cloud.js', './js/auth.js', './js/utils.js', './js/store.js', './js/charts.js', './js/forms.js', './js/docs.js', './js/billing.js',
  './js/views/dashboard.js', './js/views/orders.js', './js/views/clients.js', './js/views/suppliers.js',
  './js/views/shipments.js', './js/views/payments.js', './js/views/billing.js', './js/views/calculator.js', './js/views/reports.js', './js/views/settings.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Bibliothèque Supabase et polices : versions figées, servies depuis le cache (démarrage hors ligne).
  if (url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin) return; // API Supabase et autres : jamais de cache
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))),
  );
});
