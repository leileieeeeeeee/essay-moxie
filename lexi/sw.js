'use strict';
const prefix='lexi-ielts-pages-', name=prefix+'3b33b752fbd1f23d', scope=self.registration.scope;
const assets=[
  "./",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./style.css?v=92d14e350171",
  "./app.js?v=d643e7a30eed",
  "./sync.js?v=964f118eb461",
  "./start.js?v=a219999f6c16",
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
async function forAssets(list,loadOne){
  let cursor=0;
  const out=new Array(list.length);
  async function worker(){
    while(cursor<list.length){
      const i=cursor++;
      for(let n=0;n<3;n++){
        const c=new AbortController();
        const timer=setTimeout(()=>c.abort(),15000);
        try{
          out[i]=await loadOne(list[i],i,c.signal,n);
          break;
        }catch(error){
          if(n===2||error.noRetry)throw error;
        }finally{clearTimeout(timer)}
        await new Promise(resolve=>setTimeout(resolve,500*2**n+Math.random()*250));
      }
    }
  }
  await Promise.all(Array.from({length:3},worker));
  return out;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const store=await caches.open(name);
  await forAssets(assets,async (url,i,signal,attempt)=>{
    const res=await fetch(url,{signal,cache:attempt?'reload':url.includes('?v=')?'default':'no-cache',credentials:'same-origin'});
    if(!res.ok||res.redirected)throw Object.assign(Error('Missing asset'),{noRetry:res.status>=400&&res.status<500&&res.status!==408});
    if(url===assets[0]&&!(await res.clone().text()).includes('./start.js?v=a219999f6c16'))throw Error('Waiting for the new page');
    if(url.includes('/words/')){const rows=await res.clone().json();if(!Array.isArray(rows)||rows.length!==(url.includes('/08.json?')?1009:1200))throw Error('Incomplete data')}
    await store.put(url,res);
  });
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
