'use strict';
const prefix='lexi-ielts-pages-', name=prefix+'d126317d9bd785db', scope=self.registration.scope;
const assets=[
  "./",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./style.css?v=92d14e350171",
  "./app.js?v=6a71031596f5",
  "./sync.js?v=964f118eb461",
  "./start.js?v=acab91cd5685",
  "./words/00.json?v=c114ff80250d",
  "./words/01.json?v=77f68a0ff78f",
  "./words/02.json?v=a752afa313ca",
  "./words/03.json?v=b111b4ec9a56",
  "./words/04.json?v=6387ec20d7cf",
  "./words/05.json?v=6bf95c548fce",
  "./words/06.json?v=8a81f7f51b58",
  "./words/07.json?v=d40b804a33a5",
  "./words/08.json?v=bd8a43566359"
].map(k=>new URL(k,scope).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const store=await caches.open(name);
  await Promise.all(assets.map(async url=>{
    const res=await fetch(url,{cache:url.includes('?v=')?'default':'no-cache',credentials:'same-origin'});
    if(!res.ok||res.redirected)throw Error('Missing asset');
    if(url===assets[0]&&!(await res.clone().text()).includes('./start.js?v=acab91cd5685'))throw Error('Waiting for the new page');
    if(url.includes('/words/')){const rows=await res.clone().json();if(!Array.isArray(rows)||rows.length<1000)throw Error('Incomplete data')}
    await store.put(url,res);
  }));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const old of await caches.keys())if(old.startsWith(prefix)&&old!==name)await caches.delete(old);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin)return;
  let k=url.href;
  if(event.request.mode==='navigate'){
    url.search='';url.hash='';
    if(url.href===scope||url.href===new URL('index.html',scope).href)k=scope;
  }
  if(!assets.includes(k))return;
  event.respondWith((async()=>{
    const store=await caches.open(name);
    const saved=await store.match(k);
    if(saved)return saved;
    const next=await fetch(event.request);
    if(next.ok&&!next.redirected)await store.put(k,next.clone());
    return next;
  })());
});
