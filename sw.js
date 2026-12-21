// Rugby Gym Pro: guarda la app para que funcione sin internet
const CACHE = 'rugby-gym-pro-202612212000';
const FILES = ['./', './index.html', './servidor-config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './logo/mark-main.png', './logo/mark-accent.png', './logo/mark-silver.png', './logo/full-main.png', './logo/full-accent.png', './logo/full-silver.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
// Borra todo caché que no sea el actual (incluye el de animaciones de versiones anteriores, que ya no se usan)
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;   // noticias, servidor y fuentes externas: directo a internet
  // Primero la red, pidiendo siempre la versión más nueva. Si la señal es mala y no responde
  // en 2,5 segundos, abre al tiro con la copia guardada y la descarga sigue por detrás para la próxima vez.
  const net = fetch(req, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(new Promise(resolve => {
    let done = false;
    const fallback = () => caches.match(req).then(r => r || caches.match('./index.html'));
    const timer = setTimeout(() => fallback().then(r => { if (r && !done) { done = true; resolve(r); } }), 2500);
    net.then(res => { if (!done) { done = true; clearTimeout(timer); resolve(res); } })
      .catch(() => fallback().then(r => { if (!done) { done = true; clearTimeout(timer); resolve(r || Response.error()); } }));
  }));
});
