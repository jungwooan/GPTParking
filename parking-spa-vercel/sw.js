// 매우 단순한 오프라인 캐시 (동일 출처 파일만)
const VER = 'pm-sw-v1';
const ASSETS = ['/', '/index.html', '/styles.css', '/app.js'];

self.addEventListener('install', (e)=>{
  e.waitUntil(caches.open(VER).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', (e)=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==VER).map(k=>caches.delete(k)))) );
  self.clients.claim();
});
self.addEventListener('fetch', (e)=>{
  const req = e.request;
  const url = new URL(req.url);
  if(url.origin===location.origin){
    e.respondWith(
      caches.match(req).then(cached => cached || fetch(req).then(res=>{
        const resClone = res.clone();
        caches.open(VER).then(c=>c.put(req, resClone));
        return res;
      }).catch(()=> caches.match('/index.html')))
    );
  }
});
