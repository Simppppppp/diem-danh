/* Service worker: lưu sẵn khung app để mở được khi mất mạng. Dữ liệu đi thẳng tới Google, không qua đây. */
var BAN = 'diem-danh-v1';
var TEP = ['./', './index.html', './app.js', './logic.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(BAN).then(function (c) { return c.addAll(TEP); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('diem-danh-') === 0 && k !== BAN; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Mạng trước (để luôn có bản mới), quá 4 giây hoặc mất mạng thì dùng bản đã lưu
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(new Promise(function (traLoi) {
    var xong = false;
    function tuCache() {
      return caches.match(req, { ignoreSearch: true }).then(function (r) {
        return r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined);
      });
    }
    var hen = setTimeout(function () {
      tuCache().then(function (r) { if (r && !xong) { xong = true; traLoi(r); } });
    }, 4000);
    fetch(req, { cache: 'no-cache' }).then(function (r) {
      if (r && r.ok) {
        var ban = r.clone();
        caches.open(BAN).then(function (c) { c.put(req, ban); });
      }
      clearTimeout(hen);
      if (!xong) { xong = true; traLoi(r); }
    }, function () {
      clearTimeout(hen);
      tuCache().then(function (r) {
        if (!xong) { xong = true; traLoi(r || new Response('Mất mạng và chưa có bản lưu.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })); }
      });
    });
  }));
});
