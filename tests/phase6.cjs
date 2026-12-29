const {test}=require('node:test');
const assert=require('node:assert/strict');
const {open,button,origin,sample,failNext}=require('./browser.cjs');
const go=(p,url)=>p.goto(origin+'/'+url);
async function fits(p){
  assert.deepEqual(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.term-grid,.term-welcome,.term-stack,.term-editor,.term-charts,dialog[open]')]
    .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.clientWidth,e.scrollWidth])),[]);
}
for(const width of [390,1440]){
  test(width+'px • Dashboard, private semester budget, matching, completion, edit and removal',async t=>{
    const p=await open(t,{width});
    await p.click('#grid .open:has-text("Anatomy")');
    await p.evaluate(()=>{
      const db=JSON.parse(sessionStorage.getItem('pasau-demo-db'))||window.PASAU_DEMO_DATA.tables;
      db.meetups.unshift({...db.meetups[0],id:7391,spot:'Past meetup',meet_at:new Date(Date.now()-86400000).toISOString()});
      sessionStorage.setItem('pasau-demo-db',JSON.stringify(db));
    });
    await go(p,'profile.html');
    await p.waitForSelector('.term-welcome:has-text("Andrea")');
    await p.waitForSelector('.term-upcoming:has-text("Drawing")');
    assert.doesNotMatch(await p.innerText('.term-upcoming'),/Past meetup/);
    await p.waitForSelector('section:has(> h3:text("Recently viewed")) .term-item:has-text("Anatomy")');
    await fits(p);
    await p.click('#tab-checklist');
    await p.waitForSelector('.term-card:has-text("NCM 101")');
    await p.click('.term-add summary');
    const form=p.locator('.term-add form');
    await form.getByLabel('Item').fill('Scientific calculator');
    await form.getByLabel('Budget').fill('650');
    await failNext(p,'semester_items');
    await button(form,'Add item').click();
    await form.locator('.term-error:not(:empty)').waitFor();
    await button(form,'Add item').click();
    const card=p.locator('.term-card:has-text("Scientific calculator")');
    await card.locator('a:has-text("Casio")').waitFor();
    await fits(p);
    await button(card,'Edit progress').click();
    const editing=p.locator('.term-card form');
    await editing.getByLabel('Progress').selectOption('acquired');
    await editing.getByLabel('Paid').fill('600');
    await button(editing,'Save changes').click();
    await p.waitForSelector('.term-welcome:has-text("2 / 4")');
    await p.reload();
    await card.locator('.acquired').waitFor();
    assert.match(await p.innerText('.term-welcome'),/₱1,850 left/);
    p.once('dialog',d=>d.accept());await button(card,'Remove').click();
    await p.waitForSelector('.term-welcome:has-text("1 / 3")');
  });
  test(width+'px • Course code match explains the result and fulfillment removes public demand',async t=>{
    const p=await open(t,{width});await go(p,'unimatch.html');
    await p.fill('#um-demand','calculator');
    assert.equal(await p.locator('#um-board .p-item').count(),1);
    await p.fill('#um-need','Human biology reference');
    await p.fill('#um-code','ncm-101');await p.fill('#um-max','900');
    await p.selectOption('#um-cat','books');await p.click('#um-post');
    await p.waitForSelector('.term-reason:has-text("NCM 101")');
    assert.match(await p.innerText('#um-results'),/Same campus.*Within budget/);
    await fits(p);
    const row=p.locator('#um-mine .um-post:has-text("Human biology")');
    await button(row,'Mark fulfilled').click();
    await row.locator('strong:has-text("Fulfilled")').waitFor();
    await p.reload();await p.waitForSelector('#um-board .p-item');
    assert.doesNotMatch(await p.innerText('#um-board'),/Human biology/);
    await go(p,'admin.html');await p.waitForSelector('#analytics .term-charts');
    assert.match(await p.innerText('#analytics'),/2 items reused/);
    assert.match(await p.innerText('#analytics'),/₱1,500 estimated savings/);
    assert.doesNotMatch(await p.innerText('#analytics'),/Human biology/);
    await fits(p);
  });
  test(width+'px • Bundle editor, draft restoration, total and published listing',async t=>{
    const p=await open(t,{width});
    const sell=()=>p.click(width===390?'.mobile-nav .sell-link':'.nav-sell');
    await sell();await p.setInputFiles('#s-photos',sample);
    await p.fill('#s-title','Nursing set');await p.selectOption('#s-cat','books');await p.selectOption('#s-cond','Used');
    await p.fill('#s-price','900');
    await p.check('.term-bundle input[type=checkbox]');
    const entries=p.locator('.term-component input');
    for(const [i,v] of ['Textbook','600','Lab coat','250'].entries()) await entries.nth(i).fill(v);
    await button(p,'Post listing').click();
    await p.waitForSelector('.note.err:has-text("exceeds")');
    await p.fill('#s-price','650');await p.keyboard.press('Escape');await sell();
    assert.equal(await entries.nth(2).inputValue(),'Lab coat');
    await fits(p);await button(p,'Post listing').click();
    await p.waitForSelector('#s-title',{state:'hidden'});
    await p.fill('#q','Lab coat');
    await p.click('#grid .open:has-text("Nursing set")');
    await p.waitForSelector('.term-card:has-text("Save ₱200")');
    await fits(p);
  });
  test(width+'px • Quiet hours, low-data catalog and Filipino navigation',async t=>{
    const p=await open(t,{width});await go(p,'profile.html#settings');
    await p.getByLabel('Quiet hours').check();
    const times=p.locator('input[type=time]');
    await times.first().fill('23:00');await times.last().fill('23:00');
    await button(p,'Enable demo alerts').click();
    await p.getByText('Choose two different times.').waitFor();
    await times.last().fill('06:00');
    await button(p,'Enable demo alerts').click();
    await button(p,'Turn off push').waitFor();
    await p.reload();await button(p,'Turn off push').waitFor();
    assert.equal(await times.first().inputValue(),'23:00');
    await button(p,'Turn off push').click();
    await button(p,'Enable demo alerts').waitFor();
    await p.getByLabel('Low-data mode').check();
    await p.getByLabel('Language',{exact:true}).selectOption('fil');
    await p.waitForSelector('html[lang=fil] #tab-checklist:has-text("Listahan")');
    await p.click('#tab-checklist');await p.waitForSelector('.term-welcome:has-text("LISTAHAN")');await fits(p);
    await go(p,'index.html');await p.waitForSelector('#grid .open:has-text("Anatomy")');
    assert.equal(await p.locator('#grid .media img').count(),0);
    assert.match(await p.innerText('#hero-title'),/Ipasa/);await fits(p);
    await p.click('#menu-btn');await p.click('.language-toggle');await p.waitForSelector('html[lang=en] #grid .open');
    assert.match(await p.innerText('#hero-title'),/Pass it/);
  });
}
test('Compact and enlarged layouts on dashboard, checklist and admin overview',async t=>{
  const p=await open(t,{width:320});
  for(const url of ['profile.html','profile.html#checklist','admin.html']){
    await go(p,url);await p.waitForSelector('.term-welcome');await p.evaluate(()=>document.documentElement.dataset.text='xl');
    for(const width of [320,360,430,768,1024,1440]){
      await p.setViewportSize({width,height:840});await fits(p);
    }
  }
});
