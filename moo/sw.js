// オフラインでも開けるようにする（学習データはここではなく localStorage にある）
// 同じサイトにある別アプリのキャッシュには触れない
const CACHE = 'moo-eiken-v1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('moo-eiken-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const c = res.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(r, c))); }
    return res;
  }).catch(() => caches.open(CACHE).then(c => c.match(r, { ignoreSearch: true })).then(m => m || (r.mode === 'navigate' ? caches.open(CACHE).then(c => c.match('./index.html')) : Response.error()))));
});
