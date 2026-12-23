// يحفظ ملفات الواجهة لتفتح دون إنترنت. الأسعار لا تُحفظ هنا أبدًا.
const CACHE = 'shell-v2';
const SHELL = ['/', '/app.js', '/style.css', '/img/mark.webp', '/img/word.webp', '/vendor/zxing.js', '/vendor/zxing_reader.wasm', '/vendor/font-arabic.woff2', '/vendor/font-latin.woff2', '/vendor/display-arabic.woff2', '/vendor/display-latin.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { pathname, origin } = new URL(e.request.url);
  if (e.request.method !== 'GET' || origin !== location.origin || !SHELL.includes(pathname)) return;
  // الشبكة أولًا حتى تصل التحديثات، ثم النسخة المحفوظة
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(pathname, copy)));
    }
    return res;
  }).catch(() => caches.match(pathname)));
});
