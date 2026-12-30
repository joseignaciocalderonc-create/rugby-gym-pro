// Rugby Gym Pro: guarda la app para que funcione sin internet
const CACHE = 'rugby-gym-pro-202612300953';
const FILES = ['./', './index.html', './servidor-config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;   // noticias, servidor y fuentes externas: directo a internet
  const url = new URL(req.url);
  // Animaciones: primero la copia guardada (no cambian y así gastan menos datos)
  if (url.pathname.includes('/animaciones/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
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

// Avisos de entrenamiento pendiente (los envía tu servidor con Firebase, aunque la app esté cerrada)
self.addEventListener('push', e => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = j.data || j.notification || j; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    // Si estás usando la app en ese momento, no interrumpe (salvo el aviso de prueba)
    if (d.tipo !== 'prueba' && list.some(c => c.visibilityState === 'visible' && c.focused)) return;
    return self.registration.showNotification(d.title || 'Rugby Gym Pro', {
      body: d.body || '', icon: './icon-192.png', tag: d.tipo === 'prueba' ? 'rgp-prueba' : d.tipo === 'semana' ? 'rgp-semana' : 'rgp-pendiente', renotify: true, data: d,
      actions: d.k ? [{ action: 'hoyno', title: 'Hoy no' }, { action: 'abrir', title: 'Abrir rutina' }] : []
    });
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {};
  if (e.action === 'hoyno') {
    if (d.srv && d.k) e.waitUntil(fetch(d.srv, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'pushMute', k: d.k }) }).catch(() => {}));
    return;
  }
  const ir = d.ir === 'semana' ? 'semana' : 'rutina';
  const url = new URL('./?ir=' + ir, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ ir }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
