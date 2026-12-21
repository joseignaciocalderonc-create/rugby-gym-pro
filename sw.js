// Rugby Gym Pro: guarda la app para que funcione sin internet
const CACHE = 'rugby-gym-pro-202612211500';
const FILES = ['./', './index.html', './servidor-config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

// Las animaciones van en un caché aparte que NO se borra al actualizar la app.
// Su nombre lleva la versión de las animaciones (?v= en la dirección, ANIM_VERSION en index.html):
// al subir ese número se usa un caché nuevo y el de la versión anterior se borra.
const ANIM_PREFIX = 'rgp-animaciones-v';
const isAnim = url => new URL(url).pathname.includes('/animaciones/');
const animCacheName = url => ANIM_PREFIX + (new URL(url).searchParams.get('v') || '0');

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

// Pasa las animaciones de un caché viejo de la app al caché de animaciones (así no se descargan de nuevo)
async function rescueAnimations(oldName) {
  const old = await caches.open(oldName);
  for (const req of await old.keys()) {
    if (!isAnim(req.url)) continue;
    const res = await old.match(req);
    if (res) await (await caches.open(animCacheName(req.url))).put(req, res);
  }
}

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k === CACHE || k.startsWith(ANIM_PREFIX)) continue;
      try { await rescueAnimations(k); } catch (err) {}
      await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

// Borra los cachés de animaciones de versiones anteriores (una vez por versión)
const cleanedFor = new Set();
async function dropOldAnimCaches(keep) {
  if (cleanedFor.has(keep)) return;
  cleanedFor.add(keep);
  for (const k of await caches.keys()) if (k.startsWith(ANIM_PREFIX) && k !== keep) await caches.delete(k);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;   // noticias, servidor y fuentes externas: directo a internet
  // Animaciones: primero la copia guardada (no cambian y así gastan menos datos)
  if (isAnim(req.url)) {
    const name = animCacheName(req.url);
    e.respondWith(caches.open(name).then(c => c.match(req)).then(hit => hit || fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(name).then(c => c.put(req, copy)).then(() => dropOldAnimCaches(name)));
      }
      return res;
    })));
    return;
  }
  // Resto: primero la red, pidiendo siempre la versión más nueva. Si la señal es mala y no responde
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
