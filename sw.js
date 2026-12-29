/* Cache public assets only. Private pages, API responses, images and writes never enter Cache Storage. */
const VERSION='pasau-public-v6.1';
const offline=new URL('offline.html',self.registration.scope).href;
const shell=['offline.html','offline.js','logos/app-192.png','logos/app-512.png','logos/mark.svg','theme.css','site.css','app.css','semester.css','manifest.webmanifest']
  .map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('pasau-public-') && key!==VERSION)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET' || new URL(req.url).origin!==self.location.origin)return;
  if(req.mode==='navigate'){
    e.respondWith(fetch(req).catch(()=>caches.match(offline)));
  }else if (shell.includes(req.url)) {
    e.respondWith((async()=>{
      const cache=await caches.open(VERSION);
      const hit=await cache.match(req);
      const update=fetch(req).then(async res=>{if(res.ok)await cache.put(req,res.clone());return res;}).catch(()=>hit);
      if(hit){e.waitUntil(update);return hit;}
      return update;
    })());
  }
});
self.addEventListener('push',e=>{
  let data={};try{data=e.data.json();}catch{}
  const fil=data.lang==='fil';
  const messages={
    messages:['New message','Bagong mensahe'],listings:['Offer or listing update','May alok o balita sa item'],
    price_drops:['A saved price dropped','Bumaba ang presyo'],meetups:['Meetup reminder or update','Paalala o balita sa pagkikita'],
    queue:['Your place in line changed','Nagbago ang puwesto mo sa pila'],wanted:['New PasaMatch activity','May balita sa PasaMatch'],
    searches:['A saved search has a match','May tugma sa paghahanap mo'],saved:['Saved item update','May balita sa naka-save na item']
  };
  const label=messages[data.kind]?.[fil?1:0]||'PasaU';
  e.waitUntil(self.registration.showNotification(label,{body:fil?'Buksan ang PasaU para makita ang detalye.':'Open PasaU for details.',
    icon:'logos/app-192.png',tag:'pasau-'+data.kind,data:{kind:data.kind}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const page=({messages:'messages.html',wanted:'unimatch.html',price_drops:'profile.html#saved',saved:'profile.html#saved',
    searches:'profile.html#saved',meetups:'profile.html#deals',queue:'profile.html#deals'})[e.notification.data?.kind]||'index.html?alerts=1';
  e.waitUntil(self.clients.openWindow(new URL(page,self.registration.scope).href));
});
