// Judges' demo only. Everything, including receipts, stays in this tab's sample data.
window.createDemoBoosts = function ({ tables, me, student, listing, persist }) {
  const hour = 3600000;
  const plans = [{ hours: 24, price: 20 }, { hours: 72, price: 49 }];
  const orders = tables.listing_boosts ||= [];
  const t = (en, fil) => document.documentElement.lang === 'fil' ? fil : en;
  const when = time => new Date(time).toLocaleString('en-PH', {
    month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZone:'Asia/Manila'
  });
  const duration = hours => hours === 24 ? t('24 hours','24 oras') : t('3 days','3 araw');
  const pesos = price => '₱' + price;
  const eligible = item => {
    if (!item || item.status !== 'active' || item.kind !== 'sell') return false;
    const owner = tables.profiles.find(p => p.id === item.seller_id);
    return owner && !owner.suspended && (owner.role ?? 'student') === 'student';
  };
  // Newly posted demo items can reuse a deleted item's numeric ID.
  const sameItem = (order, item) => item && order.listing_id === item.id &&
    order.seller_id === item.seller_id && order.listed_at === item.created_at;
  function running(id) {
    const item = listing(id);
    return orders.find(o => o.ends_at > Date.now() && sameItem(o,item));
  }
  function usable(order) {
    const item = listing(order.listing_id);
    return sameItem(order,item) && eligible(item);
  }
  const activeText = order => order.ends_at <= Date.now() ? t('Ended','Tapos na') :
    usable(order) ? t('Active','Aktibo') : t('Off the board','Hindi nakikita');
  const node = (tag, cls, ...kids) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.append(...kids);
    return el;
  };
  function button(cls, label, click) {
    const b = node('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', click);
    return b;
  }
  function bolt() {
    const icon = node('span','boost-bolt');
    icon.setAttribute('aria-hidden','true');
    return icon;
  }
  const tag = () => node('span','boost-tag',bolt(),t('Sponsored','May sponsor'));

  // Only one sponsored slot among the already matched cards. The normal sort
  // runs again on every filter change, so we never change bump dates or duplicate cards.
  function place(grid, shown, uc, category) {
    const previous = grid.querySelector('.boost-placed');
    previous?.querySelector('.open')?.removeAttribute('aria-description');
    previous?.classList.remove('boost-placed');
    previous?.querySelector('.boost-tag')?.remove();
    if (category === 'saved' || (uc.sortKey && uc.sortKey !== 'new')) return;
    const now = Date.now();
    const active = new Set(orders.filter(o => o.ends_at > now && usable(o)).map(o => o.listing_id));
    if (!active.size) return;
    const campus = uc.campusSchool()?.code;
    const matches = shown.filter(c => active.has(+c.dataset.id) && (!campus || c.dataset.campus === campus));
    if (!matches.length) return;
    // Stable within the minute. Don't move a card out from under someone reading the page.
    const pick = matches[Math.floor(now / 60000) % matches.length];
    shown.splice(shown.indexOf(pick),1);
    shown.unshift(pick);
    grid.prepend(pick);
    pick.classList.add('boost-placed');
    pick.querySelector('.open').setAttribute('aria-description',t('Sponsored','May sponsor'));
    pick.querySelector('.media').append(tag());
  }

  function purchase(id, plan) {
    const item = listing(id);
    if (!student() || !eligible(item) || item.seller_id !== me || !plans.includes(plan) || running(id)) {
      throw Error(t('This listing can’t be boosted now. Refresh and try again.',
        'Hindi puwedeng i-boost ngayon ang post. I-refresh at subukang muli.'));
    }
    const now = Date.now();
    const order = { id: 'DEMO-' + (1001 + orders.length), seller_id: me, listing_id: id, listed_at: item.created_at, title: item.title,
      hours: plan.hours, price: plan.price, started_at: now, ends_at: now + plan.hours * hour };
    orders.push(order);
    if (!persist()) {
      orders.pop();
      throw Error(t('Couldn’t save the demo payment. Check storage and try again.',
        'Hindi nai-save ang demo. Tingnan ang storage at subukang muli.'));
    }
    return order;
  }

  function open(item, db, paid, closeListing) {
    const dialog = node('dialog','boost-dialog');
    dialog.setAttribute('aria-labelledby','boost-title');
    dialog.setAttribute('translate','no');
    const heading = node('h2');
    heading.id = 'boost-title';
    heading.tabIndex = -1;
    const close = button('boost-close','×', () => dialog.close());
    close.setAttribute('aria-label',t('Close','Isara'));
    const body = node('div','boost-content');
    const ribbon = node('div','boost-ribbon',bolt(),t('Demo checkout','Demo na bayaran'));
    const title = node('div','boost-head',ribbon,heading,close);
    dialog.append(title,body);
    document.body.append(dialog);
    let chosen = plans[0];
    const preview = node('div','boost-preview');
    const picture = node('img');
    const photo = item.listing_photos?.slice().sort((a,b)=>a.position-b.position)[0];
    picture.alt = '';
    picture.src = photo && !window.Campus?.lowData() ? window.UCListingPhoto(db,photo.path) : 'logos/mark.svg';
    picture.onerror = () => { picture.onerror = null; picture.src = 'logos/mark.svg'; };
    preview.append(picture,node('div','',tag(),node('strong','',item.title),node('span','',pesos(item.price_php))));
    const note = () => node('p','boost-note',t('Demo only. No real money will be charged.',
      'Demo lang. Walang totoong perang sisingilin.'));
    const line = (a,b) => node('div','boost-line',node('span','',a),node('strong','',b));
    function step(text, ...children) {
      heading.textContent = text;
      body.replaceChildren(...children);
      dialog.scrollTop = 0;
      if (dialog.open) heading.focus({preventScroll:true});
    }
    function selectPlan() {
      const choices = node('fieldset','boost-plans',node('legend','',t('Choose a duration','Pumili ng tagal')));
      const next = button('boost-primary','',review);
      function choose(plan) {
        chosen = plan;
        next.textContent = t('Review payment','Suriin ang bayad') + ' · ' + pesos(plan.price);
      }
      plans.forEach(plan => {
        const radio = node('input');
        radio.type = 'radio';
        radio.name = 'boost-duration';
        radio.checked = chosen === plan;
        radio.onchange = () => choose(plan);
        const label = node('label','',radio,node('span','',duration(plan.hours)),node('strong','',pesos(plan.price)));
        if (plan.hours === 72) label.append(node('small','',t('Save ₱11','Tipid ₱11')));
        choices.append(label);
      });
      choose(chosen);
      step(t('Boost listing','I-boost ang post'), preview,
        node('p','boost-copy',t('Share the first spot in matching campus results. Boosts rotate and never change the reservation queue.',
          'Magpalitan sa unang puwesto sa mga tugmang resulta ng campus. Walang pagbabago sa pila ng reserbasyon.')),
        choices,next,note());
    }
    function review() {
      const warning = node('p','boost-error');
      warning.setAttribute('role','alert');
      const confirm = button('boost-primary', t('Confirm demo payment','Kumpirmahin ang demo') + ' · ' + pesos(chosen.price), () => {
        confirm.disabled = true;
        try { paid = purchase(item.id,chosen); }
        catch (e) { warning.textContent = e.message; confirm.disabled = false; return; }
        document.dispatchEvent(new Event('pasau:boost'));
        receipt(true);
      });
      step(t('Review payment','Suriin ang bayad'),preview,
        node('div','boost-bill',line(t('Duration','Tagal'),duration(chosen.hours)),
          line(t('Payment method','Paraan ng pagbabayad'),'Demo wallet'),
          line(t('Total','Kabuuan'),pesos(chosen.price))),
        node('p','boost-copy',t('Starts immediately. The timer keeps running if your item becomes unavailable. Only available items appear in the sponsored spot.',
          'Magsisimula agad. Tuloy ang oras kahit hindi available ang item. Available na item lang ang lalabas sa puwesto ng sponsor.')),
        warning,confirm,button('boost-back',t('Change duration','Palitan ang tagal'),selectPlan),note());
    }
    function receipt(fresh) {
      const status = line(t('Status','Kalagayan'),activeText(paid));
      dialog.renderBoost = () => { status.lastElementChild.textContent = activeText(paid); };
      const visit = node('a','boost-primary',t('View marketplace','Tingnan ang pamilihan'));
      visit.href = 'index.html#shop';
      if (closeListing) visit.onclick = e => {
        e.preventDefault();
        dialog.close();
        closeListing();
        document.getElementById('shop').scrollIntoView();
      };
      step(fresh ? t('Boost activated','Aktibo na ang boost') : t('Boost details','Detalye ng boost'),preview,
        node('div','boost-bill',
          status,
          line(t('Ends (Philippine time)','Matatapos (oras sa Pilipinas)'),when(paid.ends_at)),
          line(t('Demo payment','Demo na bayad'),pesos(paid.price)+' · '+duration(paid.hours)),
          line(t('Reference','Resibo'),paid.id)),
        visit,button('boost-back',t('Done','Tapos'),()=>dialog.close()),note());
    }
    if (paid) receipt(false); else selectPlan();
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
    heading.focus({preventScroll:true});
  }

  function action(item, db, closeListing) {
    if (!student() || item.seller_id !== me || (!eligible(item) && !running(item.id))) return null;
    const box = node('div','boost-action');
    const trigger = button('pill small boost-trigger','',() => open(item,db,running(item.id),closeListing));
    function render() {
      const current = running(item.id);
      box.hidden = !current && !eligible(item);
      trigger.replaceChildren(bolt(), current ? t('Boost details','Detalye ng boost') : t('Boost listing','I-boost ang post'));
      const status = current ? activeText(current) + ' · ' + t('Ends ','Hanggang ') + when(current.ends_at)
        : t('From ₱20 · Demo','Mula ₱20 · Demo');
      box.replaceChildren(trigger,node('span','boost-hint',status));
    }
    box.renderBoost = render;
    render();
    return box;
  }

  function history(panel) {
    const rows = node('details','boost-history');
    function render() {
      const records = orders.filter(o=>o.seller_id===me).reverse();
      rows.hidden = !student() || !records.length;
      rows.replaceChildren(node('summary','',t('Boost history','Kasaysayan ng boost')+' ('+records.length+')'));
      for (const r of records) {
        const info = node('div','',node('strong','',r.title),
          node('small','',duration(r.hours)+' · '+when(r.started_at)+' · '+r.id));
        rows.append(node('div','boost-record',info,node('div','',node('strong','',pesos(r.price)),
          node('small','',activeText(r)))));
      }
      rows.append(node('p','boost-note',t('Demo receipts only. No money was collected.',
        'Demo lang ang mga resibo. Walang totoong bayad.')));
    }
    rows.renderBoost = render;
    render();
    panel.append(rows);
  }

  let timer;
  function sync() {
    document.querySelectorAll('.boost-history,.boost-action,.boost-dialog').forEach(el => el.renderBoost?.());
    clearTimeout(timer);
    const now = Date.now();
    const ends = orders.filter(o => o.ends_at > now).map(o => o.ends_at);
    if (ends.length) timer = setTimeout(() => document.dispatchEvent(new Event('pasau:boost')), Math.min(...ends)-now);
  }
  document.addEventListener('pasau:boost', sync);
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    // A different demo page may have saved a purchase while this one was cached.
    const stored = JSON.parse(sessionStorage.getItem('pasau-demo-db') || '{}');
    if (JSON.stringify(stored.listing_boosts || []) !== JSON.stringify(orders)) location.reload();
    else document.dispatchEvent(new Event('pasau:boost'));
  });
  sync();
  return { action, history, place };
};
