const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const http=require('node:http');
const path=require('node:path');
const fs=require('node:fs/promises');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
let server,browser,origin;
before(async()=>{
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
  server=http.createServer(async(req,res)=>{
    try{
      const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      const type=types[path.extname(file)];
      if(!type || !file.startsWith(root+path.sep))throw Error();
      const data=await fs.readFile(file);
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(data);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'chrome'});
});
after(async()=>{await browser?.close();server?.close();});
for(const width of [390,1440])test(width+'px • Manifest, real service worker, offline fallback, reconnect and compression',async t=>{
  const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,reducedMotion:'reduce'});
  t.after(()=>ctx.close());
  const p=await ctx.newPage();p.setDefaultTimeout(9000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin)return r.continue();
    if(u.hostname==='cdn.jsdelivr.net' && u.pathname.endsWith('/supabase.min.js'))
      return r.fulfill({path:path.join(__dirname,'node_modules/@supabase/supabase-js/dist/umd/supabase.js')});
    return r.fulfill({status:204});
  });
  await p.goto(origin+'/judges.html?explore');
  await p.waitForSelector('#grid .open');
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const metrics=await p.evaluate(async()=>{
    const m=await (await fetch(document.querySelector('link[rel=manifest]').href)).json();
    const sizes=await Promise.all(m.icons.map(async x=>{const i=new Image();i.src=x.src;await i.decode();return i.naturalWidth;}));
    const file=await (await fetch('/demo/sb/storage/v1/object/public/listing-photos/calc.png')).blob();
    localStorage.setItem('pasau-low-data','yes');
    const smaller=await Campus.compress(new File([file],'calc.png',{type:'image/png'}));
    return [m.display,...sizes,smaller.size<file.size];
  });
  assert.deepEqual(metrics,['standalone',192,512,true]);
  await p.click('#grid .open:has-text("Anatomy")');
  await p.waitForSelector('dialog[open] .seller-card');
  const captured=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('pasau-public-views')));
  assert.deepEqual(Object.keys(captured[0]).sort(),['campus','condition','id','pickup','price','title']);
  await ctx.setOffline(true);
  await p.goto(origin+'/profile.html?offline-test=1');
  await p.waitForSelector('article:has-text("Anatomy")');
  assert.equal(await p.locator('form,.seller-card').count(),0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  const cached=await p.evaluate(async()=>Promise.all((await caches.keys()).map(async key=>(await (await caches.open(key)).keys()).map(r=>r.url))));
  assert.ok(!cached.flat().some(u=>/profile|messages|admin|rest\/v1|auth\/v1/.test(u)));
  await p.click('#clear');assert.equal(await p.locator('article').count(),0);
  await ctx.setOffline(false);await p.waitForSelector('.term-welcome');
  assert.deepEqual(errors,[]);
});
test('Push worker isolates category payloads, retires expired subscriptions and retries temporary errors',async()=>{
  const {deliver}=await import('../supabase/functions/push-alerts/delivery.mjs');
  const jobs=[1,2,3,4].map(id=>({id,kind:'meetups',lang:'fil',body:'Private message',keys:{},endpoint:id===4?'https://example.invalid/':'https://fcm.googleapis.com/send/'+id}));
  const ack=await deliver(jobs,async({endpoint},payload)=>{
    assert.deepEqual(JSON.parse(payload),{kind:'meetups',lang:'fil'});
    if(endpoint.endsWith('2'))throw {statusCode:410};
    if(endpoint.endsWith('3'))throw {statusCode:503};
  });
  assert.deepEqual(ack.p_done,[1]);assert.deepEqual(ack.p_gone.sort(),[2,4]);
  const events={};let shown,clicked;
  const self={clients:{openWindow:url=>{clicked=url;}},registration:{scope:origin+'/',showNotification:(title,opts)=>{shown={title,opts};}},
    addEventListener:(event,cb)=>{events[event]=cb;}};
  vm.runInNewContext(await fs.readFile(path.join(root,'sw.js'),'utf8'),{self,URL});
  events.push({data:{json:()=>jobs[0]},waitUntil(){}});
  assert.match(shown.title,/pagkikita/);assert.doesNotMatch(JSON.stringify(shown),/Private message/);
  events.notificationclick({notification:{data:shown.opts.data,close(){}},waitUntil(){}});
  assert.equal(clicked,origin+'/profile.html#deals');
});
