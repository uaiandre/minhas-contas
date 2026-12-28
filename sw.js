/* Guarda o app no aparelho: abre sempre da copia guardada (rapido, mesmo
   com internet fraca) e busca a versao nova por tras para a proxima vez. */
var CACHE = 'minhas-contas-v2';
var ARQ = ['./', './index.html', './app.css', './app.js', './manifest.webmanifest',
           './icone-192.png', './icone-512.png', './icone-512-mask.png'];
function nada() {}
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQ); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== self.location.origin) return;
  var cache = caches.open(CACHE);
  var rede = cache.then(function (c) {
    return fetch(e.request).then(function (r) {
      if (r && r.ok) c.put(e.request, r.clone());
      return r;
    });
  });
  e.respondWith(cache.then(function (c) {
    return c.match(e.request, { ignoreSearch: true });
  }).then(function (guardada) {
    return guardada || rede.catch(function () { return caches.match('./index.html'); });
  }));
  e.waitUntil(rede.then(nada, nada));
});
