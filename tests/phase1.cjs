const { test } = require('node:test');
const assert = require('node:assert/strict');
const { open, origin, sample, button, failNext, rows } = require('./browser.cjs');

test('Whole pesos, failed upload, photo link retry and reload produce one listing', async t => {
  const p = await open(t);
  await p.click('.nav-sell');
  await p.setInputFiles('#s-photos', sample);
  await p.fill('#s-title', 'Test book');
  await p.selectOption('#s-cat', 'books');
  await p.selectOption('#s-cond', 'Used');
  const submit = () => button(p, 'Post listing').click();
  await p.fill('#s-price', '299.95');
  await submit();
  await p.waitForSelector('dialog .note.err:text("whole pesos")');
  await p.fill('#s-price', '299');
  await p.fill('#s-retail', '310.5');
  await submit();
  await p.waitForSelector('dialog .note.err:text("original price")');
  await p.fill('#s-retail', '310');
  await failNext(p, '/storage/v1/object/');
  await submit();
  await p.waitForSelector('dialog .note.err:text("Test failure")');
  assert.equal((await rows(p)).length, 0);
  await failNext(p, '/rest/v1/listing_photos');
  await submit();
  await p.waitForSelector('dialog .note.err:text("Retry here")');
  await submit();
  await p.waitForSelector('#grid .open:text("Test book")');
  await p.reload();
  await p.waitForSelector('#grid .open:text("Test book")');
  const saved = await rows(p);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].price_php, 299);
  assert.equal(saved[0].listing_photos.length, 1);
  assert.match(await p.locator('#grid .card').filter({ hasText: 'Test book' }).locator('img').getAttribute('src'), /^data:image/);
});

test('Cancel edit retains the photo, saving a replacement swaps it once', async t => {
  const p = await open(t);
  async function edit() {
    await p.click('#grid .open:text("UC PE Shirt")');
    await button(p, 'Edit').click();
    await p.waitForSelector('.kept img');
  }
  await edit();
  const original = await p.locator('.kept img').getAttribute('src');
  await button(p, 'Remove this photo').click();
  await p.keyboard.press('Escape');
  await p.reload();
  await edit();
  assert.equal(await p.locator('.kept img').getAttribute('src'), original);
  await button(p, 'Remove this photo').click();
  await button(p, 'Save changes').click();
  await p.waitForSelector('dialog .note.err:text("at least one photo")');
  await p.setInputFiles('#s-photos', sample);
  await button(p, 'Save changes').click();
  await p.waitForSelector('#s-title', { state: 'hidden' });
  await p.reload();
  await edit();
  assert.equal(await p.locator('.kept img').count(), 1);
  assert.notEqual(await p.locator('.kept img').getAttribute('src'), original);
});

test('Campus sorting, course reset and invalid price filters', async t => {
  const p = await open(t);
  await p.waitForSelector('#campus-current:text-is("UC")');
  for (const direction of ['asc', 'desc']) {
    await p.selectOption('#f-sort', 'price-' + direction);
    const prices = await p.locator('#grid [data-campus=UC]').evaluateAll(cs => cs.map(c => Number(c.dataset.price)));
    assert.equal(prices.length, 6);
    assert.deepEqual(prices, prices.slice().sort((a,b) => direction === 'asc' ? a-b : b-a));
  }
  await p.click('.filters .more');
  await p.fill('#f-max', '99.5');
  await p.waitForSelector('#f-warning:text("whole pesos")');
  await p.fill('#f-max', '200');
  await p.fill('#f-min', '900');
  await p.waitForSelector('#f-warning:text("cannot exceed")');
  await p.click('.filters .reset');
  await p.selectOption('#f-course', 'AB Communication');
  await p.click('#campus-toggle');
  await p.click('[data-code=UB]');
  assert.equal(await p.inputValue('#f-course'), '');
  assert.equal(await p.locator('.afchip').count(), 0);
  assert.ok(await p.locator('#grid .card:visible').count());
});

test('Detail hearts update Saved and every copy of a free listing', async t => {
  const p = await open(t);
  await p.click('#chip-saved');
  await p.click('#grid .open:text("Calculator")');
  await p.click('.sheet-heart');
  await p.waitForSelector('.sheet-heart[aria-pressed=false]');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('#grid .card:visible').count(), 1);
  await p.click('button[data-cat=all]');
  await p.click('#grid .open:text("Nursing")');
  await p.click('.sheet-heart');
  await p.waitForSelector('.sheet-heart[aria-pressed=true]');
  assert.equal(await p.locator('.card .heart[aria-label*="Nursing"][aria-pressed=true]').count(), 2);
});

test('Guest outage offers retry, then genuine empty state. Posting stays paused', async t => {
  const p = await open(t, { guest: true, width: 360 });
  await p.waitForSelector('#catalog-status button');
  assert.equal(await p.locator('.card,.hcard,[data-sell]:visible').count(), 0);
  await p.click('#catalog-status button');
  await p.waitForSelector('#empty:has-text("No listings yet")');
  assert.equal(await p.locator('#catalog-status:visible').count(), 0);
  await p.goto(origin + '/unimatch.html');
  assert.equal(await p.locator('#um-post:visible').count(), 0);
  assert.match(await p.innerText('#um-form-h'), /paused/);
});

for (const full of [true, false]) {
  test((full ? 'Messages page' : 'Chat dock') + ' retains a failed draft and sends it on retry', async t => {
    const p = await open(t);
    if (full) await p.goto(origin + '/messages.html?c=501');
    else {
      await p.click('#grid .open:text("Anatomy")');
      await button(p, 'Message seller').click();
    }
    const input = p.locator(full ? '#chat-text' : '#dock-input');
    const submit = p.locator(full ? '.composer [type=submit]' : '.dock-send');
    await input.fill('How about tomorrow afternoon?');
    await failNext(p, '/rest/v1/messages');
    await submit.click();
    await p.getByText(/Couldn’t send/).first().waitFor();
    assert.equal(await input.inputValue(), 'How about tomorrow afternoon?');
    await submit.click();
    await p.getByText('How about tomorrow afternoon?', { exact: true }).first().waitFor();
    assert.equal(await input.inputValue(), '');
  });
}

test('Demo matching respects terms, budget, campus and category', async t => {
  const p = await open(t);
  await p.goto(origin + '/unimatch.html');
  await p.waitForSelector('#um-mine:not([hidden])');
  const request = async max => {
    await p.fill('#um-need', 'Scientific calculator');
    await p.fill('#um-max', max);
    await p.click('#um-post');
  };
  await request('650.75');
  await p.waitForSelector('#um-note:text("whole pesos")');
  await request('650');
  await p.waitForSelector('#um-results:has-text("Casio")');
  assert.doesNotMatch(await p.innerText('#um-results'), /Anatomy|Reviewer/);
  for (const filter of ['budget', 'campus', 'category']) {
    if (filter === 'campus') await p.selectOption('#um-school', { label: 'University of Baguio (UB)' });
    if (filter === 'category') {
      await p.selectOption('#um-school', '');
      await p.selectOption('#um-cat', 'books');
    }
    const count = await p.locator('#um-mine .um-post').count();
    await request(filter === 'budget' ? '599' : '650');
    await p.waitForFunction(n => document.querySelectorAll('#um-mine .um-post').length > n, count);
    await p.waitForSelector('#um-results:has-text("Nothing listed yet")');
  }
});

test('Demo proposal persists in the listing and chat. Cancellation updates both', async t => {
  const p = await open(t);
  await p.click('#grid .open:text("Anatomy")');
  await button(p, 'Reserve').click();
  const min = await p.getAttribute('#m-at', 'min');
  await p.fill('#m-at', new Date(Date.parse(min + 'Z') + 86400000).toISOString().slice(0,16));
  await button(p, 'Propose meetup').click();
  await p.waitForSelector('dialog[open] :text("Waiting for a reply")');
  await p.goto(origin + '/messages.html?c=501');
  await p.waitForSelector('.thread :text("Meetup proposed")');
  await p.waitForSelector('.thread :text("Waiting for a reply")');
  await button(p, 'Cancel this meetup').click();
  await p.waitForSelector('.thread :text("Cancelled or replaced")');
  await p.goto(origin + '/index.html?open=101');
  await button(p, 'Propose meetup').waitFor();
});

test('Profile actions fit with enlarged text on small screens', async t => {
  const p = await open(t, { width: 320 });
  await p.goto(origin + '/profile.html#listings');
  await p.waitForSelector('.p-status');
  await p.evaluate(() => { document.documentElement.dataset.text = 'xl'; });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320);
});

test('Phone widths, banner contrast and accessible control names', async t => {
  for (const guest of [true, false]) {
    const p = await open(t, { guest, width: 360 });
    for (const size of ['xl', '']) {
      await p.evaluate(s => {
        if (s) document.documentElement.dataset.text = s;
        else document.documentElement.removeAttribute('data-text');
      }, size);
      for (const width of [320, 360, 375, 390, 481, 861, 412]) {
        await p.setViewportSize({ width, height: 844 });
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
      }
    }
    await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const problems = await p.evaluate(async () => (await axe.run({ runOnly: {
      type: 'rule', values: ['color-contrast', 'label-content-name-mismatch']
    } })).violations.map(v => [v.id, v.nodes.map(n => n.target)]));
    assert.deepEqual(problems, []);
  }
});

test('Marketplace search, campus keyboard controls and filtered counts stay in sync', async t => {
  const p = await open(t, { width: 390 });
  await p.waitForSelector('#campus-current:text-is("UC")');
  await p.click('#campus-toggle');
  await p.keyboard.press('Home');
  await p.keyboard.press('Enter');
  assert.equal(await p.innerText('#campus-current'), 'All campuses');
  assert.equal(await p.getAttribute('#campus-toggle', 'aria-expanded'), 'false');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'campus-toggle');
  await p.click('#campus-toggle');
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Escape');
  assert.equal(await p.innerText('#campus-current'), 'All campuses');
  await p.fill('#q', 'anatomy');
  await p.press('#q', 'Enter');
  await p.waitForSelector('#grid .open:text("Anatomy")');
  assert.equal(await p.innerText('#campus-count'), '1');
  await p.click('.chips [data-cat="uniforms"]');
  assert.equal(await p.innerText('#campus-count'), '0');
  await p.click('#active-filters .afclear');
  assert.equal(Number(await p.innerText('#campus-count')), await p.locator('#grid .card:visible').count());
});

test('Phone shortcuts open Sell, Chats and Saved and preserve chat focus on resize', async t => {
  const p = await open(t, { width: 390 });
  await p.click('.mobile-nav .sell-link');
  await p.waitForSelector('#s-title');
  await p.keyboard.press('Escape');
  await p.click('.mobile-nav .dock-btn');
  await p.waitForSelector('#dock-panel[aria-modal=true]');
  await p.click('[aria-label="Close chats"]');
  assert.equal(await p.locator('.mobile-nav .dock-btn:focus').count(), 1);
  await p.setViewportSize({ width: 1366, height: 844 });
  await p.waitForSelector('body > .dock-btn');
  assert.equal(await p.locator('.mobile-nav:visible').count(), 0);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForSelector('.mobile-nav .dock-btn');
  await p.click('.mobile-nav a[href="profile.html#saved"]');
  await p.waitForSelector('#tab-saved[aria-selected=true]');
  await p.click('#tab-listings');
  assert.equal(await p.innerText('.mobile-nav [aria-current=page]'), 'Profile');
});

test('Paused marketplace hides Sell and keeps the campus switcher and notice usable', async t => {
  const p = await open(t, { guest: true, width: 360 });
  assert.equal(await p.locator('.mobile-nav .sell-link').count(), 0);
  await p.click('.lock-bar summary');
  assert.match(await p.innerText('.lock-bar p'), /message sellers/);
  await p.click('#campus-toggle');
  await p.click('[data-code=UPB]');
  assert.equal(await p.innerText('#campus-current'), 'UP Baguio');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
  await p.click('.mobile-nav a[href="unimatch.html"]');
  await p.waitForSelector('#um-form-h:text("paused")');
  assert.equal(await p.locator('#um-post:visible').count(), 0);
});

test('Rapid search changes show the last result with animation enabled', async t => {
  const p = await open(t, { width: 390 });
  await p.waitForSelector('#campus-current:text-is("UC")');
  await p.evaluate(() => {
    document.documentElement.dataset.motion = 'full';
    const q = document.getElementById('q');
    for (const term of ['ana', 'anatomy', 'calculator']) {
      q.value = term;
      q.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await p.waitForFunction(() => !document.activeViewTransition && document.getElementById('campus-count').textContent === '1');
  assert.match(await p.innerText('#grid .card:visible .open'), /Calculator/);
});
