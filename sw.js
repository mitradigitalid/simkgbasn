/* ============================================================
   SIM KGB — Service Worker (PWA)
   • Cangkang aplikasi (HTML/CSS/JS/ikon) di-cache → terbuka instan, bahkan offline.
   • Strategi: stale-while-revalidate (tampil dari cache, diperbarui di latar belakang).
     Bila berkas berubah di server, halaman diberi tahu ("Versi baru tersedia").
   • TIDAK PERNAH mencegat permintaan ke Google Apps Script / Drive: data selalu segar & aman.
   Naikkan VERSI saat merilis perubahan besar agar cache lama dibersihkan.
   ============================================================ */
const VERSI = 'simkgb-v3.1.0';
const INTI = ['./', './index.html', './css/style.css', './js/config.js', './js/app.js', './js/crm.js', './js/gaji.js', './js/usulan-admin.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];
const LEWATI = /(^|\.)(script\.google\.com|googleusercontent\.com|drive\.google\.com|docs\.google\.com|accounts\.google\.com)$/;
const CDN = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSI).then(c => Promise.all(INTI.map(u => c.add(u).catch(() => { /* satu berkas gagal tidak membatalkan pemasangan */ })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSI).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

async function kabari() { (await self.clients.matchAll()).forEach(c => c.postMessage({ type: 'UPDATE_READY' })); }
function berubah(a, b) {
  if (!a) return false;
  const k = h => (h.get('etag') || '') + '|' + (h.get('last-modified') || '') + '|' + (h.get('content-length') || '');
  return k(a.headers) !== k(b.headers) && k(b.headers) !== '||';
}
/** Tampilkan dari cache bila ada; selalu segarkan di latar belakang */
async function swr(req, beritahu) {
  const cache = await caches.open(VERSI), cached = await cache.match(req);
  const jaringan = fetch(req).then(async res => {
    if (res && (res.ok || res.type === 'opaque')) { if (beritahu && berubah(cached, res)) kabari(); await cache.put(req, res.clone()); }
    return res;
  }).catch(() => null);
  return cached || (await jaringan) || Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                                    // POST ke Apps Script tidak disentuh
  const url = new URL(req.url);
  if (LEWATI.test(url.hostname)) return;                               // data & berkas: selalu langsung ke jaringan
  if (req.mode === 'navigate') {                                       // halaman: jaringan dulu, cangkang cache bila offline
    e.respondWith(fetch(req).catch(() => caches.match('./index.html').then(r => r || caches.match('./'))));
    return;
  }
  if (url.origin === self.location.origin) { e.respondWith(swr(req, true)); return; }
  if (CDN.test(url.hostname)) e.respondWith(swr(req, false));
});
