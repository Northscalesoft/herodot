// Herodot PWA — service worker. Uygulama kabuğu + içerik cache'lenir,
// çevrimdışı açılır. Sürüm değişince CACHE adını büyüt.
const CACHE = 'herodot-v4';
const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './data/books.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './audio/rojek-evde/tr/chapter-1.mp3',
  './audio/rojek-evde/tr/chapter-2.mp3',
  './audio/rojek-evde/tr/chapter-3.mp3',
  './audio/rojek-evde/tr/chapter-4.mp3',
  './audio/rojek-evde/tr/chapter-5.mp3',
  './covers/deniz-ve-yakamoz.jpg',
  './covers/elif-ve-gece-treni.jpg',
  './covers/keloglan-ve-dev.jpg',
  './covers/kucuk-ormanci.jpg',
  './covers/masalin-son-sayfasi.jpg',
  './covers/rojek-evde.jpg',
  './covers/son-tren-izmir.jpg',
  './covers/tarcin-ve-sihirli-tarif.jpg',
  './covers/yedi-numarali-daire.jpg',
  './covers/zumruduankanin-tuyu.jpg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // dış kaynaklara dokunma
  // Range istekleri (MP3 seek): Cache API 206 yanıtlarını saklayamaz ve
  // tam yanıt döndürmek medyanın başa dönmesine yol açar — ağa bırak.
  if (e.request.headers.has('range')) return;
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const net = fetch(e.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
