# Assemble l'appli en un seul fichier + de quoi l'installer.  Usage : python3 sources/construire.py
import base64, json, os, sys
S=os.path.dirname(os.path.abspath(__file__))+'/'; D=os.path.normpath(os.environ.get('SORTIE',S+'..'))+'/'
os.makedirs(D+'icones',exist_ok=True)
lire=lambda f:open(S+f,encoding='utf-8').read()
b64=lambda f:base64.b64encode(open(S+f,'rb').read()).decode()
h=lire('gabarit.html')
atelier="const LAME='"+b64('lame.wasm')+"',ECHO='"+b64('echo.wasm')+"',POIDS='"+b64('echo.f16')+"';\n"+lire('lame.js')+'\n'+lire('atelier.js')
for cle,v in (('/*STYLE*/',lire('style.css').replace('/*POLICE*/',b64('dmsans.woff2'))),('/*CAPTEUR*/',lire('capteur.js')),('/*ATELIER*/',atelier),('/*APPLI*/',(lire('app.js')+'\n'+lire('phrases.js')).replace("\\'",'’').replace('« ','«\u00a0').replace(' »','\u00a0»'))):
    assert h.count(cle)==1 and '</script' not in v.lower(),cle; h=h.replace(cle,v)
open(D+'index.html','w',encoding='utf-8').write(h)
json.dump({"name":"Mes voix","short_name":"Mes voix","description":"Enregistreur de voix avec texte qui défile","lang":"fr","id":"./","start_url":"./","scope":"./","display":"standalone","launch_handler":{"client_mode":["focus-existing","auto"]},"background_color":"#ffffff","theme_color":"#ffffff",
 "screenshots":[{"src":"icones/apercu-1.jpg","sizes":"1280x800","type":"image/jpeg","form_factor":"wide","label":"Ton texte en grand, tes prises à côté"},{"src":"icones/apercu-2.jpg","sizes":"1280x800","type":"image/jpeg","form_factor":"wide","label":"Le texte défile avec ta voix"}],
 "icons":[{"src":"icones/icone-192.png","sizes":"192x192","type":"image/png"},{"src":"icones/icone-512.png","sizes":"512x512","type":"image/png"},{"src":"icones/icone-masque-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]},open(D+'manifest.webmanifest','w',encoding='utf-8'),ensure_ascii=False,indent=1)
import hashlib
v=hashlib.sha1(h.encode()).hexdigest()[:10]
open(D+'sw.js','w',encoding='utf-8').write("""// Garde l'appli sur l'appareil : elle s'ouvre même sans internet, et prend la dernière version dès qu'il y en a une
const V='mes-voix-%s',F=['./','index.html','manifest.webmanifest','icones/icone-180.png','icones/icone-192.png','icones/icone-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('mes-voix-')&&n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin||!r.url.startsWith(self.registration.scope))return;
 e.respondWith(r.mode==='navigate'?Promise.race([fetch(r.url,{cache:'no-cache'}).then(x=>{if(x.ok){const k=x.clone();caches.open(V).then(c=>c.put('./',k))}return x}),new Promise((_,n)=>setTimeout(n,3000))]).catch(()=>caches.match('./',{cacheName:V}).then(x=>x||fetch(r))):caches.match(r,{ignoreSearch:true}).then(x=>x||fetch(r)))});
"""%v)
print('index.html',round(len(h.encode())/1024),'Ko')
