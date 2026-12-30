/* Hors-ligne : tout est mis en cache à la première ouverture. Changer V à chaque mise à jour du jeu. */
const V = 'lauze-2';
/* Un autre jeu sur la même adresse peut vider ce cache : on le complète donc à chaque ouverture en ligne. */
self.addEventListener('message', e => { if (e.data === 'fill') e.waitUntil(caches.open(V).then(async c => { for (const f of F) if (!await c.match(f)) await c.add(f).catch(() => { }); })); });
const F = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'js/data.js', 'js/sim.js', 'js/ai.js', 'js/art.js', 'js/audio.js', 'js/main.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('lauze-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request).then(n => { if (n.ok) { const k = n.clone(); caches.open(V).then(c => c.put(e.request, k)); } return n; }).catch(() => e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))); });
