importScripts('/sw-lista.js')
const CACHE = `app-${self.VERSAO}`
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE)
  await c.addAll(self.LISTA.map(u => new Request(u, { cache: 'reload' })))
  await self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return
  e.respondWith(caches.open(CACHE).then(async c =>
    await c.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreSearch: true }) ?? fetch(e.request)))
})
