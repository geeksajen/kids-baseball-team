// 讓網站在球場沒有訊號時也能開啟。只處理網站本身的檔案，資料由 Firebase 自己存在手機。
const NAME = 'kbt-app-1', root = new URL('./', self.location).href;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('kbt-') && k !== NAME) await caches.delete(k); await self.clients.claim(); })()));
const put = async (key, r) => { if (r.ok) { const c = await caches.open(NAME); await c.put(key, r.clone()); } return r; };
self.addEventListener('message', e => { if (e.data === 'keep') e.waitUntil((async () => {
  const c = await caches.open(NAME), r = await fetch(root, { cache: 'no-cache' }).catch(() => null); if (!r?.ok) return;
  const html = await r.clone().text(), files = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map(m => root + m[1]);
  for (const f of files) if (!(await c.match(f))) await c.add(f);
  await c.put(root, r);
  for (const k of await c.keys()) if (k.url !== root && !files.includes(k.url)) await c.delete(k); // 清掉舊版
})()); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(root)) return;
  if (e.request.mode === 'navigate' && u.origin + u.pathname === root) e.respondWith(fetch(e.request).then(r => put(root, r)).catch(async () => (await caches.match(root)) ?? Response.error()));
  else if (u.pathname.startsWith(new URL('assets/', root).pathname)) e.respondWith(caches.match(e.request.url).then(r => r ?? fetch(e.request)));
});
