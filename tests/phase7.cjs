const {test}=require('node:test');
const assert=require('node:assert/strict');
const {open,button,origin,sample}=require('./browser.cjs');
const go=(p,name)=>p.goto(origin+'/'+name);
const state=p=>p.evaluate(()=>JSON.parse(sessionStorage.getItem('pasau-demo-db'))||window.PASAU_DEMO_DATA.tables);
async function fits(p){
 const errors=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('#tabs,.life-impact,.life-kit[open],.life-pulse,.life-store,.life-line,.life-options,dialog[open]')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.tagName,e.className,e.scrollWidth,e.clientWidth]));
 assert.deepEqual(errors,[]);
}
async function share(p){
 await p.evaluate(()=>{
    Object.defineProperty(navigator,'share',{value:async data=>window.sharedLink=data.url,configurable:true});
 });
}
for(const width of [390,1440]){
 test(width+'px • Starter kit review, share, private import, duplicate handling and Filipino controls',async t=>{
  const p=await open(t,{width});
  await go(p,'profile.html#dashboard');await p.click('.life-quick a:first-child');
  await p.waitForSelector('.life-kit[open] .life-line');await fits(p);
  const kit=p.locator('.life-kit');
  assert.match(await kit.innerText(),/₱2,650/);
  await kit.locator('.life-line').nth(1).locator('input[type=number]').fill('395');
  await share(p);await button(kit,'Share kit').click();
  const url=await p.evaluate(()=>sharedLink);assert.match(url,/judges\.html\?explore#kit=/);
  await p.goto(url);await p.waitForSelector('.life-kit[open]');
  assert.match(await kit.innerText(),/Shared by a student/);
  assert.equal((await state(p)).semester_items.length,3);
  await button(kit,'Add to checklist').click();
  await p.waitForSelector('.term-card:has-text("Laboratory gown")');
  const rows=(await state(p)).semester_items;
  assert.equal(rows.length,6);assert.equal(rows.find(i=>i.title==='Laboratory gown').budget,395);
  await p.evaluate(()=>localStorage.setItem('pasau-language','fil'));
  await p.reload();await p.click('.life-kit summary');await fits(p);
  assert.match(await kit.innerText(),/Panimulang/);
  await go(p,'profile.html#history');await p.waitForSelector('.life-impact');await fits(p);
 });
 test(width+'px • Exact specification filters, automatic reservation and cancellation',async t=>{
   const p=await open(t,{width});
   await p.click('[aria-controls="f-more"]');
   for(const [s,item] of [['M','UC PE'],['fx-991ES Plus','Casio'],['11th edition','Anatomy']]){
     await p.selectOption('#f-spec',s);
     assert.equal(await p.locator('#grid .card:not([hidden])').count(),1);
     const result=p.locator('#grid .card:not([hidden]) .open');
     await result.scrollIntoViewIfNeeded();
     assert.match(await result.textContent(),new RegExp(item));
   }
   await p.click('#grid .open:has-text("Anatomy")');
   await button(p,'Reserve').click();await button(p,'Back out').waitFor();
   await go(p,'profile.html#checklist');
   const card=p.locator('.term-card:has-text("Anatomy textbook")');
   await card.getByText('Linked reservation →').waitFor();
   assert.equal((await state(p)).semester_items[0].state,'reserved');
   await go(p,'index.html?open=101');await button(p,'Back out').click();await button(p,'Reserve').waitFor();
   assert.equal((await state(p)).semester_items[0].state,'needed');
 });
 test(width+'px • Storefront, private seller controls, insights, personal totals and a fresh relisting',async t=>{
   const p=await open(t,{width});await p.click('#grid .open:has-text("Anatomy")');
   await p.click('.life-shop-link');await p.waitForSelector('.life-store .term-item');
   assert.equal(await p.locator('.life-store .term-item').count(),2);await fits(p);
   assert.equal(await p.locator('.life-pulse,#tab-settings').count(),0);
   await share(p);await button(p,'Share storefront').click();const link=await p.evaluate(()=>sharedLink);
   await p.goto(link);await p.waitForSelector('.life-store .term-item');
   await go(p,'profile.html#listings');await p.waitForSelector('.life-pulse .life-bar');
   await p.selectOption('.life-pulse select',{label:'UB'});
   await p.locator('.life-pulse').getByText('criminology pe shirt, size l').waitFor();await fits(p);
   await p.click('.life-more');await p.click('#tab-history');await p.waitForSelector('.life-impact');
   assert.match(await p.innerText('.life-impact'),/₱650/);assert.match(await p.innerText('.life-impact'),/₱400/);
   assert.equal(await p.locator('.life-again').count(),1);
   await p.click('.life-again');await p.waitForSelector('.life-info');
   assert.equal(await p.inputValue('#s-title'),'Clinical Duty White Shoes (7)');
   assert.equal(await p.inputValue('#s-size'),'7');
   assert.equal(await p.inputValue('#s-cond'),'');assert.equal(await p.inputValue('#s-price'),'');
   assert.equal(await p.inputValue('#s-photos'),'');await fits(p);
   await p.setInputFiles('#s-photos',sample);await p.selectOption('#s-cond','Used');await p.fill('#s-price','200');
   await button(p,'Post listing').click();
   await p.waitForSelector('#s-title',{state:'hidden'});
   assert.ok((await state(p)).listings.some(l=>l.title.startsWith('Clinical')&&l.price_php===200));
 });
 test(width+'px • Pickup options, preserved confirmed meetup, withdrawal and confirmed alternative',async t=>{
   const p=await open(t,{width});await go(p,'profile.html#deals');
   await p.getByText('Open handover',{exact:true}).first().click();
   const root=p.locator('.campus-meetup');await root.locator('summary').last().click();
   await button(root,'+ Another time').click();
   const dates=[2,3].map(i=>new Date(Date.now()+i*86400000).toISOString().slice(0,16));
   await root.locator('#m-at').fill(dates[0]);await root.locator('.life-options input').fill(dates[1]);
   const original=(await state(p)).meetups[0].meet_at;
   await button(root,'Suggest another time').click();await p.waitForSelector('.life-choices');await fits(p);
   const m=(await state(p)).meetups[0];assert.equal(m.meet_at,original);assert.equal(m.choices.length,2);
   await button(root,'Withdraw options').click();await p.waitForSelector('.life-choices',{state:'hidden'});
   await p.evaluate(m=>{const db=JSON.parse(sessionStorage.getItem('pasau-demo-db'));db.meetups[0]={...m,suggested_by:m.seller_id};sessionStorage.setItem('pasau-demo-db',JSON.stringify(db))},m);
   await go(p,'index.html?open='+m.listing_id+'&focus=meetup');
   await button(root,'Confirm').last().click();await p.waitForSelector('.life-choices',{state:'hidden'});
   assert.equal((await state(p)).meetups[0].meet_at,m.choices[1]);
 });
}
test('Compact layouts for grouped profile navigation and kit rows',async t=>{
 const p=await open(t,{width:320});
 for(const url of ['profile.html#kits','profile.html#history','profile.html#listings']){
  await go(p,url);await p.waitForSelector('.life-kit[open],.life-impact,.life-pulse');
  await p.evaluate(()=>document.documentElement.dataset.text='xl');
  for(const width of [320,360,430,768,1024]){await p.setViewportSize({width,height:844});await fits(p)}
 }
});
test('A large catalog loads in ordered batches with no duplicate or missing cards',async t=>{
 const p=await open(t,{width:1440});
 await p.evaluate(()=>{
   const data=JSON.parse(sessionStorage.getItem('pasau-demo-db'))||window.PASAU_DEMO_DATA.tables;
   const row=data.listings[0];
   for(let i=0;i<510;i++)data.listings.push({...row,id:5000+i,title:'Catalog sample '+i,listing_photos:[]});
   sessionStorage.setItem('pasau-demo-db',JSON.stringify(data));localStorage.setItem('pasau-low-data','yes');
 });
 await p.reload();
 await p.waitForFunction(()=>document.querySelectorAll('#grid .card').length===520,null,{timeout:15000});
 const ids=await p.locator('#grid .card').evaluateAll(ns=>ns.map(n=>n.dataset.id));
 assert.equal(new Set(ids).size,520);
 await p.fill('#q','Catalog sample 509');
 await p.waitForSelector('#grid .card:not([hidden]) .open:has-text("509")');
 assert.equal(await p.locator('#grid .card:not([hidden])').count(),1);
});
