const { test } = require('node:test');
const assert = require('node:assert/strict');
const { open, origin, sample, button, failNext, rows } = require('./browser.cjs');

async function campusOnly(p) {
  await p.waitForSelector('#campus-current:text-is("UC")');
  await p.click('#campus-toggle');
  await p.check('#campus-row input');
  await p.waitForSelector('#active-filters :has-text("UC only")');
}
async function bell(p) {
  await p.click('#nav-bell');
  await p.waitForSelector('dialog[open] .notes li[role=button]');
}
test('Campus-only scope persists, filters shop and swaps, and resets on All campuses', async t => {
  const p = await open(t, { width: 390 });
  await campusOnly(p);
  for (const reload of [false, true]) {
    if (reload) await p.reload();
    await p.waitForSelector('#grid .card[data-campus=UC]');
    assert.equal(await p.locator('#grid .card:not([data-campus=UC]):visible, #spotlight .card:not([data-campus=UC]):visible').count(), 0);
    assert.equal(await p.locator('.campus-head.others:visible').count(), 0);
  }
  await p.click('#campus-toggle');
  await p.click('#campus-row [data-code=""]');
  await p.waitForSelector('#grid [data-campus=UB]:visible');
  assert.equal(await p.evaluate(() => UC.onlyCampus), false);
});

test('Empty search passes campus, words, category and budget to PasaMatch without posting', async t => {
  const p = await open(t);
  await p.waitForSelector('#campus-current:text-is("UC")');
  await p.click('.chips [data-cat=books]');
  await p.fill('#q','Organic chemistry');
  await p.click('.filters .more');
  await p.fill('#f-max','550');
  await p.click('#empty .ask-match');
  await p.waitForSelector('#um-form[aria-busy=false] #um-need');
  const request = new URL(p.url()).searchParams;
  assert.equal(request.get('need'),'Organic chemistry');
  assert.equal(request.get('cat'),'books');
  assert.equal(request.get('max'),'550');
  assert.equal(await p.inputValue('#um-need'), 'Organic chemistry');
  assert.equal(await p.inputValue('#um-cat'), 'books');
  assert.equal(await p.inputValue('#um-max'), '550');
  assert.match(await p.inputValue('#um-school'), /Cordilleras/);
  assert.equal(await p.evaluate(() => JSON.parse(sessionStorage.getItem('pasau-demo-db') || 'null')?.wanted_posts.some(w=>w.title==='Organic chemistry') || false), false);
});

test('Save, pause, restore, reactivate and remove a complete search on a phone', async t => {
  const p = await open(t,{ width: 360 });
  await campusOnly(p);
  await p.fill('#q','anatomy');
  await p.click('[data-cat=books]');
  await p.click('.filters .more');
  await p.fill('#f-max','900');
  await p.selectOption('#f-sort','price-asc');
  await p.click('.save-query');
  await p.click('.search-current button:enabled');
  await p.waitForSelector('.search-entry');
  await button(p,'Pause alerts').click();
  await p.waitForSelector('.search-entry:has-text("Paused")');
  await p.reload();
  await p.waitForSelector('#grid .open');
  await p.click('#menu-btn');
  await p.click('[data-searches]');
  await button(p,'Turn on alerts').click();
  await p.waitForSelector('.search-entry .verified');
  await p.click('.search-run');
  assert.equal(await p.inputValue('#f-sort'),'price-asc');
  assert.equal(await p.inputValue('#f-max'),'900');
  assert.equal(await p.inputValue('#q'),'anatomy');
  assert.equal(await p.getAttribute('[data-cat=books]','aria-pressed'),'true');
  assert.equal(await p.innerText('#campus-count'),'1');
  await p.click('.save-query');
  await button(p,'Remove').click();
  await p.waitForSelector('.search-list:has-text("No saved searches")');
});

test('New matches and price drops reach the notification list and open the correct listing', async t => {
  const p = await open(t);
  await p.fill('#q','physics');
  await p.click('.save-query');
  await p.click('.search-current button:enabled');
  await p.waitForSelector('.search-entry');
  await p.keyboard.press('Escape');
  await p.evaluate(async () => {
    const example = UC.listings[101];
    await UC.db.from('listings').insert({ seller_id:example.seller_id, title:'Physics module', school:example.school,
      category:'books', price_php:390, condition:'Used', kind:'sell', pickup_spot:'Library' });
    await UC.db.from('listings').update({price_php:450}).eq('id',103);
  });
  await bell(p);
  await p.waitForSelector('.notes li:has-text("New search match")');
  await p.click('.notes li:has-text("Price drop")');
  await p.waitForSelector('dialog[open] h2:has-text("Calculator")');
  await p.waitForSelector('.bigprice:has-text("450")');
  await p.keyboard.press('Escape');
  await bell(p);
  await p.click('.notes li:has-text("New search match")');
  await p.waitForSelector('dialog[open] h2:has-text("Physics module")');
});

test('Completed sales, recommendations and recent items use the selected seller and real listing IDs', async t => {
  const p = await open(t,{width:390});
  await p.click('#grid .open:has-text("Anatomy")');
  await p.waitForSelector('.seller-card:has-text("1 completed deal")');
  assert.match(await p.innerText('.seller-card'),/Verified.*vouch/s);
  assert.equal(await p.locator('.similar .spot-card:has-text("Anatomy")').count(),0);
  await p.click('.similar .spot-card:has-text("Nursing Fundamentals") button');
  await p.waitForSelector('dialog[open] h2:has-text("Nursing Fundamentals")');
  await p.keyboard.press('Escape');
  await p.reload();
  await p.waitForSelector('#recent-items .spot-card');
  const titles = await p.locator('#recent-items-row .spot-card b').allTextContents();
  assert.equal(titles.length,2);
  assert.match(titles[0],/Nursing Fundamentals/);
  await p.click('#recent-items .spot-card:has-text("Anatomy") button');
  await p.click('.seller-card a');
  await p.waitForSelector('.p-stats:has-text("1 completed deal")');
  await p.goto(origin + '/index.html');
  await p.click('#clear-history');
  await p.reload();
  await p.waitForSelector('#grid .open');
  assert.equal(await p.locator('#recent-items:visible').count(),0);
});

test('Sharing opens a clean link in a fresh demo tab with a clipboard fallback', async t => {
  const p = await open(t);
  await p.evaluate(() => {
    Object.defineProperty(navigator,'share',{configurable:true,value: async data => { window.shareData=data; }});
    Object.defineProperty(navigator,'clipboard',{value:{writeText: async text=> { window.copied=text; }}});
  });
  await p.click('#grid .open:has-text("Anatomy")');
  await p.click('.share-listing');
  const url = await p.evaluate(()=>window.shareData.url);
  assert.equal(new URL(url).pathname, '/judges.html');
  assert.deepEqual([...new URL(url).searchParams], [['explore',''], ['open','101']]);
  await p.evaluate(()=>Object.defineProperty(navigator,'share',{value:undefined}));
  await p.click('.share-listing');
  assert.equal(await p.evaluate(()=>window.copied),url);
  await p.evaluate(()=>sessionStorage.clear());
  await p.goto(url);
  await p.waitForSelector('dialog[open] h2:has-text("Anatomy")');
});

test('Draft restores photos and fields after reload and finishes a partial listing without duplication', async t => {
  const p = await open(t);
  await p.click('.nav-sell');
  await p.fill('#s-title','Test book');
  await p.fill('#s-desc','A few highlights.');
  await p.fill('#s-price','450');
  await p.selectOption('#s-cat','books');
  await p.selectOption('#s-cond','Used');
  await p.setInputFiles('#s-photos', sample);
  await p.waitForSelector('.draft-bar:has-text("Draft saved")');
  await p.reload();
  await p.click('.nav-sell');
  await p.waitForSelector('.draft-bar:has-text("Draft restored")');
  assert.equal(await p.inputValue('#s-desc'),'A few highlights.');
  assert.equal(await p.inputValue('#s-cat'),'books');
  assert.equal(await p.locator('.thumbs img').count(),1);
  await failNext(p, '/rest/v1/listing_photos');
  await button(p,'Post listing').click();
  await p.waitForSelector('dialog .note.err:has-text("Retry here")');
  await p.reload();
  await p.click('.nav-sell');
  await button(p,'Finish listing').click();
  await p.waitForSelector('#grid .card:has-text("Test book") img');
  const posted = await rows(p);
  assert.equal(posted.length,1);
  assert.equal(posted[0].listing_photos.length,1);
  await p.click('.nav-sell');
  await p.waitForSelector('#s-title');
  assert.equal(await p.inputValue('#s-title'),'');
  assert.equal(await p.locator('.thumbs img').count(),0);
});

test('Swap draft can be resumed after closing the sheet and discarded explicitly', async t => {
  const p = await open(t);
  await p.click('.nav-sell');
  await p.click('.seg button:text-is("Swap")');
  await p.fill('#s-swap','Notebook');
  await p.keyboard.press('Escape');
  await p.click('.nav-sell');
  await p.waitForSelector('#s-swap:visible');
  assert.equal(await p.inputValue('#s-swap'),'Notebook');
  await button(p,'Discard draft').click();
  await button(p,'Confirm discard').click();
  await p.waitForSelector('#s-title',{state:'hidden'});
  await p.click('.nav-sell');
  await p.waitForSelector('#s-price:visible');
  assert.equal(await p.inputValue('#s-swap'),'');
});

test('Profile links open saved searches and notification opt-outs persist across navigation', async t => {
  const p = await open(t, { width: 390 });
  await p.goto(origin + '/profile.html#saved');
  await p.click('#panel a[href="index.html?searches=1"]');
  await p.waitForSelector('dialog[open] .search-list:has-text("No saved searches")');
  await p.click('dialog[open] a[href="profile.html#settings"]');
  await p.uncheck('#nf-price_drops');
  await p.waitForSelector('.p-form .note:has-text("Saved")');
  await p.reload();
  await p.waitForSelector('#nf-price_drops');
  assert.equal(await p.isChecked('#nf-price_drops'), false);
  assert.equal(await p.isChecked('#nf-saved'), true);
  await p.goto(origin + '/index.html');
  await p.waitForSelector('#grid .open');
  await p.evaluate(async () => UC.db.from('listings').update({price_php:399}).eq('id',103));
  await bell(p);
  assert.equal(await p.locator('.notes li:has-text("Price drop")').count(), 0);
});

test('Unavailable search service offers retry without losing the query, then saves once', async t => {
  const p = await open(t, { width: 320 });
  await p.fill('#q','Calculus');
  await p.click('.save-query');
  await failNext(p, '/rest/v1/saved_searches');
  await p.click('.search-current button:enabled');
  await p.waitForSelector('dialog[open] [role=status]:has-text("Couldn’t save")');
  await p.click('.search-current button:enabled');
  await p.waitForSelector('.search-entry:has-text("Calculus")');
  await p.keyboard.press('Escape');
  await p.click('.save-query');
  await p.waitForSelector('.search-entry');
  assert.equal(await p.locator('.search-current:visible').count(),0);
  assert.equal(await p.locator('.search-entry').count(),1);
});

test('Share falls back to a selectable link when the browser cannot copy', async t => {
  const p = await open(t);
  await p.evaluate(() => {
    Object.defineProperty(navigator,'share',{value:undefined});
    Object.defineProperty(navigator,'clipboard',{value:undefined});
  });
  await p.click('#grid .open:has-text("Calculator")');
  await p.click('.share-listing');
  const link = p.getByLabel('Listing link');
  assert.equal(new URL(await link.inputValue()).searchParams.get('open'),'103');
  assert.equal(await link.evaluate(e => e.selectionEnd === e.value.length),true);
});
