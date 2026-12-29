const {test} = require('node:test');
const assert = require('node:assert/strict');
const {open,origin,button} = require('./browser.cjs');
const go = (p,path) => p.goto(origin+'/'+path);
const state = p => p.evaluate(()=>JSON.parse(sessionStorage.getItem('pasau-demo-db'))||PASAU_DEMO_DATA.tables);
const promotions = p => p.locator('#grid .boost-placed .boost-tag');
const ids = p => p.locator('#grid .card:not([hidden])').evaluateAll(cards=>cards.map(c=>+c.dataset.id));
async function fits(p) {
  const overflow=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog.boost-dialog[open], .boost-plans, .boost-line, .boost-action, .boost-history')]
    .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.tagName));
  assert.deepEqual(overflow,[]);
}
async function purchase(p,price) {
  await button(p,'Boost listing').first().click();
  if(price===49)await p.locator('.boost-plans label').last().click();
  await button(p,'Review payment · ₱'+price).click();
  await button(p,'Confirm demo payment · ₱'+price).click();
  await p.locator('.boost-dialog h2:text-is("Boost activated")').waitFor();
}

for (const width of [390,1440]) {
  test(width+'px • Both demo boost plans, cancellation, receipts and unchanged reservation queue',async t=>{
    const p=await open(t,{width});
    await go(p,'profile.html#listings');
    await button(p,'Boost listing').click();
    // Sample timestamps are generated on page load until the first write.
    const before=await state(p);
    await fits(p);
    await p.locator('.boost-plans label').last().click();
    await button(p,'Review payment · ₱49').click();
    await button(p,'Change duration').click();
    assert.equal(await p.locator('.boost-plans input').last().isChecked(),true);
    await p.keyboard.press('Escape');
    assert.equal((await state(p)).listing_boosts?.length||0,0);
    const price=width===390?20:49;
    await purchase(p,price);
    await fits(p);
    await button(p,'Done').click();
    await p.click('.boost-history summary');
    await p.locator('.boost-record:has-text("DEMO-1001")').waitFor();
    await fits(p);
    const db=await state(p);
    assert.deepEqual(db.queue_entries,before.queue_entries);
    assert.deepEqual(db.transactions,before.transactions);
    assert.equal(db.listing_boosts.length,1);
    const [order]=db.listing_boosts;
    assert.equal(order.price,price);
    assert.equal(order.ends_at-order.started_at,(price===20?24:72)*3600000);
    await p.reload();
    await button(p,'Boost details').click();
    assert.equal(await p.locator('.boost-dialog .boost-bill').getByText(order.id).count(),1);
    assert.equal(await button(p,'Boost listing').count(),0);
    await p.locator('.boost-dialog a').click();
    await promotions(p).waitFor();
    assert.equal((await ids(p))[0],order.listing_id);
    await fits(p);
  });

  test(width+'px • One sponsored placement respects filters, price sort and Saved',async t=>{
    const p=await open(t,{width});
    await p.waitForSelector('#campus-current:text-is("UC")');
    const before=await ids(p);
    await p.locator('#grid .open:has-text("UC PE Shirt")').click();
    await purchase(p,20);
    await p.locator('.boost-dialog a').click();
    assert.equal(await p.locator('dialog[open]').count(),0);
    assert.equal(await promotions(p).textContent(),'Sponsored');
    const after=await ids(p);
    assert.equal(after[0],102);
    assert.deepEqual(after.slice(1),before.filter(id=>id!==102));
    await p.selectOption('#f-sort','price-desc');
    await promotions(p).waitFor({state:'detached'});
    assert.notEqual((await ids(p))[0],102);
    await p.selectOption('#f-sort','new');
    await promotions(p).waitFor();
    await p.click('.chips [data-cat=books]');
    await promotions(p).waitFor({state:'detached'});
    assert.ok(!(await ids(p)).includes(102));
    await p.click('.chips [data-cat=all]');
    await promotions(p).waitFor();
    await p.fill('#q','calculator');
    await promotions(p).waitFor({state:'detached'});
    await p.fill('#q','');
    await promotions(p).waitFor();
    await p.click('#chip-saved');
    await promotions(p).waitFor({state:'detached'});
    await p.click('.chips [data-cat=all]');
    await promotions(p).waitFor();
    await p.evaluate(()=>{UC.blocked[UC.listings[102].seller_id]=true;UC.refilter();});
    await promotions(p).waitFor({state:'detached'});
  });
}

test('Boost expiry restores organic order and allows a fresh purchase',async t=>{
  const p=await open(t);
  await p.waitForSelector('#campus-current:text-is("UC")');
  const before=await ids(p);
  await p.locator('#grid .open:has-text("UC PE Shirt")').click();
  await purchase(p,20);
  await p.locator('.boost-dialog a').click();
  await p.evaluate(()=>{
    const data=JSON.parse(sessionStorage.getItem('pasau-demo-db'));
    data.listing_boosts[0].ends_at=Date.now()+2400;
    sessionStorage.setItem('pasau-demo-db',JSON.stringify(data));
  });
  await p.reload();
  await promotions(p).waitFor();
  await promotions(p).waitFor({state:'detached'});
  assert.deepEqual(await ids(p),before);
  await go(p,'profile.html#listings');
  await purchase(p,49);
  assert.deepEqual((await state(p)).listing_boosts.map(o=>o.price),[20,49]);
});

test('Reservation hides a boost. Releasing to a waiting student preserves first come, first served.',async t=>{
  const p=await open(t);
  await go(p,'profile.html#listings');
  await purchase(p,49);
  await button(p,'Done').click();
  await p.selectOption('#st-102','reserved');
  await p.locator('.boost-hint:has-text("Off the board")').waitFor();
  await go(p,'index.html');
  await p.waitForSelector('#grid .card[data-id="102"] .state');
  assert.equal(await promotions(p).count(),0);
  const first=(await state(p)).queue_entries.find(q=>q.listing_id===102);
  await go(p,'profile.html#listings');
  await p.selectOption('#st-102','active');
  await p.getByText('Reservation released',{exact:true}).waitFor();
  assert.equal((await state(p)).listings.find(l=>l.id===102).reserved_by,first.user_id);
  assert.equal((await state(p)).listing_boosts.length,1);
});

test('Demo-only controls, storage failure and retry, Filipino labels and narrow layout',async t=>{
  const guest=await open(t,{guest:true});
  assert.equal(await guest.evaluate(()=>!!window.PasaUDemo || !!window.createDemoBoosts),false);
  const p=await open(t,{width:320});
  await go(p,'index.html?open=101');
  await p.waitForSelector('dialog.sheet[open]');
  assert.equal(await button(p,'Boost listing').count(),0);
  await p.evaluate(()=>localStorage.setItem('pasau-language','fil'));
  await go(p,'profile.html#listings');
  await button(p,'I-boost ang post').click();
  await fits(p);
  await p.click('.boost-primary');
  await fits(p);
  await p.evaluate(()=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='pasau-demo-db'){Storage.prototype.setItem=set;throw new Error('Full')}
      set.call(this,key,value);
    };
  });
  await p.click('.boost-primary');
  await p.waitForSelector('.boost-error:not(:empty)');
  assert.equal((await state(p)).listing_boosts?.length||0,0);
  await p.click('.boost-primary');
  await p.locator('.boost-dialog h2:text-is("Aktibo na ang boost")').waitFor();
  assert.equal((await state(p)).listing_boosts.length,1);
  await fits(p);
});

test('Two paid listings share one slot, respect campus scope and skip suspended sellers',async t=>{
  const p=await open(t);
  await p.evaluate(()=>{
    const data=JSON.parse(sessionStorage.getItem('pasau-demo-db'))||PASAU_DEMO_DATA.tables;
    data.listing_boosts=[101,102].map(id=>({
      listing_id:id, listed_at:data.listings.find(l=>l.id===id).created_at,
      seller_id:data.listings.find(l=>l.id===id).seller_id, ends_at:Date.now()+3600000
    }));
    sessionStorage.setItem('pasau-demo-db',JSON.stringify(data));
  });
  await p.reload();
  await promotions(p).waitFor();
  await p.waitForSelector('#campus-current:text-is("UC")');
  const slot=()=>p.locator('#grid .boost-placed').getAttribute('data-id');
  const first=await slot();
  await p.evaluate(()=>{
    const later=Date.now()+60000;
    Date.now=()=>later;
    document.dispatchEvent(new Event('pasau:boost'));
  });
  assert.equal(await promotions(p).count(),1);
  assert.notEqual(await slot(),first);
  await p.click('#campus-toggle');
  await p.click('#campus-row [data-code="UB"]');
  await promotions(p).waitFor({state:'detached'});
  await p.evaluate(()=>{
    const data=JSON.parse(sessionStorage.getItem('pasau-demo-db'));
    const seller=data.listings.find(l=>l.id===101).seller_id;
    data.profiles.find(s=>s.id===seller).suspended=true;
    sessionStorage.setItem('pasau-demo-db',JSON.stringify(data));
  });
  await go(p,'index.html?campus=UC');
  await promotions(p).waitFor();
  assert.equal(await slot(),'102');
});

test('Starting a new judge demo clears mock receipts and funded placement',async t=>{
  const p=await open(t);
  await go(p,'judges.html?explore&open=102');
  await purchase(p,20);
  await go(p,'judges.html?explore');
  await p.waitForSelector('#grid .card');
  assert.equal(await promotions(p).count(),0);
  assert.equal((await state(p)).listing_boosts?.length||0,0);
});
