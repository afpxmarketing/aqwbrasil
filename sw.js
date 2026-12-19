// Service worker do AQWBRASIL: só cuida das notificações push.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (evento) => {
  let d = {};
  try { d = evento.data ? evento.data.json() : {}; } catch (e) { d = { titulo: 'AQWBRASIL', corpo: evento.data && evento.data.text() }; }
  const titulo = d.titulo || 'Novidade no AQWBRASIL';
  evento.waitUntil(self.registration.showNotification(titulo, {
    body: d.corpo || '',
    icon: d.icone || '/icone-192.png',
    badge: '/icone-badge.png',
    image: d.imagem || undefined,
    data: { url: d.url || '/' },
    tag: d.url || 'aqwbrasil',
    lang: 'pt-BR',
  }));
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const url = new URL((evento.notification.data && evento.notification.data.url) || '/', self.location.origin);
  url.searchParams.set('utm_source', 'push');
  evento.waitUntil((async () => {
    const abas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const aba of abas) if (aba.url.startsWith(self.location.origin) && 'focus' in aba) { aba.navigate(url.href); return aba.focus(); }
    return self.clients.openWindow(url.href);
  })());
});
