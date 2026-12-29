/* Shared marketplace actions. All state changes happen through the database, never the display clock. */
window.PasaDeals = function ({ db, h, peso, rpc, toast, errText }) {
  const group = (...kids) => h('div', { class: 'deal-row' }, kids);
  const small = text => h('span', { class: 'deal-sub', text });
  const feedback = () => h('span', { class: 'deal-feedback', role: 'status' });
  const btn = (text, onclick, cls = 'pill light small') => h('button', { type: 'button', class: cls, text, onclick });
  const link = (text, href, cls = 'pill small') => h('a', { class: cls, href, text });
  const primary = 'pill small';
  const releaseReservation = l => rpc('release_reservation', { p_listing: l.id, p_expected_buyer: l.reserved_by ?? null });
  const price = l => l.kind === 'sell' ? peso(l.price_php) : l.kind === 'free' ? 'Free' : 'Swap';
  const when = time => new Date(time).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
  function action(label, task, note, cls) {
    return btn(label, async function () {
      this.disabled = true;
      note.textContent = '';
      try { await task(); }
      catch (e) { note.textContent = errText(e); }
      finally { this.disabled = false; }
    }, cls);
  }

  function download(name, body, type) {
    const url = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function receipt(t, other, buying) {
    if (!t.handed_over_at || t.status !== 'completed') return null;
    const plain = s => String(s).replace(/[\r\n]+/g, ' ');
    return btn('Download receipt', () => {
      download('PasaU-handover-' + t.id + '.txt', [
        'PasaU  /  Confirmed handover #' + t.id, '',
        plain(t.item_title || t.listing?.title || 'Listing #' + t.listing_id),
        'Listing #' + t.listing_id, 'Confirmed ' + when(t.handed_over_at) + ' (Manila)',
        (buying ? 'Seller • ' : 'Recipient • ') + plain(other),
        t.kind === 'sell' ? 'Agreed price • ' + price(t) : price(t),
        '', 'The handover code was confirmed. PasaU does not collect or verify payments.'
      ].join('\r\n'), 'text/plain');
    }, 'linkish deal-receipt');
  }

  function meetupTools(m, title) {
    const note = feedback();
    const calendar = btn('Add to calendar', () => {
      const stamp = date => new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const escape = s => String(s).replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&');
      // Fold iCalendar lines by UTF-8 byte count, preserving multibyte characters.
      function fold(line) {
        let out = '', n = 0;
        const enc = new TextEncoder();
        for (const c of line) {
          const size = enc.encode(c).length;
          if (n + size > 75) { out += '\r\n '; n = 1; }
          n += size;
          out += c;
        }
        return out;
      }
      download('PasaU-meetup-' + m.id + '.ics', [
        'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//PasaU//Campus meetup//EN','BEGIN:VEVENT',
        'UID:meetup-' + m.id + '@pasau.vercel.app','DTSTAMP:' + stamp(Date.now()),
        'DTSTART:' + stamp(m.meet_at),'DURATION:PT30M','SUMMARY:PasaU • ' + escape(title),
        'LOCATION:' + escape(m.spot),'DESCRIPTION:Check your latest meetup details in PasaU.',
        'END:VEVENT','END:VCALENDAR',''
      ].map(fold).join('\r\n'), 'text/calendar');
      note.textContent = 'Open the calendar file to add this meetup. Update it if plans change.';
    }, 'linkish deal-calendar');
    const updates = ['On my way', 'I’m here', 'Running late'].map(text =>
      action(text, async () => {
        await rpc('arrival', { p_meetup: m.id, p_update: text });
        note.textContent = 'Sent in chat • ' + text;
      }, note));
    return h('div', { class: 'meet-tools' }, [calendar, small('Send a quick update'), group(...updates), note]);
  }

  function countdown(t, refresh) {
    if (!t.hold_until || t.status !== 'reserved') return null;
    const clock = h('strong');
    const until = Date.parse(t.hold_until);
    const box = h('div', { class: 'hold-clock' }, [clock, small('Confirm a meetup before ' + when(until) + ' (Manila) to keep this reservation.')]);
    function tick() {
      const left = Math.ceil((until - Date.now()) / 1000);
      const pad = n => String(n).padStart(2, '0');
      clock.textContent = left > 0 ? 'Hold ends in ' + [Math.floor(left/3600), Math.floor(left/60)%60, left%60].map(pad).join(':') : 'Hold ended · checking the queue';
      box.classList.toggle('soon', left <= 3600);
      if (left <= 0 && !box.querySelector('button')) box.append(btn('Refresh status', refresh));
    }
    tick();
    const id = setInterval(() => {
      if (!box.isConnected || box.closest('dialog:not([open])')) return clearInterval(id);
      tick();
      if (Date.now() >= until) clearInterval(id);
    }, 1000);
    return box;
  }
  function holdPanel(l, refresh) {
    const host = h('div', { class: 'deal-summary' });
    db.from('transactions').select('status,hold_until,price_php,kind').eq('listing_id',l.id)
      .in('status',['reserved','meetup']).maybeSingle().then(({ data:t, error }) => {
        if (error) return host.append(small('Couldn’t load the reservation timer.'));
        if (!t) return;
        if (t.kind === 'sell') host.append(h('strong',{text:'Agreed price · ' + price(t)}));
        const clock = countdown(t,refresh);
        if (clock) host.append(clock);
        host.append(link('My deals','profile.html#deals','linkish'));
      });
    return host;
  }

  function offerAmount(l, o, done) {
    const note = feedback();
    const min = o ? o.amount_php + 1 : 1, max = o ? l.price_php : l.price_php - 1;
    const input = h('input', { type:'number', inputMode:'numeric', min, max, step:1, required:true,
      placeholder: min + ' – ' + max, 'aria-label': o ? 'Counteroffer in pesos' : 'Your offer in pesos' });
    const submit = action(o ? 'Send counteroffer' : 'Send offer', async () => {
      const n = input.valueAsNumber;
      if (!Number.isInteger(n) || n < min || n > max) {
        note.textContent = 'Enter whole pesos between ' + peso(min) + ' and ' + peso(max) + '.';
        input.focus();
        return;
      }
      await rpc('negotiate',{p_action:o?'counter':'send',p_listing:l.id,p_offer:o?.id || null,p_amount:n});
      done(o ? 'Counteroffer sent.' : 'Offer sent.');
    }, note, primary);
    return h('details', { class:'offer-form' }, [
      h('summary',{text:o ? 'Counteroffer' : 'Make an offer'}), small(o?'Your counteroffer (₱)':'Your offer (₱)'),
      group(input,submit),note
    ]);
  }
  function offerRow(l,o,mine,done) {
    const counter = o.counter_php != null, turn = counter !== mine;
    const amount = o.offered ? 'Swap for ' + o.offered.title : peso(o.amount_php);
    const note = feedback();
    const head = h('strong',{text:counter ? amount+' → '+peso(o.counter_php) : amount});
    const box = h('div',{class:'offer-line'},[head]);
    if (o.status !== 'pending' || l.status !== 'active') { box.append(small(o.status)); return box; }
    box.append(small(turn ? (mine ? 'Offer received' : 'Seller’s counteroffer') : (mine ? 'Waiting for buyer' : 'Waiting for seller')));
    const respond = (key,label) => action(label, async () => {
      await rpc('negotiate',{p_action:key,p_listing:l.id,p_offer:o.id});
      done({accept:'Offer accepted. Arrange a meetup.',decline:'Offer declined.',withdraw:'Offer withdrawn.'}[key]);
    },note,key==='accept'?primary:'pill light small');
    if (turn) {
      box.append(group(respond('accept','Accept'),respond('decline','Decline')));
      if (mine && !o.offered && o.amount_php < l.price_php) box.append(offerAmount(l,o,done));
    } else if (!mine) box.append(respond('withdraw','Withdraw offer'));
    box.append(note);
    return box;
  }
  async function labelBuyers(offers, lines) {
    if (!offers.length) return;
    const ids = [...new Set(offers.map(o=>o.buyer_id))];
    const {data} = await db.from('public_profiles').select('id,display_name').in('id',ids);
    const names = new Map((data || []).map(p=>[p.id,p.display_name]));
    offers.forEach((o,i)=>{
      lines[i].prepend(link(names.get(o.buyer_id) || 'Student','profile.html?u='+o.buyer_id,'linkish'));
    });
  }
  function buyerOffers(l, user, done, swap) {
    const area = h('div',{class:'buyer-offers'});
    db.from('offers').select('*, offered:listings!offers_offered_listing_id_fkey(id,title)')
      .eq('listing_id',l.id).eq('buyer_id',user.id).order('created_at',{ascending:false}).then(({data,error})=>{
        if (error) return area.append(small(errText(error)));
        const open = data.find(o=>o.status==='pending');
        if (open) {
          const reserve = area.closest('.box')?.querySelector('button.pill');
          if (reserve?.textContent === 'Reserve') reserve.textContent = 'Reserve at ' + price(l);
          return area.append(offerRow(l,open,false,done));
        }
        if (data.length) area.append(small('Last offer · '+data[0].status));
        if (l.kind==='swap') area.append(swap());
        else if (l.price_php>1) area.append(offerAmount(l,null,done));
      });
    return area;
  }

  function checkListing(l, done) {
    const note=feedback();
    return group(action('Still available',async()=>{
      await rpc('check_listing',{p_listing:l.id});
      done('Availability confirmed.');
    },note,primary),note);
  }

  function sellerPanel(rows,refresh) {
    const host = h('section',{class:'seller-overview', 'aria-label':'Seller dashboard'});
    rpc('seller_stats',{}).then(data=>{
      if (!host.isConnected) return;
      const byId = new Map(data.items.map(i=>[i.id,i]));
      const total = field => data.items.reduce((n,i)=>n+i[field],0);
      const metric = (n,label) => h('div',{},[h('strong',{text:Number(n).toLocaleString('en-PH')}),small(label)]);
      host.append(h('div',{class:'seller-top'},[
        h('div',{},[small('Seller dashboard'),h('strong',{text:peso(data.sales)}),small('Sales value · completed sales')]),
        link('My deals','profile.html#deals','pill light small')
      ]),h('div',{class:'seller-metrics'},[
        metric(rows.reduce((n,l)=>n+(l.views||0),0),'Views'),metric(total('saves'),'Saves'),
        metric(total('offers'),'Pending offers'),metric(data.completed,'Completed')
      ]));
      for (const l of rows) {
        const item=byId.get(l.id);
        const target=host.parentElement.querySelector('[data-performance="'+l.id+'"]');
        if (!target || !item) continue;
        const tips= l.status==='active' && !item.offers && !item.saves && l.views>=10 ?
          'Views but no saves yet. Try a clearer photo or add condition details.' : '';
        target.append(small(item.saves+' saved · '+item.offers+' pending '+(item.offers===1?'offer':'offers')));
        if (item.offers) target.append(link('Review offers','index.html?open='+l.id+'&focus=offers','linkish'));
        if (tips) target.append(small(tips));
        if (item.due) target.append(h('div',{class:'check-stock'},[h('strong',{text:'Still available?'}),
          small('Confirm this listing or change its status below.'),checkListing(l,msg=>{toast(msg);refresh();})]));
        else if (l.availability_checked_at && l.status==='active') target.append(small('Availability confirmed · '+when(l.availability_checked_at)));
      }
    }).catch(e=>host.replaceChildren(small('Seller totals unavailable. '+errText(e))));
    return host;
  }

  async function myDeals(host, uid, photo, refresh) {
    const get = async q => {
      const {data,error} = await q;
      if (error) throw error;
      return data;
    };
    try {
      const [txs,meetups,offers,queue] = await Promise.all([
        get(db.from('transactions').select('*,listing:listings!transactions_listing_id_fkey(id,title,listing_photos(path,position))')
          .in('status',['reserved','meetup']).order('updated_at',{ascending:false})),
        get(db.from('meetups').select('*').in('status',['proposed','accepted']).order('meet_at')),
        get(db.from('offers').select('*,offered:listings!offers_offered_listing_id_fkey(id,title)').eq('status','pending')),
        get(db.from('queue_entries').select('listing_id').eq('user_id',uid))
      ]);
      if (!host.isConnected) return;
      const ids = [...new Set(offers.concat(queue).map(x=>x.listing_id))];
      const extra = ids.length ? await get(db.from('listings').select('*,listing_photos(path,position)').in('id',ids)) : [];
      const items = new Map(extra.map(l=>[l.id,l]));
      const rows = txs.filter(t=>[t.buyer_id,t.seller_id].includes(uid));
      const pending = offers.filter(o => {
        const l = items.get(o.listing_id);
        return l?.status==='active' && [o.buyer_id,l.seller_id].includes(uid);
      });
      const deals = h('div',{class:'deal-stack'});
      function card(l, state, text, actionText, focus) {
        const target='index.html?open='+l.id+'&focus='+focus;
        const c = h('article',{class:'deal-card'},[
          h('div',{class:'deal-intro'},[photo(l),h('div',{},[small(state),link(l.title,target,'p-title'),small(text)])]),
          group(link(actionText,target,primary))
        ]);
        deals.append(c);
        return c;
      }
      const meetup = t => meetups.find(m=>m.listing_id===t.listing_id && m.buyer_id===t.buyer_id);
      const scheduled = t => Date.parse(meetup(t)?.meet_at)||Infinity;
      rows.sort((a,b)=>scheduled(a)-scheduled(b));
      const heading = text => deals.append(h('h3',{text}));
      if (rows.length) heading('Reservations & meetups');
      for (const t of rows) {
        const m = meetup(t), l = t.listing || {id:t.listing_id,title:t.item_title || 'Listing #'+t.listing_id};
        const label = m ? m.status==='accepted'?'Meetup confirmed':m.proposed_by===uid?'Meetup proposed':'Review meetup' : 'Reserved';
        const c = card(l,label, (uid===t.buyer_id?'Receiving':'Passing on')+' · '+price(t),
          m?.status==='accepted'?'Open handover':m?'Review meetup':'Plan meetup','meetup');
        const clock = countdown(t,refresh);
        if (clock) c.append(clock);
        if (m) c.append(h('strong',{class:'meet-when',text:m.spot+' · '+when(m.meet_at)+' (Manila)'}));
        if(m?.choice_key)c.append(link('Review pickup options','index.html?open='+l.id+'&focus=meetup','linkish'));
        if (m?.status==='accepted') {
          c.append(meetupTools(m,l.title));
          if(!m.choice_key)c.append(link('Suggest other times →','index.html?open='+l.id+'&focus=times','linkish'));
        }
        c.append(PasaTrust.reportDeal(db,t,m));
      }
      if (pending.length) heading('Open offers');
      const received = [], lines = [];
      for (const o of pending) {
        const l=items.get(o.listing_id), mine=l.seller_id===uid;
        const line = offerRow(l,o,mine,msg=>{toast(msg);refresh();});
        if (mine) { received.push(o); lines.push(line); }
        card(l,mine?'Received':'Sent',o.offered?'Swap offer':'Asking '+price(l),'View listing','offers').append(line);
      }
      labelBuyers(received,lines);
      const waiting=queue.map(q=>items.get(q.listing_id)).filter(l=>l?.status==='reserved');
      if (waiting.length) heading('In line');
      waiting.forEach(l=>card(l,'Waiting for your turn',price(l),'Check position','offers'));
      if (!deals.childElementCount) deals.append(small('No open deals. Reserve an item or send an offer to get started.'),link('Browse listings','index.html#shop'));
      host.replaceChildren(h('div',{class:'deal-heading'},[
        h('div',{},[h('h2',{text:'My deals'}),small(rows.length+' active · '+pending.length+' open offers · '+waiting.length+' in line')]),
        link('History & receipts','#history','linkish')
      ]),deals);
    } catch(e) { host.replaceChildren(small(errText(e)),btn('Try again',refresh)); }
  }
  return {releaseReservation,labelBuyers,receipt,meetupTools,holdPanel,offerRow,buyerOffers,checkListing,sellerPanel,myDeals};
};
