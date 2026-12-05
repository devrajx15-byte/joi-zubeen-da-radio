/* Zubeen Da Radio — offline support (keep this file next to index.html) */
const SHELL='zr-shell-v1',SONGS='zr-songs-v1',MEDIA='zr-media-v1';
const KEEP=[SHELL,SONGS,MEDIA];
const PRECACHE=['./','./manifest.webmanifest','./icon-512.png'];
const CDN=['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'];

self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(SHELL);
    await Promise.all(PRECACHE.map(u=>c.add(u).catch(()=>{})));
    await Promise.all(CDN.map(async u=>{try{const r=await fetch(u,{mode:'no-cors'});await c.put(u,r)}catch(_){}}));
    self.skipWaiting();
  })());
});
self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    for(const k of await caches.keys())if(!KEEP.includes(k))await caches.delete(k);
    await self.clients.claim();
  })());
});

/* serve a slice of a cached file so the seek bar and audio element work offline */
async function ranged(hit,req){
  const blob=await hit.blob(),size=blob.size,m=/bytes=(\d*)-(\d*)/.exec(req.headers.get('range')||'');
  if(!m)return new Response(blob,{status:200,headers:{'Content-Type':hit.headers.get('Content-Type')||'audio/mpeg','Content-Length':size,'Accept-Ranges':'bytes'}});
  let start,end;
  if(m[1]===''){start=Math.max(0,size-parseInt(m[2],10));end=size-1}
  else{start=parseInt(m[1],10);end=m[2]===''?size-1:Math.min(parseInt(m[2],10),size-1)}
  if(start>=size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  return new Response(blob.slice(start,end+1),{status:206,headers:{
    'Content-Type':hit.headers.get('Content-Type')||'audio/mpeg',
    'Content-Range':'bytes '+start+'-'+end+'/'+size,
    'Content-Length':end-start+1,'Accept-Ranges':'bytes'}});
}
const isImg=u=>/\.(jpe?g|png|webp|gif|svg|avif)$/i.test(u.pathname);

async function media(req){
  const url=new URL(req.url);
  if(isImg(url)){                               // images: network first, saved copy when offline
    try{return await fetch(req)}catch(_){
      return (await caches.match(req.url,{ignoreSearch:true}))||Response.error();
    }
  }
  const hit=await caches.match(req.url,{ignoreSearch:true});   // audio: saved copy first
  if(hit)return ranged(hit,req);
  return fetch(req);
}
async function nav(req){
  const c=await caches.open(SHELL);
  try{
    const r=await fetch(req);
    if(r&&r.ok)c.put(req.url,r.clone());
    return r;
  }catch(_){
    return (await c.match(req.url,{ignoreSearch:true}))||(await c.match('./'))||(await c.match('./index.html'))||Response.error();
  }
}
async function swr(req){
  const c=await caches.open(SHELL),hit=await c.match(req);
  const net=fetch(req).then(r=>{if(r&&(r.ok||r.type==='opaque'))c.put(req,r.clone());return r}).catch(()=>null);
  return hit||(await net)||Response.error();
}

self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url),storage=url.pathname.includes('/storage/v1/object/public/');
  if(url.hostname.endsWith('.supabase.co')&&!storage)return;      // database + login always go online
  if(req.mode==='navigate'){e.respondWith(nav(req));return}
  if(storage){e.respondWith(media(req));return}
  if(url.origin===location.origin||url.hostname==='cdn.jsdelivr.net')e.respondWith(swr(req));
});
