// Garde l'appli sur l'appareil : elle s'ouvre même sans internet, et prend la dernière version dès qu'il y en a une
const V='mes-voix-c7ce33dd5c',F=['./','index.html','manifest.webmanifest','icones/icone-180.png','icones/icone-192.png','icones/icone-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('mes-voix-')&&n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin||!r.url.startsWith(self.registration.scope))return;
 e.respondWith(r.mode==='navigate'?Promise.race([fetch(r.url,{cache:'no-cache'}).then(x=>{if(x.ok){const k=x.clone();caches.open(V).then(c=>c.put('./',k))}return x}),new Promise((_,n)=>setTimeout(n,3000))]).catch(()=>caches.match('./',{cacheName:V}).then(x=>x||fetch(r))):caches.match(r,{ignoreSearch:true}).then(x=>x||fetch(r)))});
