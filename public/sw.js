// Jornix · service worker de la app de campo
const CACHE = 'jornix-v2';
const SHELL = ['/campo', '/campo/tareas', '/campo/pedidos', '/campo/horas', '/campo/mas', '/offline'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Supabase y mapas: siempre red

  // Estáticos versionados: cache-first
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => {
      const copia = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copia));
      return res;
    })));
    return;
  }

  // Navegación: network-first con copia en caché (funciona sin señal con la última versión)
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok && url.pathname.startsWith('/campo')) {
        const copia = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copia));
      }
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('/campo') || caches.match('/offline'))));
  }
});

// Notificaciones push (avisos de la campana). El contenido llega cifrado y lo descifra el navegador.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { titulo: e.data ? e.data.text() : 'Jornix' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Jornix', {
    body: d.cuerpo || '',
    icon: '/icons/icon.svg',
    badge: '/icons/icon.svg',
    tag: d.tag || undefined,
    data: { enlace: typeof d.enlace === 'string' && d.enlace.startsWith('/') && !d.enlace.startsWith('//') ? d.enlace : '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = new URL((e.notification.data && e.notification.data.enlace) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
    for (const v of ventanas) {
      if (new URL(v.url).origin === self.location.origin && 'focus' in v) {
        return v.navigate(destino).then((w) => (w || v).focus()).catch(() => v.focus());
      }
    }
    return self.clients.openWindow(destino);
  }));
});
