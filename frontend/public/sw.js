// Vite injects the version and all offline files when writing the production build.
const {cacheName,files}=self.offlineBuild

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files)).then(()=>self.skipWaiting()))
})

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys()
    await Promise.all(keys.filter(key=>key.startsWith('levant-score-local-')&&key!==cacheName).map(key=>caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch',event=>{
  const request=event.request
  const url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).catch(async()=> (await caches.open(cacheName)).match('/index.html')))
  }else if(files.includes(url.pathname+url.search)){
    event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(request))||fetch(request)))
  }
})
