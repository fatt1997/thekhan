const C = 'qada-v6';
const FILES = ['./', 'index.html', 'style.css?v=2026121701', 'app.js?v=2026121701', 'manifest.json', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))));
  self.clients.claim();
});
// ใช้ของใหม่จากเน็ตก่อน ถ้าออฟไลน์ใช้ของในเครื่อง
// ไฟล์ของแอปเองขอแบบ no-cache: ให้เบราว์เซอร์ถามเซิร์ฟเวอร์ทุกครั้ง ไม่ใช้ของเก่าที่จำไว้ (GitHub Pages ให้จำได้ 10 นาที)
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const own = new URL(e.request.url).origin === location.origin;
  e.respondWith(fetch(e.request, own ? { cache: 'no-cache' } : undefined).then(r => {
    const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request)));
});
