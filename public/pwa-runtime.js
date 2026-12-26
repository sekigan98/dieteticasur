/* Solo recursos públicos. Nunca se guardan respuestas API, datos privados o facturas. */
const publicCache='sur-public-assets-2.20.0';
self.addEventListener('install',event=>event.waitUntil(caches.open(publicCache).then(cache=>cache.add('/offline.html')).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sur-public-assets-')&&k!==publicCache).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.endsWith('.pdf'))return;
 if(req.mode==='navigate'){event.respondWith(fetch(req).catch(()=>caches.match('/offline.html')));return;}
 if(url.pathname.startsWith('/_next/static/')||/\.(?:woff2|png|webp|svg)$/.test(url.pathname)&&!url.pathname.startsWith('/uploads/'))event.respondWith(caches.open(publicCache).then(async cache=>{const saved=await cache.match(req);if(saved)return saved;const response=await fetch(req);if(response.ok)await cache.put(req,response.clone());return response;}));
});
