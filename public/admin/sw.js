// Admin service worker. Scope: /admin/. App shell = cache-first (versioned); navigation = network-first with offline fallback.
// Supabase (cross-origin) requests are never intercepted, so data is always fetched live.
const VERSION = 'admin-v12';
const BASE = new URL('..', self.registration.scope).pathname.replace(/\/$/, '');
const p = (x) => BASE + x;
const SHELL = [
  '/admin/', '/admin/offline.html', '/admin/manifest.webmanifest', '/admin/css/admin.css', '/css/site.css', '/js/theme-init.js', '/js/config.js',
  '/js/lib/ui.js', '/js/lib/icons.js', '/admin/vendor/supabase.js', '/admin/vendor/chart.umd.js',
  '/admin/icons/icon-192.png', '/admin/icons/admin-logo.svg', '/assets/brand/logo.svg',
  '/fonts/inter-400.woff2', '/fonts/inter-600.woff2', '/fonts/inter-700.woff2',
  '/admin/js/main.js', '/admin/js/drafts.js', '/admin/js/forms.js', '/admin/js/supa.js', '/admin/js/auth.js', '/admin/js/ui.js', '/admin/js/upload.js', '/admin/js/crud.js', '/admin/js/pwa.js',
  '/admin/js/views/dashboard.js', '/admin/js/views/content.js', '/admin/js/views/profile.js', '/admin/js/views/messages.js',
  '/admin/js/views/settings.js', '/admin/js/views/seo.js', '/admin/js/views/vault.js', '/admin/js/views/collections.js',
  '/admin/js/views/clients.js', '/admin/js/views/client-overview.js', '/css/report.css', '/js/lib/seo-score.js', '/js/lib/report-view.js', '/js/lib/report-pdf.js', '/js/vendor/jspdf.umd.min.js',
].map(p);

self.addEventListener('install', (e) => {
  // 'reload' skips the browser's HTTP cache so every file of the new version is fresh (no old/new mix). One missing file must not
  // block the whole update, so failures are tolerated here and such a file is simply fetched on demand later.
  e.waitUntil(caches.open(VERSION).then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(p('/admin/'), copy)); return res; })
      .catch(async () => (await caches.match(p('/admin/'))) || caches.match(p('/admin/offline.html'))));
    return;
  }
  const isShell = SHELL.includes(url.pathname) || [p('/admin/'), p('/js/'), p('/css/'), p('/fonts/')].some((pre) => url.pathname.startsWith(pre));
  if (!isShell) return;
  // stale-while-revalidate for shell files so updates arrive on the next open
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(req);
    const net = fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
