// Selection is local to the catalog. A reload, account change or unavailable item clears it.
(function () {
  const grid = document.getElementById('grid');
  if (!grid || !window.UC) return;
  const picked = new Set();
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function button(label, cls, fn) {
    const b = node('button', cls, label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  const tray = node('div','compare-tray');
  const count = node('strong');
  count.setAttribute('role','status');
  const show = button('Compare','pill small', open);
  const clear = button('Clear','linkish', () => { picked.clear(); sync(); });
  const dlg = node('dialog','sheet compare-dialog');
  dlg.setAttribute('aria-label','Compare listings');
  tray.append(count,show,clear);
  tray.hidden = true;
  document.body.append(tray,dlg);
  dlg.onclick = e => { if (e.target === dlg && UC.outside && UC.outside(dlg,e)) dlg.close(); };

  function sync() {
    for (const id of picked) if (!UC.listings[id] || UC.blocked?.[UC.listings[id].seller_id]) picked.delete(id);
    tray.hidden = !picked.size;
    show.disabled = picked.size < 2;
    count.textContent = picked.size + ' of 3 selected';
    for (const card of grid.querySelectorAll('.card[data-id]')) {
      const id = card.dataset.id;
      let b = card.querySelector('.pick-compare');
      if (!b) {
        b = button('', 'pick-compare', () => {
          if (picked.has(id)) picked.delete(id);
          else if (picked.size<3) picked.add(id);
          else return UC.toast('Compare up to three items. Remove one to add another.');
          sync();
        });
        b.setAttribute('aria-label','Compare ' + UC.listings[id].title);
        card.append(b);
      }
      b.setAttribute('aria-pressed',String(picked.has(id)));
      b.textContent = picked.has(id) ? '✓ Selected' : '+ Compare';
    }
  }
  async function open() {
    sync();
    if (picked.size<2) return;
    const items = [...picked].map(id=>UC.listings[id]);
    const header = node('div','deal-heading');
    header.append(node('h2',null,'Compare listings'),button('Close','pill light small',()=>dlg.close()));
    const table = node('div','compare-table');
    table.style.setProperty('--cols',items.length);
    const wrap = node('div','sheet-in');
    wrap.append(header,table);
    dlg.replaceChildren(wrap);
    if (!dlg.open) dlg.showModal();
    function row(title,render) {
      if (title) table.append(node('h3','compare-heading',title));
      return items.map(l=>{
        const cell = node('div','compare-cell');
        cell.append(render(l));
        table.append(cell);
        return cell;
      });
    }
    row('',l=>{
      const box=node('div','compare-product');
      const media = grid.querySelector('.card[data-id="'+l.id+'"] .media')?.cloneNode(true);
      if (media) box.append(media);
      box.append(button(l.title,'linkish',()=>{
        dlg.close();
        document.dispatchEvent(new CustomEvent('uc:open',{detail:l}));
      }));
      return box;
    });
    row('Price',l=>node('strong',null,l.kind==='sell'?'₱'+l.price_php.toLocaleString('en-PH'):l.kind==='swap'?'Swap':'Free'));
    row('Condition',l=>[l.condition,l.size].filter(Boolean).join(' · '));
    row('Campus & pickup',l=>[window.UC_SCHOOL_OF(l.school)?.code || l.school,l.pickup_spot].filter(Boolean).join(' · '));
    row('Availability',l=>l.status==='active'?'Available':'Reserved');
    const cells = row('Seller',()=>UC.user()?'Loading…':'Log in for details');
    row('',l=>button('Remove','linkish',()=>{
      picked.delete(String(l.id)); sync();
      if (picked.size<2) dlg.close(); else open();
    }));
    if (!UC.user()) return;
    const r = await UC.db.from('public_profiles').select('id,display_name,verified,completed_deals,vouch_count')
      .in('id',[...new Set(items.map(l=>l.seller_id))]);
    cells.forEach((cell,i)=>{
      const p=r.data?.find(p=>p.id===items[i].seller_id);
      if (!p) { cell.textContent='Unavailable'; return; }
      cell.replaceChildren(node('strong',null,p.display_name));
      if (p.verified) cell.append(PasaTrust.badge(UC.db,p.id));
      cell.append(node('span','deal-sub',p.completed_deals+' completed · '+p.vouch_count+' vouches'));
    });
  }
  document.addEventListener('uc:user',()=>{picked.clear();dlg.close();sync();});
  document.addEventListener('uc:listings',sync);
  sync();
})();
