// Mi Rutina - service worker
// Abre rapido aunque la senal sea mala: si la red tarda mas de 3 s, usa la copia guardada
// y sigue descargando la version nueva en segundo plano para la proxima vez.
const CACHE = 'mi-rutina-202701020327';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
const TIMEOUT = 3000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(FILES.map(f => c.add(new Request(f, {cache: 'reload'})).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('mi-rutina-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function cachedPage() {
  return caches.match('./index.html').then(r => r || caches.match('./'));
}

function freshPage(req) {
  // cache: 'no-store' evita que el navegador sirva una copia vieja de su propio cache
  return fetch(req.url, {cache: 'no-store', credentials: 'same-origin'})
    .then(res => {
      if (res && res.ok && res.status === 200) {
        const cp = res.clone();
        caches.open(CACHE).then(c => c.put('./index.html', cp));
      }
      return res;
    });
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;

  if (r.mode === 'navigate') {
    const net = freshPage(r);
    e.waitUntil(net.catch(() => null));            // termina de actualizar aunque ya se haya mostrado la copia
    e.respondWith(new Promise(resolve => {
      let done = false;
      const useCache = () => cachedPage().then(c => { if (c && !done) { done = true; resolve(c); } return c; });
      const timer = setTimeout(useCache, TIMEOUT);  // red lenta: abre con la copia guardada
      net.then(res => {
        if (done) return;
        if (res && res.ok) { done = true; clearTimeout(timer); resolve(res); }
        else useCache().then(c => { if (!c && !done) { done = true; resolve(res); } });
      }).catch(() => {                              // sin red: copia guardada de inmediato
        clearTimeout(timer);
        useCache().then(c => { if (!c && !done) { done = true; resolve(new Response('<h1>Sin conexi&oacute;n</h1><p>Abre la app una vez con internet para guardarla.</p>', {headers: {'Content-Type': 'text/html; charset=utf-8'}})); } });
      });
    }));
    return;
  }

  // Manifest: siempre primero la red, para que Chrome vea la version nueva
  if (/manifest\.(webmanifest|json)$/.test(new URL(r.url).pathname)) {
    e.respondWith(fetch(r, {cache: 'no-store'}).then(res => {
      if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); }
      return res;
    }).catch(() => caches.match(r)));
    return;
  }

  // Iconos: primero la copia guardada
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => {
    if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); }
    return res;
  })));
});
