const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {open, origin, button, failNext} = require('./browser.cjs');
const go = (p,page) => p.goto(origin+'/'+page);
const state = p => p.evaluate(()=>JSON.parse(sessionStorage.getItem('pasau-demo-db'))||PASAU_DEMO_DATA.tables);
async function download(p, button, name) {
  const [d] = await Promise.all([p.waitForEvent('download'),button.click()]);
  assert.match(d.suggestedFilename(),name);
  return fs.readFile(await d.path(),'utf8');
}
async function fits(p) {
  assert.deepEqual(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],.deal-card,.seller-overview,.compare-table,.deal-row,.offer-line,.compare-tray:not([hidden])')]
    .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth,el.clientWidth])),[]);
}

for (const width of [390,1440]) {
  test(width+'px • Queue skips ineligible students and reopens when nobody qualifies',async t=>{
    const p=await open(t,{width});
    const {drawing,shirt,eligible}=await p.evaluate(()=>{
      const db=JSON.parse(sessionStorage.getItem('pasau-demo-db'))||PASAU_DEMO_DATA.tables;
      const drawing=db.listings.find(l=>l.title.startsWith('Engineering'));
      const shirt=db.listings.find(l=>l.title.startsWith('UC PE'));
      const waiting=db.profiles.filter(p=>![drawing.seller_id,drawing.reserved_by].includes(p.id));
      const guardian=waiting.find(p=>p.role==='guardian');
      const [paused,blocked,eligible]=waiting.filter(p=>p.role!=='guardian');
      paused.suspended=true;
      Object.assign(shirt,{status:'reserved',reserved_by:drawing.seller_id});
      const queueFor=(listing,people)=>people.map(({id},i)=>({
        listing_id:listing.id,user_id:id,created_at:new Date(Date.now()-(5-i)*60000).toISOString()
      }));
      db.queue_entries=[...queueFor(drawing,[paused,blocked,guardian,eligible]),...queueFor(shirt,[paused,blocked,guardian])];
      db.blocks.push({blocker_id:blocked.id,blocked_id:drawing.seller_id},{blocker_id:shirt.seller_id,blocked_id:blocked.id});
      sessionStorage.setItem('pasau-demo-db',JSON.stringify(db));
      return {drawing:drawing.id,shirt:shirt.id,eligible:eligible.id};
    });
    await go(p,'index.html?open='+drawing);
    await button(p,'Back out').click();
    await p.getByText('Reservation released',{exact:true}).waitFor();
    const afterBuyer=await state(p);
    assert.equal(afterBuyer.listings.find(l=>l.id===drawing).reserved_by,eligible);
    assert.deepEqual(afterBuyer.transactions.filter(t=>t.listing_id===drawing && t.status==='reserved').map(t=>t.buyer_id),[eligible]);
    await go(p,'index.html?open='+shirt);
    await button(p,'Release reservation').click();
    await p.getByText('Reservation released',{exact:true}).waitFor();
    const afterSeller=await state(p);
    const item=afterSeller.listings.find(l=>l.id===shirt);
    assert.equal(item.reserved_by,null);
    assert.equal(item.status,'active');
    await fits(p);
  });
  test(width+'px • A seller click arriving just after expiry protects the next student',async t=>{
    const p=await open(t,{width});
    const {id,next}=await p.evaluate(()=>{
      const db=JSON.parse(sessionStorage.getItem('pasau-demo-db'))||PASAU_DEMO_DATA.tables;
      const item=db.listings.find(l=>l.title.startsWith('UC PE'));
      const holder=db.listings.find(l=>l.title.startsWith('Engineering')).seller_id;
      const next=db.queue_entries.find(q=>q.listing_id===item.id).user_id;
      Object.assign(item,{status:'reserved',reserved_by:holder});
      db.transactions.push({id:699,listing_id:item.id,buyer_id:holder,seller_id:item.seller_id,
        status:'reserved',kind:item.kind,price_php:item.price_php,hold_until:new Date(Date.now()+7200000).toISOString()});
      sessionStorage.setItem('pasau-demo-db',JSON.stringify(db));
      return {id:item.id,next};
    });
    await go(p,'index.html?open='+id);
    const release=button(p,'Release reservation');
    await release.waitFor();
    // The next demo API call processes the expired hold before the seller request.
    await p.evaluate(()=>{const later=Date.now()+10800000;Date.now=()=>later;});
    await release.click();
    await p.getByText('The reservation changed. Refresh and try again.',{exact:true}).waitFor();
    const db=await state(p);
    assert.equal(db.listings.find(l=>l.id===id).reserved_by,next);
    assert.deepEqual(db.transactions.filter(t=>t.listing_id===id && t.status==='reserved').map(t=>t.buyer_id),[next]);
  });
  test(width+'px • Compare two or three across filters and open a listing',async t=>{
    const p=await open(t,{width});
    const pick=id=>p.click('#grid [data-id="'+id+'"] .pick-compare');
    await pick(101);
    assert.equal(await button(p,'Compare').isDisabled(),true);
    await pick(103);await pick(106);await pick(102);
    assert.equal(await p.locator('.pick-compare[aria-pressed=true]').count(),3);
    await p.click('.chips [data-cat=books]');
    await button(p,'Compare').click();
    await p.waitForSelector('.compare-dialog .compare-cell:has-text("Bea Flores")');
    const box=p.locator('.compare-table');
    for (const value of ['₱850','₱600','Free','Library lobby','Like new','Verified','vouches']) assert.ok((await box.textContent()).includes(value),value);
    await fits(p);
    await box.getByText('Remove',{exact:true}).last().click();
    assert.equal(await p.locator('.compare-product').count(),2);
    await p.locator('.compare-product button').first().click();
    await p.waitForSelector('dialog[open] .seller-card');
    await p.keyboard.press('Escape');
    await p.click('.compare-tray .linkish');
    assert.equal(await p.locator('.compare-tray').isVisible(),false);
  });
  test(width+'px • Buyer sends, retries and withdraws an offer, accepts a counter and sees the timer',async t=>{
    const p=await open(t,{width});
    await p.click('#grid .open:text("Anatomy")');
    await p.click('.offer-form summary');
    await p.fill('.offer-form input','850');
    await button(p,'Send offer').click();
    await p.waitForSelector('.offer-form :text("Enter whole pesos")');
    await p.fill('.offer-form input','700');
    await failNext(p,'rpc/negotiate');
    await button(p,'Send offer').click();
    await p.waitForSelector('.offer-form .deal-feedback:not(:empty)');
    await button(p,'Send offer').click();
    await button(p,'Withdraw offer').click();
    await p.waitForSelector('.buyer-offers :text("withdrawn")');
    await go(p,'profile.html#deals');
    await p.locator('.deal-card:has-text("Criminology")').getByText('Accept',{exact:true}).click();
    await p.waitForSelector('.hold-clock');
    assert.match(await p.locator('.hold-clock').innerText(),/Hold ends in \d+:\d\d:\d\d/);
    assert.ok((await state(p)).transactions.some(t=>t.price_php===260 && t.status==='reserved'));
    await fits(p);
    await p.locator('.deal-card:has(.hold-clock) a.pill').click();
    await p.waitForSelector('.deal-summary:has-text("₱260")');
    await button(p,'Back out').click();
    await button(p,'Reserve').waitFor();
  });
  test(width+'px • Seller stats, availability check, counter, decline and pending swap',async t=>{
    const p=await open(t,{width});
    await p.evaluate(async()=>{
      const old = new Date(Date.now()-16*86400000).toISOString();
      await UC.db.from('listings').update({bumped_at:old}).eq('id',102);
    });
    await go(p,'profile.html#listings');
    await p.waitForSelector('.seller-metrics');
    assert.match(await p.locator('.seller-top').innerText(),/₱400/);
    assert.equal(await p.locator('.seller-metrics strong').nth(2).innerText(),'2');
    await fits(p);
    await button(p,'Still available').click();
    await p.waitForSelector('.performance :text("Availability confirmed")');
    await p.click('.performance a');
    await p.click('.seller-offers .offer-form summary');
    await p.fill('.seller-offers input','190');
    await button(p,'Send counteroffer').click();
    await p.waitForSelector('.offer-line :text("Waiting for buyer")');
    await fits(p);
    await button(p,'Decline').click();
    await p.waitForSelector('.seller-offers :text("declined")');
    assert.equal((await state(p)).offers.find(o=>o.id===701).counter_php,190);
    await go(p,'index.html?open=107');
    await p.waitForSelector('#swap-pick option[value="102"]',{state:'attached'});
    await p.selectOption('#swap-pick','102');
    await button(p,'Send swap offer').click();
    await go(p,'profile.html#deals');
    await p.waitForSelector('.deal-card:has-text("Laptop Backpack"):has-text("UC PE Shirt")');
  });
  test(width+'px • Calendar export, quick updates in chat and receipt download omit the private code',async t=>{
    const p=await open(t,{width});
    await go(p,'profile.html#deals');
    const ics=await download(p,button(p,'Add to calendar'),/\.ics$/);
    const start=(await state(p)).meetups[0].meet_at;
    assert.ok(ics.includes('DTSTART:'+new Date(start).toISOString().replace(/[-:]/g,'').replace('.000','')));
    assert.match(ics,/LOCATION:Guard house/);
    assert.doesNotMatch(ics,/482913/);
    for (const label of ['On my way','I’m here','Running late']) {
      await button(p,label).click();
      await p.waitForSelector('.meet-tools .deal-feedback:has-text("'+label+'")');
    }
    await go(p,'messages.html?c=502');
    await p.waitForSelector('.thread :text("Running late")');
    await go(p,'profile.html#history');
    const receipt=await download(p,button(p,'Download receipt').first(),/\.txt$/);
    assert.match(receipt,/PasaU.*#602/);
    assert.match(receipt,/₱400/);
    assert.doesNotMatch(receipt,/482913/);
    assert.equal(await p.locator('.p-item:has-text("Meetup set") .deal-receipt').count(),0);
  });
}
test('Compare and deals fit compact phones through desktop with large text',async t=>{
  const p=await open(t,{width:390});
  for(const page of ['index.html','profile.html#listings','profile.html#deals','index.html?open=104']){
    await go(p,page);
    if(page==='index.html'){
      for(const id of [101,103,106]) await p.click('#grid .card[data-id="'+id+'"] .pick-compare');
      await button(p,'Compare').click(); await p.waitForSelector('.compare-cell strong');
    }else await p.waitForSelector('.seller-metrics,.meet-tools');
    for (const size of ['','xl']) {
      await p.evaluate(size=>{document.documentElement.dataset.text=size;},size);
      for(const width of [320,360,390,430,768,1024,1440]) {
        await p.setViewportSize({width,height:844});
        await fits(p);
      }
    }
  }
});

for (const width of [390,1440]) {
  test(width+'px • Seller accepts a price offer and confirms a demo handover at the negotiated amount',async t=>{
    const p=await open(t,{width});
    await go(p,'profile.html#deals');
    await p.locator('.deal-card:has-text("UC PE Shirt"):has-text("₱180")').getByText('Accept',{exact:true}).click();
    await p.waitForSelector('.hold-clock');
    const data=await state(p), tx=data.transactions.find(t=>t.listing_id===102);
    assert.equal(tx.price_php,180);
    assert.equal(data.offers.find(o=>o.id===702).status,'declined');
    // The buyer is another student. Simulate their accepted meetup in this private tab.
    await p.evaluate(tx=>{
      const data=JSON.parse(sessionStorage.getItem('pasau-demo-db'));
      Object.assign(data.transactions.find(t=>t.id===tx.id),{status:'meetup',hold_until:null});
      data.meetups.push({id:1202,listing_id:102,buyer_id:tx.buyer_id,seller_id:tx.seller_id,
        spot:'Gym lobby',meet_at:new Date(Date.now()+3600000).toISOString(),status:'accepted',proposed_by:tx.buyer_id});
      data.meetup_codes.push({meetup_id:1202,code:'983450'});
      sessionStorage.setItem('pasau-demo-db',JSON.stringify(data));
    },tx);
    await go(p,'index.html?open=102&focus=meetup');
    await p.fill('#m-code','000000');
    await button(p,'Confirm handover').click();
    await p.waitForSelector('dialog[open] :text("does not match")');
    await p.fill('#m-code','983450');
    await button(p,'Confirm handover').click();
    await p.waitForSelector('dialog[open]',{state:'hidden'});
    await go(p,'profile.html#listings');
    await p.waitForSelector('.seller-top:has-text("₱580")');
    await go(p,'profile.html#history');
    const receipt=await download(p,p.locator('.p-item:has-text("UC PE Shirt") .deal-receipt'),/\.txt$/);
    assert.match(receipt,/₱180/);
    assert.doesNotMatch(receipt,/983450/);
  });
}
