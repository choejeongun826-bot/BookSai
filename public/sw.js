importScripts("/push-events.js");
const OFFLINE = "/offline.html";
const CACHE = "booksai-offline-v2";
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.add(OFFLINE)));});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("booksai-offline-") && k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",event=>{
  if(event.request.mode!=="navigate" || event.request.method!=="GET" || new URL(event.request.url).origin!==self.location.origin)return;
  event.respondWith(fetch(event.request, {cache: "no-store"}).catch(async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(OFFLINE) || Response.error();
  }));
});
