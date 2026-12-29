const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {open,origin,button,failNext,sample}=require('./browser.cjs');
const go=(p,where)=>p.goto(origin+'/'+where);
async function fits(p) {
  assert.deepEqual(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.trust-dialog[open],.trust-stack,.seller-record,.trust-row,.trust-case,.trust-field')]
    .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.clientWidth,el.scrollWidth])),[]);
}
async function past(p) {
  await p.evaluate(()=>{
    const t=JSON.parse(sessionStorage.getItem('pasau-demo-db'))||PASAU_DEMO_DATA.tables;
    t.meetups[0].meet_at=new Date(Date.now()-60000).toISOString();
    sessionStorage.setItem('pasau-demo-db',JSON.stringify(t));
  });
  await go(p,'profile.html?test=past#deals');
}

for (const width of [390,1440]) {
  test(width+'px • Report, evidence, duplicate prevention, moderator review and status',async t=>{
    const p=await open(t,{width});
    await go(p,'profile.html#deals');
    await button(p,'Report a problem').first().click();
    assert.equal(await p.locator('#r-reason option:has-text("No-show")').count(),0);
    assert.equal(await p.inputValue('#r-reason'),'Deal dispute');
    await button(p,'Close').click();
    await past(p);
    await button(p,'Report a no-show').click();
    assert.equal(await p.inputValue('#r-reason'),'No-show at meetup');
    await p.fill('#r-details','Waited at the gate.');
    await p.setInputFiles('#report-image',{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
    await button(p,'Send report').click();
    await p.waitForSelector('.trust-note:has-text("could not be opened")');
    await p.setInputFiles('#report-image',sample);
    await fits(p);
    await button(p,'Send report').click();
    await p.getByRole('link',{name:'My reports'}).click();
    await p.waitForSelector('.trust-case:has-text("Waited at the gate")');
    assert.equal(await p.locator('.trust-dialog[open]').count(),0);
    assert.equal(await p.locator('.trust-state').count(),1);
    await p.click('#tab-deals');
    await button(p,'Report a no-show').click();
    await button(p,'Send report').click();
    await p.waitForSelector('.trust-note:has-text("already reported")');
    await go(p,'admin.html');
    await p.click('#tab-reports');
    const card=p.locator('.trust-case:has-text("Waited at the gate")');
    await button(card,'View evidence').click();
    await card.locator('img:visible').waitFor();
    await fits(p);
    await button(card,'Start review').click();
    await card.locator('.reviewing').waitFor();
    await button(card,'Resolve').click();
    await card.waitFor({state:'hidden'});
    await button(p,'Closed').click();
    await card.locator('.resolved').waitFor();
    await go(p,'profile.html#safety');
    await card.locator('.resolved').waitFor();
    await button(card,'View evidence').click();
    await card.locator('img:visible').waitFor();
    await fits(p);
  });
  test(width+'px • Listing reports and seller verification explainers',async t=>{
    const p=await open(t,{width});
    await p.click('#grid .open:has-text("Anatomy")');
    await p.click('.seller-card .trust-badge');
    await p.getByText(/team reviewed this student/).waitFor();
    await p.keyboard.press('Escape');
    await button(p,'Report this listing or seller').click();
    await button(p,'Send report').click();
    await p.waitForSelector('.trust-note:has-text("Choose a reason")');
    await p.selectOption('#r-reason','Offensive content');
    await failNext(p,'rpc/file_report');
    await button(p,'Send report').click();
    await p.waitForSelector('.trust-note:not(:empty)');
    assert.equal(await p.inputValue('#r-reason'),'Offensive content');
    await button(p,'Send report').click();
    await button(p,'Done').click();
    await p.click('.seller-card a');
    await p.waitForSelector('.seller-record strong');
    assert.equal(await p.locator('.seller-record strong').first().innerText(),'Gathering data');
    await p.click('.seller-record summary');
    await fits(p);
    await go(p,'profile.html#settings');
    await p.click('.p-head .trust-badge');
    await p.getByText(/This student confirmed/).waitFor();
  });
  test(width+'px • Admin validates a pickup and it becomes the campus listing choice',async t=>{
    const p=await open(t,{width});
    await go(p,'admin.html');
    await p.click('#tab-spots');
    await p.getByPlaceholder('Building and public meeting point').fill('North entrance');
    await p.getByPlaceholder('How and when did you verify this spot?').fill('In-person demo check');
    await button(p,'Publish pickup spot').click();
    await p.waitForSelector('.trust-note:has-text("confirm it")');
    await p.check('.trust-check input');
    await button(p,'Publish pickup spot').click();
    await p.waitForSelector('.trust-note:has-text("published")');
    await fits(p);
    await p.selectOption('.trust-field select',{index:1});
    await p.getByText(/No checked locations yet/).waitFor();
    await go(p,'index.html');
    await p.click(width===390?'.mobile-nav .sell-link':'.nav-sell');
    await p.waitForSelector('#s-spot:has(option:has-text("Checked"))');
    assert.equal(await p.inputValue('#s-spot'),'North entrance');
    assert.equal(await p.locator('#s-spot option').count(),1);
  });
  test(width+'px • Private data download, cancel deletion, failed request and demo-only deletion',async t=>{
    const p=await open(t,{width});
    await go(p,'profile.html#safety');
    const [file]=await Promise.all([p.waitForEvent('download'),button(p,'Download my data').click()]);
    assert.equal(file.suggestedFilename(),'PasaU-data.json');
    const data=JSON.parse(await fs.readFile(await file.path(),'utf8'));
    assert.equal(data.profile.full_name,'Andrea Santos');
    assert.ok(data.messages.every(m=>m.sender_id===data.profile.id));
    assert.ok(data.listings.every(l=>l.seller_id===data.profile.id));
    assert.deepEqual(data.reports,[]);
    assert.ok(!data.meetup_codes);
    await button(p,'Delete account').click();
    const remove=button(p,'Permanently delete');
    assert.ok(await remove.isDisabled());
    await p.fill('.trust-dialog input','delete');
    assert.ok(await remove.isDisabled());
    await button(p,'Keep account').click();
    await button(p,'Delete account').click();
    await p.fill('.trust-dialog input','DELETE');
    await fits(p);
    await failNext(p,'functions/v1/delete-account');
    await remove.click();
    await p.waitForSelector('.trust-dialog .trust-note:not(:empty)');
    assert.ok(await p.evaluate(()=>!!sessionStorage.getItem('pasau-demo')));
    await remove.click();
    await p.waitForSelector('.trust-reset');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('pasau-demo')),null);
  });
}
for (const width of [320,768]) test(width+'px • Safety, case review and deal reports fit',async t=>{
  const p=await open(t,{width});
  await go(p,'profile.html#safety');await p.waitForSelector('.account-tools');await fits(p);
  await past(p);await button(p,'Report a no-show').click();await fits(p);
  await go(p,'admin.html');await p.click('#tab-reports');await p.waitForSelector('.trust-case');await fits(p);
});

test('Changing school removes the old badge and manual review checks the new campus',async t=>{
  const p=await open(t,{width:390});
  await go(p,'profile.html#settings');
  await p.selectOption('#e-school','University of Baguio (UB)');
  p.once('dialog',d=>d.accept());
  await button(p,'Save profile').click();
  await p.fill('#vr-email','someone@slu.edu.ph');
  await button(p,'Request verification').click();
  await p.getByText(/Use a school email that matches/).waitFor();
  await p.fill('#vr-email','someone@ubaguio.edu');
  await button(p,'Request verification').click();
  await p.getByText(/team will review it/).waitFor();
  assert.equal(await p.locator('.p-head .trust-badge').count(),0);
  await go(p,'admin.html');await p.click('#tab-verify');
  const application=p.locator('tr:has-text("someone@ubaguio.edu")');
  p.once('dialog',d=>d.accept());
  await button(application,'Approve').click();
  await application.waitFor({state:'hidden'});
  await go(p,'profile.html#settings');
  await p.click('.p-head .trust-badge');
  await p.locator('dialog[open]').getByText(/team reviewed/).waitFor();
});
test('Guardian can export their own data without the linked student’s chats or codes',async t=>{
  const p=await open(t,{width:390});
  await p.evaluate(()=>sessionStorage.setItem('pasau-demo-as','parent'));
  await go(p,'family.html');
  const [file]=await Promise.all([p.waitForEvent('download'),button(p,'Download my data').click()]);
  const data=JSON.parse(await fs.readFile(await file.path(),'utf8'));
  assert.equal(data.profile.full_name,'Maria Santos');
  assert.deepEqual(data.messages,[]);assert.deepEqual(data.meetups,[]);
  assert.equal(data.meetup_codes,undefined);
  await fits(p);
});
