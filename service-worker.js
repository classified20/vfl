const CACHE='vfl-shell-v1';
const SHELL=['/','/index.html','/styles.css','/app.js','/logo.svg','/manifest.webmanifest','/icons/icon-192.svg','/icons/icon-192.png','/icons/icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('vfl-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')) return;
  if(request.mode==='navigate'){
    event.respondWith(caches.open(CACHE).then(cache=>fetch(request).then(response=>{
      if(response.ok)return cache.put('/index.html',response.clone()).then(()=>response);
      return response;
    }).catch(()=>cache.match('/index.html'))));
    return;
  }
  if(SHELL.includes(url.pathname)){
    event.respondWith(caches.open(CACHE).then(cache=>fetch(request).then(response=>{
      if(response.ok)return cache.put(request,response.clone()).then(()=>response);
      return response;
    }).catch(()=>cache.match(request))));
  }
});
