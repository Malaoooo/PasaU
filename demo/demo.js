/* PasaU judge demo. Loaded only when the tab came in through judges.html (sessionStorage "pasau-demo").
   Points every page at a pretend database that lives in this tab, so nothing reads or writes the real Supabase. */
(function () {
  var D = window.PASAU_DEMO_DATA;
  if (!D || !window.UC_CONFIG) return;
  var BASE = location.origin + location.pathname.replace(/[^/]*$/, '') + 'demo/sb';
  window.UC_CONFIG = { url: BASE, key: 'demo-key' };
  var KEY = 'sb-' + new URL(BASE).hostname.split('.')[0] + '-auth-token';
  var ME = D.ids.ME, MARIA = D.ids.MARIA;
  var ss = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { sessionStorage.setItem(k, v); return true; } catch (e) { return false; } } };
  var page = (location.pathname.split('/').pop() || 'index.html');

  // ---------- state that survives page changes in this tab ----------
  var tables = D.tables, rpcs = D.rpcs;
  try { var saved = JSON.parse(ss.get('pasau-demo-db') || 'null'); if (saved) tables = saved; } catch (e) {}
  tables.public_profiles = tables.profiles;
  tables.semester_items ||= [];
  tables.wanted_posts.forEach(w=>{w.fulfilled??=false;});
  tables.saved_searches = tables.saved_searches || [];
  tables.public_profiles.forEach(function (p) {
    p.completed_deals = tables.transactions.filter(function (t) { return t.status === 'completed' && t.seller_id === p.id; }).length;
  });
  // Reconnect the nested records after sessionStorage has serialized them as separate copies.
  tables.listing_photos = [];
  tables.listings.forEach(function (l) {
    l.listing_photos.forEach(function (photo) {
      tables.listing_photos.push({ listing_id: l.id, path: photo.path, position: photo.position });
    });
  });
  tables.conversations.forEach(function (c) { c.listings = listing(c.listing_id) || c.listings; });
  function persist() { var copy = {}; for (var k in tables) if (k !== 'public_profiles') copy[k] = tables[k]; return ss.set('pasau-demo-db', JSON.stringify(copy)); }
  var me0 = tables.profiles.filter(function (p) { return p.id === ME; })[0];
  if (me0) me0.is_admin = page === 'admin.html';

  // Who the judge is right now: "visitor" (logged out), "student" (Andrea) or "parent" (Maria)
  var persona = ss.get('pasau-demo-as') || 'student';
  function setPersona(p) { persona = p; ss.set('pasau-demo-as', p); }
  function b64u(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function nowS() { return Math.floor(Date.now() / 1000); }
  function userObj() {
    var p = tables.profiles.filter(function (x) { return x.id === (persona === 'parent' ? MARIA : ME); })[0];
    return { id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, email_confirmed_at: p.created_at, created_at: p.created_at,
      user_metadata: { full_name: p.full_name, school: p.school, course: p.course, year_level: p.year_level, role: persona === 'parent' ? 'guardian' : undefined },
      app_metadata: { provider: 'email' }, factors: ss.get('pasau-demo-2fa') ? [{ id: 'f1', friendly_name: 'PasaU', factor_type: 'totp', status: 'verified', created_at: p.created_at, updated_at: p.created_at }] : [] };
  }
  function session() {
    var u = userObj(), aal = ss.get('pasau-demo-2fa') ? 'aal2' : 'aal1';
    var tok = b64u({ alg: 'HS256', typ: 'JWT' }) + '.' + b64u({ sub: u.id, role: 'authenticated', aal: aal, amr: [{ method: 'password', timestamp: nowS() }], exp: nowS() + 86400, session_id: 'demo' }) + '.demo';
    return { access_token: tok, refresh_token: 'demo', token_type: 'bearer', expires_in: 86400, expires_at: nowS() + 86400, user: u };
  }
  function syncSession() {
    try {
      if (persona === 'visitor') return localStorage.removeItem(KEY);
      var cur = JSON.parse(localStorage.getItem(KEY) || 'null');
      var want = persona === 'parent' ? MARIA : ME;
      if (!cur || !cur.user || cur.user.id !== want || cur.expires_at < nowS() + 600) localStorage.setItem(KEY, JSON.stringify(session()));
    } catch (e) {}
  }
  syncSession();

  // ---------- a tiny PostgREST ----------
  var RESERVED = { select: 1, order: 1, limit: 1, offset: 1, on_conflict: 1, columns: 1, or: 1, and: 1 };
  function match(row, key, expr) {
    var m = /^(not\.)?(eq|neq|in|is|gt|gte|lt|lte|ilike|like)\.(.*)$/.exec(expr);
    if (!m) return true;
    var v = row[key], op = m[2], raw = m[3], ok;
    if (op === 'eq') ok = String(v) === raw;
    else if (op === 'neq') ok = String(v) !== raw;
    else if (op === 'in') ok = raw.replace(/^\(|\)$/g, '').split(',').map(function (s) { return s.replace(/^"|"$/g, ''); }).indexOf(String(v)) > -1;
    else if (op === 'is') ok = raw === 'null' ? v == null : String(v) === raw;
    else if (op === 'gt') ok = v > raw; else if (op === 'gte') ok = v >= raw; else if (op === 'lt') ok = v < raw; else if (op === 'lte') ok = v <= raw;
    else if (op === 'ilike' || op === 'like') ok = String(v || '').toLowerCase().indexOf(raw.replace(/[%*]/g, '').toLowerCase()) > -1;
    return m[1] ? !ok : ok;
  }
  function filtered(table, url) {
    var rows = (tables[table] = tables[table] || []).slice();
    if (table==='blocks') rows=rows.filter(r=>(r.blocker_id||ME)===(persona==='parent'?MARIA:ME));
    if (table==='semester_items') rows=rows.filter(r=>persona==='student' && r.user_id===ME);
    if (table==='wanted_pings') rows.forEach(r=>{r.wanted_posts=tables.wanted_posts.find(w=>w.id===r.wanted_id);});
    if (table === 'reports' && page !== 'admin.html') rows = rows.filter(r=>r.reporter_id===(persona==='parent'?MARIA:ME));
    if (table === 'saved_searches') rows = rows.filter(function (row) { return persona === 'student' && row.user_id === ME; });
    if (table === 'saves') rows.forEach(function (row) { row.listings = listing(row.listing_id); });
    url.searchParams.forEach(function (val, k) { if (!RESERVED[k] && k.indexOf('.') < 0) rows = rows.filter(function (r) { return !(k in r) || match(r, k, val); }); });
    return rows;
  }
  function query(table, url) {
    var rows = filtered(table, url);
    var order = url.searchParams.get('order');
    if (order) { var o = order.split(',')[0].split('.'), col = o[0], dir = o[1]; rows.sort(function (a, b) { return (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1); }); }
    var off = +(url.searchParams.get('offset') || 0), lim = url.searchParams.get('limit');
    return rows.slice(off, lim ? off + +lim : undefined);
  }
  function nextId(rows) { return rows.reduce(function (m, r) { return typeof r.id === 'number' && r.id > m ? r.id : m; }, 1000) + 1; }
  function write(table, method, url, body) {
    var rows = tables[table] = tables[table] || [], out = [];
    var oldPrices = new Map();
    if (table === 'listings' && method === 'PATCH') rows.forEach(function (l) { oldPrices.set(l.id, l.price_php); });
    if (method === 'POST') {
      (Array.isArray(body) ? body : [body]).forEach(function (b) {
        // Columns the real database fills in from the logged-in account
        var mine = { blocks: 'blocker_id', semester_items:'user_id', messages: 'sender_id', vouches: 'voucher_id', reports: 'reporter_id', wanted_posts: 'user_id', saves: 'user_id', saved_searches: 'user_id', listings: 'seller_id' }[table];
        var who = persona === 'parent' ? MARIA : ME;
        var r = Object.assign({ id: nextId(rows), created_at: new Date().toISOString() }, b);
        if (table==='wanted_posts') r.fulfilled=false;
        if (mine && r[mine] == null) r[mine] = who;
        if (table === 'listings') { r = Object.assign({ status: 'active', views: 0, bumped_at: r.created_at, listing_photos: [] }, r); if (!r.school) r.school = me0 && me0.school; }
        if (table === 'listing_photos') tables.listings.forEach(function (l) { if (l.id === r.listing_id) l.listing_photos.push({ path: r.path, position: r.position }); });
        if (table === 'conversations') r.listings = tables.listings.filter(function (l) { return l.id === r.listing_id; })[0];
        var dupe = r.id != null && rows.filter(function (x) { return x.id === r.id; })[0];
        if (dupe) Object.assign(dupe, r); else rows.push(r);
        out.push(r);
      });
    } else if (method === 'PATCH') {
      out = filtered(table, url); out.forEach(function (r) {
        if(table==='semester_items' && body.state && r.state!==body.state)r.deal_id=null;
        if (table==='profiles' && body.school && body.school!==r.school) {
          r.verified=false;r.badge_method=null;
          tables.verification_requests.filter(x=>x.user_id===r.id && x.status==='pending').forEach(x=>x.status='rejected');
        }
        Object.assign(r,body);
      });
    } else if (method === 'DELETE') {
      out = filtered(table, url); tables[table] = rows.filter(function (r) { return out.indexOf(r) < 0; });
      if (table === 'profiles') tables.public_profiles = tables.profiles;
      if (table === 'listing_photos') out.forEach(function (ph) {
        var l = listing(ph.listing_id);
        if (l) l.listing_photos = l.listing_photos.filter(function (p) { return p.path !== ph.path; });
      });
    }
    if (table === 'listings') out.forEach(function (item) {
      if (method === 'POST') {
        discoveryAlert(item);
        for(const w of tables.wanted_posts.filter(x=>x.user_id===ME && !x.fulfilled && me0.notify_prefs?.wanted!==false)){
          if(matchesFor(w).some(l=>l.id===item.id)){
            const n={id:nextId(tables.notifications),user_id:ME,body:'New listing for your Looking For post "'+w.title+'": '+item.title,
              wanted_id:w.id,listing_id:item.id,kind:'wanted',read:false,created_at:iso()};
            tables.notifications.push(n);pushInsert('notifications',n);
          }
        }
      }
      if (method === 'PATCH') discoveryAlert(item, oldPrices.get(item.id));
    });
    persist();
    if (method === 'POST' && table === 'messages') out.forEach(function (m) { if (m.sender_id === ME && persona === 'student') replyLater(m); });
    // A new Looking For post: the real server pings likely students; do the same with sample people
    if (method === 'POST' && table === 'wanted_posts') out.forEach(function (w) {
      var asked = new Set();
      function ask(id, reason) {
        if (id === ME || asked.has(id)) return;
        asked.add(id);
        tables.wanted_pings.push({ wanted_id: w.id, user_id: id, reason: reason, created_at: w.created_at });
      }
      matchesFor(w).forEach(function (l) { ask(l.seller_id, 'listed'); });
      tables.profiles.forEach(function (person) {
        if (person.school === (w.school || me0.school) && person.course === me0.course &&
            parseInt(person.year_level, 10) > parseInt(me0.year_level, 10)) ask(person.id, 'course');
      });
      persist();
    });
    return out;
  }
  function listing(id) { return tables.listings.filter(function (l) { return l.id === +id; })[0]; }
  // Mirror the in-app search and price alerts for this tab's sample student.
  function discoveryAlert(l, oldPrice) {
    if (l.seller_id === ME || l.status !== 'active' ||
      tables.blocks.some(function (b) { return b.blocked_id === l.seller_id; })) return;
    var kind, body, prefs = me0.notify_prefs || {};
    if (oldPrice != null) {
      if (l.kind !== 'sell' || l.price_php >= oldPrice || (prefs.price_drops == null && prefs.saved === false) ||
          !tables.saves.some(function (s) { return s.user_id === ME && s.listing_id === l.id; })) return;
      kind = 'price_drops';
      body = 'Price drop: "' + l.title + '" from ₱' + oldPrice + ' to ₱' + l.price_php;
    } else {
      var sc = window.UC_SCHOOL_OF(l.school);
      var names = { supplies: 'school supplies', lab_art: 'lab & art', dorm: 'dorm & living' };
      var text = [l.title, names[l.category] || l.category, l.size, l.course_code, l.kind === 'sell' ? '' : l.kind,
        sc && sc.code, sc && sc.short].join(' ').toLowerCase();
      if (!tables.saved_searches.some(function (s) {
        var f = s.filters;
        return s.user_id === ME && s.alerts && (!f.only || sc && sc.code === f.campus) &&
          (f.category === 'all' || f.category === l.category) && (!f.kind || f.kind === l.kind) &&
          (!f.spec||f.spec===l.size)&&(!f.cond || f.cond === l.condition) && (!f.year || f.year === l.year_level) &&
          (!f.course || f.course.toLowerCase() === (l.program || '').trim().toLowerCase()) &&
          (!f.code || (l.course_code || '').toUpperCase().replace(/\s+/g, '').includes(f.code)) &&
          (f.min == null || (l.kind !== 'swap' && l.price_php >= f.min)) &&
          (f.max == null || (l.kind !== 'swap' && l.price_php <= f.max)) &&
          f.q.toLowerCase().split(/\s+/).every(function (word) { return text.includes(word); });
      })) return;
      kind = 'searches';
      body = 'New search match: ' + l.title;
    }
    if (prefs[kind] === false) return;
    var n = { id: nextId(tables.notifications), user_id: ME, kind: kind, body: body,
      listing_id: l.id, read: false, created_at: new Date().toISOString() };
    tables.notifications.push(n);
    pushInsert('notifications', n);
  }

  // Small browser approximation of db/matching.sql for the sample catalog.
  function matchesFor(w) {
    if (!w || w.fulfilled) return [];
    function words(text) {
      return (text.toLowerCase().match(/[a-z0-9]+/g) || []).map(function (word) {
        return word.length > 3 ? word.replace(/s$/, '') : word;
      }).filter(function (word) { return !/^(a|an|and|or|the|for|of|to|in|i|my|with)$/.test(word); });
    }
    var terms = words(w.title);
    var specific = terms.filter(function (word) { return !/^(book|textbook|uniform|set|size|new|used|item|school|need|want|find|buy)$/.test(word); });
    if (specific.length) terms = specific;
    function score(l) {
      const code=s=>(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
      if(code(w.course_code) && code(w.course_code)===code(l.course_code))return 100;
      var doc = words(l.title + ' ' + (l.course_code || '')+' '+(l.bundle||[]).map(p=>p.title).join(' '));
      return terms.filter(function (word) { return doc.includes(word); }).length;
    }
    return tables.listings.filter(function (l) {
      return l.status === 'active' && l.seller_id !== w.user_id &&
        (!w.school || l.school === w.school) && (!w.category || l.category === w.category) &&
        (w.max_price_php == null || (l.kind!=='swap' && l.price_php <= w.max_price_php)) && score(l);
    }).sort(function (a, b) { return score(b) - score(a) || Date.parse(b.bumped_at) - Date.parse(a.bumped_at); }).slice(0, 12);
  }

  function meetupMessage(m, action, body) {
    var c = tables.conversations.find(function (c) { return c.listing_id === m.listing_id && c.buyer_id === m.buyer_id; });
    var now = new Date().toISOString();
    if (!c) {
      c = { id: nextId(tables.conversations), listing_id: m.listing_id, buyer_id: m.buyer_id, seller_id: m.seller_id,
        created_at: now, listings: listing(m.listing_id) };
      tables.conversations.push(c);
    }
    var when = new Date(m.meet_at).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    var message = { id: nextId(tables.messages), conversation_id: c.id, sender_id: ME, meetup_id: m.id,
      body: body || 'Meetup ' + action + ': ' + m.spot + ', ' + when, created_at: now };
    tables.messages.push(message);
    persist();
    pushInsert('messages', message);
  }
  function cancelMeetups(id) {
    tables.meetups.forEach(function (m) {
      if (m.listing_id === id && (m.status === 'proposed' || m.status === 'accepted')) m.status = 'cancelled';
    });
  }
  // Mirror the server's reservation, pricing and availability rules for the isolated demo tab.
  const hour = 3600000, iso = (ms=0) => new Date(Date.now()+ms).toISOString();
  const activeTx = id => tables.transactions.find(t=>t.listing_id===id && ['reserved','meetup'].includes(t.status));
  const queue = id => tables.queue_entries.filter(q=>q.listing_id===id).sort((a,b)=>
    Date.parse(a.created_at)-Date.parse(b.created_at) || a.user_id.localeCompare(b.user_id));
  const due = l => l.status==='active' && Date.parse(l.availability_checked_at||l.bumped_at||l.created_at) <= Date.now()-14*24*hour;
  function reserve(l,who,offer) {
    l.status='reserved'; l.reserved_by=who;
    tables.offers.forEach(o=>{if (o.listing_id===l.id && o.status==='pending') o.status='declined';});
    const swap = offer?.offered_listing_id || offer?.offered?.id;
    tables.transactions.push({id:nextId(tables.transactions),listing_id:l.id,listing:l,item_title:l.title,
      seller_id:l.seller_id,buyer_id:who,kind:swap?'swap':l.kind,swap_listing_id:swap,
      price_php:!swap && l.kind==='sell' ? offer?.counter_php || offer?.amount_php || l.price_php : null,
      status:'reserved',hold_until:iso(24*hour),created_at:iso(),updated_at:iso()});
    const code=x=>(x||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
    const candidates=tables.semester_items.filter(s=>{
      if(s.user_id!==who||s.state!=='needed'||swap||l.kind==='swap'||(s.course_code&&code(s.course_code)!==code(l.course_code)))return false;
      const terms=s.title.toLowerCase().split(/\s+/),name=l.title.toLowerCase();
      return terms.every(w=>name.includes(w))||(s.course_code&&terms.some(w=>name.includes(w)));
    });
    if(candidates.length===1)Object.assign(candidates[0],{state:'reserved',deal_id:activeTx(l.id).id});
    return {state:'reserved',position:0};
  }
  function release(l) {
    const t=activeTx(l.id);
    if (t) Object.assign(t,{status:'cancelled',hold_until:null,updated_at:iso()});
    if(t)tables.semester_items.filter(s=>s.deal_id===t.id).forEach(s=>Object.assign(s,{state:'needed',deal_id:null}));
    cancelMeetups(l.id);
    const next=queue(l.id).find(({user_id})=>{
      if (user_id===l.seller_id || user_id===l.reserved_by) return false;
      const p=tables.profiles.find(person=>person.id===user_id);
      // Demo student profiles omit the role by default.
      if (!p || (p.role??'student')!=='student' || p.suspended) return false;
      return !tables.blocks.some(b=>
        ((b.blocker_id||ME)===l.seller_id && b.blocked_id===user_id) ||
        ((b.blocker_id||ME)===user_id && b.blocked_id===l.seller_id));
    });
    if (next) {
      tables.queue_entries=tables.queue_entries.filter(q=>q!==next);
      reserve(l,next.user_id);
    } else {l.status='active';l.reserved_by=null;}
  }
  function maybeExpire() {
    let changed=false;
    function notify(l,body) {
      const n={id:nextId(tables.notifications),user_id:ME,kind:'listings',body,listing_id:l.id,read:false,created_at:iso()};
      tables.notifications.push(n);
      if (sockets) pushInsert('notifications',n);
      changed=true;
    }
    for (const l of tables.listings) {
      const t=activeTx(l.id);
      if (t?.status==='reserved' && l.status==='reserved' && t.hold_until) {
        const left=Date.parse(t.hold_until)-Date.now();
        if (left<=0) { release(l); notify(l,'Reservation expired for “'+l.title+'”'); }
        else if (!t.warned_at && left<=hour) {t.warned_at=iso();notify(l,'Reservation ending soon for “'+l.title+'”');}
      }
      if (l.seller_id===ME && due(l) && (!l.availability_asked_at || Date.parse(l.availability_asked_at)<Date.now()-14*24*hour)) {
        l.availability_asked_at=iso();
        notify(l,'Is “'+l.title+'” still available? Check your listing.');
      }
    }
    if (changed) persist();
  }
  function sellerStats() {
    const completed=tables.transactions.filter(t=>t.seller_id===ME && t.status==='completed');
    return {completed:completed.length,sales:completed.reduce((sum,t)=>sum+(t.kind==='sell'?Number(t.price_php):0),0),
      items:tables.listings.filter(l=>l.seller_id===ME).map(l=>({id:l.id,due:due(l),
        saves:tables.saves.filter(s=>s.listing_id===l.id && s.user_id!==ME).length,
        offers:tables.offers.filter(o=>o.listing_id===l.id && o.status==='pending').length}))};
  }
  function negotiate(l,a) {
    if (l?.status!=='active') throw Error('This listing is no longer available.');
    const n=a.p_amount, mine=l.seller_id===ME;
    const pending=tables.offers.filter(o=>o.listing_id===l.id && o.status==='pending');
    if (a.p_action==='send') {
      const swap=listing(a.p_swap);
      if (mine || pending.some(o=>o.buyer_id===ME) || (a.p_swap?
        swap?.seller_id!==ME || swap.status!=='active' : l.kind!=='sell' || !Number.isInteger(n) || n<=0 || n>=l.price_php))
        throw Error('Check the offer and amount.');
      tables.offers.push({id:nextId(tables.offers),listing_id:l.id,buyer_id:ME,amount_php:n,offered_listing_id:a.p_swap,
        offered:swap && {id:swap.id,title:swap.title},created_at:iso(),status:'pending'});
    } else {
      const o=pending.find(o=>o.id===a.p_offer);
      if (!o || (!mine && o.buyer_id!==ME)) throw Error('Offer unavailable.');
      if (a.p_action==='withdraw' && !mine) o.status='withdrawn';
      else if (mine===!!o.counter_php) throw Error('Wait for the other student.');
      else if (a.p_action==='counter' && mine && n>o.amount_php && n<=l.price_php) o.counter_php=n;
      else if (a.p_action==='decline') o.status='declined';
      else if (a.p_action==='accept') {o.status='accepted';reserve(l,o.buyer_id,o);}
      else throw Error('Check the offer and amount.');
    }
    persist();
    return null;
  }
  function demoDeals(name,a,l) {
    if (name==='seller_stats') return sellerStats();
    if (name==='negotiate') return negotiate(l,a);
    if (name==='queue_position') return queue(l.id).findIndex(q=>q.user_id===ME)+1;
    if (name==='claim_listing') {
      if (l.status==='active') {const state=reserve(l,ME);persist();return state;}
      if (l.reserved_by===ME) return {state:'reserved'};
      if (!queue(l.id).some(q=>q.user_id===ME)) tables.queue_entries.push({listing_id:l.id,user_id:ME,created_at:iso()});
      persist();return {state:'queued',position:queue(l.id).length};
    }
    if (name==='arrival' || name==='confirm_handover') {
      const m=tables.meetups.find(x=>x.id===a.p_meetup && x.status==='accepted');
      if (!m || ![m.buyer_id,m.seller_id].includes(ME)) throw Error('Meetup unavailable.');
      if (name==='arrival') {meetupMessage(m,'update',a.p_update);return null;}
      if (m.seller_id!==ME || !tables.meetup_codes.some(c=>c.meetup_id===m.id && c.code===a.p_code.trim()))
        throw Error('That code does not match.');
      const item=listing(m.listing_id);
      Object.assign(activeTx(m.listing_id),{status:'completed',updated_at:iso(),handed_over_at:iso(),retail_snapshot:item.retail_php,item_title:item.title});
      const tx=tables.transactions.find(t=>t.listing_id===item.id&&t.status==='completed'&&t.buyer_id===m.buyer_id);
      tx.units=item.bundle?.length||1;
      tables.semester_items.filter(s=>s.deal_id===tx.id).forEach(s=>Object.assign(s,{state:'acquired',spent:tx.price_php||0,deal_id:null}));
      m.status='done';item.status='sold';
      tables.queue_entries=tables.queue_entries.filter(q=>q.listing_id!==m.listing_id);
      meetupMessage(m,'done','Handover confirmed. Item marked as sold.');
      return null;
    }
    if (!l) return;
    if (name==='check_listing' && l.seller_id===ME) l.availability_checked_at=iso();
    else if (name==='renew_listing' && l.seller_id===ME) l.bumped_at=iso();
    else if (name==='bump_view' && l.seller_id!==ME) l.views=(l.views||0)+1;
    else if (name==='release_reservation') {
      if (![l.seller_id,l.reserved_by].includes(ME)) throw Error('Not allowed');
      if (l.status!=='reserved') throw Error('This reservation is no longer active.');
      if ('p_expected_buyer' in a && (l.reserved_by??null)!==a.p_expected_buyer)
        throw Error('The reservation changed. Refresh and try again.');
      release(l);
    }
    else if (name==='set_listing_status') {
      if (l.seller_id!==ME) throw Error('Only the seller can change this listing');
      if (a.p_status==='active' && l.status==='reserved') release(l);
      else {
        l.status=a.p_status;
        if (l.status==='active') l.reserved_by=null;
        if (l.status!=='active') tables.offers.forEach(o=>{if (o.listing_id===l.id && o.status==='pending') o.status='declined';});
        if (l.status==='sold') {
          const t=activeTx(l.id);
          if (t) Object.assign(t,{status:'completed',hold_until:null,updated_at:iso()});
          cancelMeetups(l.id);
          tables.queue_entries=tables.queue_entries.filter(q=>q.listing_id!==l.id);
        }
      }
    } else return;
    persist();
    return null;
  }
  setInterval(maybeExpire, 30000);

  // These records belong to the disposable demo tab. Keep evidence out of the report list.
  function trustRPC(name,a) {
    const id=persona==='parent'?MARIA:ME, admin=page==='admin.html' && persona==='student';
    const who=uid=>tables.profiles.find(p=>p.id===uid);
    const part=row=>row && [row.buyer_id,row.seller_id].includes(id);
    const profile=who(id);
    const review=()=>{if (!admin) throw Error('Moderator access required.');};
    if (name==='seller_record') {
      const p=who(a.p_user);
      if (!p || p.suspended) return null;
      const closed=tables.transactions.filter(t=>t.seller_id===p.id && ['completed','cancelled'].includes(t.status));
      const delays=[], buyers=new Set();
      for (const c of tables.conversations.filter(c=>c.seller_id===p.id && c.buyer_id!==p.id)) {
        const history=tables.messages.filter(m=>m.conversation_id===c.id && !m.meetup_id).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at));
        const first=history.find(m=>m.sender_id===c.buyer_id);
        const reply=first && history.find(m=>m.sender_id===p.id && Date.parse(m.created_at)>=Date.parse(first.created_at));
        if (reply) {buyers.add(c.buyer_id);delays.push((Date.parse(reply.created_at)-Date.parse(first.created_at))/60000);}
      }
      delays.sort((a,b)=>a-b);
      const mid=delays.length/2;
      return {badge:p.verified?p.badge_method||'team':null,minutes:buyers.size<5?null:Math.round((delays[Math.floor(mid)]+delays[Math.ceil(mid)-1])/2),
        completion:closed.length<5?null:Math.round(100*closed.filter(t=>t.status==='completed' && t.handed_over_at).length/closed.length)};
    }
    if (name==='file_report') {
      const m=tables.meetups.find(m=>m.id===a.p_meetup),t=tables.transactions.find(t=>t.id===a.p_tx);
      if (persona!=='student' || a.p_tx && !part(t) || a.p_meetup && !part(m) ||
          m && t && (m.listing_id!==t.listing_id || m.buyer_id!==t.buyer_id || m.seller_id!==t.seller_id)) throw Error('Choose your own deal.');
      if (a.p_reason==='No-show at meetup') {
        if (m?.status!=='accepted' || Date.parse(m.meet_at)>Date.now()) throw Error('Report a missed meetup after its confirmed time.');
        if (tables.reports.some(r=>r.meetup_id===m.id && r.reporter_id===id && r.reason===a.p_reason)) throw Error('You already reported this missed meetup.');
      }
      if (['Deal dispute','Item not as described'].includes(a.p_reason) && !t) throw Error('Open the deal to report this problem.');
      const deal=t||m, l=listing(deal?.listing_id||a.p_listing);
      const target=deal?(deal.buyer_id===id?deal.seller_id:deal.buyer_id):l?.seller_id||a.p_user;
      if (!who(target) || target===id) throw Error('Choose another student.');
      const rid=nextId(tables.reports);
      if (a.p_image) {
        if (a.p_image.length>2097152 || !['image/png','image/jpeg','image/webp'].includes(a.p_mime)) throw Error('Choose a smaller PNG, JPEG or WebP.');
        (tables.reportEvidence ||= {})[rid]={image:a.p_image,mime:a.p_mime};
      }
      tables.reports.push({id:rid,reporter_id:id,reported_user_id:target,listing_id:l?.id||null,listings:l?{id:l.id,status:l.status,title:l.title}:null,
        reason:a.p_reason,details:a.p_details,transaction_id:t?.id,meetup_id:m?.id,meetup_time:m?.meet_at,meetup_spot:m?.spot,has_evidence:!!a.p_image,status:'open',created_at:iso()});
      persist();return rid;
    }
    if (name==='report_image') {
      const r=tables.reports.find(r=>r.id===a.p_report);
      return r && (admin || r.reporter_id===id)?tables.reportEvidence?.[r.id]||null:null;
    }
    if (name==='admin_set_report') {
      review();
      const r=tables.reports.find(r=>r.id===a.p_report);
      if (!r || !['open','reviewing'].includes(r.status) || !['reviewing','resolved','dismissed'].includes(a.p_status)) throw Error('Report unavailable.');
      Object.assign(r,{status:a.p_status,reviewed_at:iso()});
      tables.notifications.push({id:nextId(tables.notifications),body:'Report #'+r.id+' is now '+r.status+'.',user_id:r.reporter_id,read:false,created_at:iso()});
      persist();return null;
    }
    if (name==='admin_remove_listing') {
      review();listing(a.p_listing).status='removed';
      tables.reports.filter(r=>r.listing_id===a.p_listing).forEach(r=>{r.status='resolved';if(r.listings)r.listings.status='removed';});
      persist();return null;
    }
    if (name==='review_badge') {
      review();
      const application=tables.verification_requests.find(x=>x.id===a.p_request && x.status==='pending');
      if (!application) throw Error('This request is no longer pending.');
      const p=who(application.user_id);
      if (a.p_approve) {
        if (p.suspended || UC_SCHOOL_OF_EMAIL(application.school_email)?.name!==p.school) throw Error('This email does not match the campus.');
        p.verified=true;p.badge_method='team';
      }
      application.status=a.p_approve?'approved':'rejected';
      persist();return null;
    }
    if (name==='admin_set_user') {
      review();const p=who(a.p_user);
      if (a.p_suspended!=null) p.suspended=a.p_suspended;
      if (a.p_verified!=null) {p.verified=a.p_verified;p.badge_method=p.verified?'team':null;}
      if (a.p_verified) tables.verification_requests.filter(r=>r.user_id===a.p_user && r.status==='pending')
        .forEach(r=>{r.status='approved';});
      persist();return null;
    }
    if (name==='request_review') {
      if (profile.verified || tables.verification_requests.some(x=>x.user_id===id && x.status==='pending')) throw Error('Your account is verified or already in review.');
      if (!/^[^@\s]+@[^@\s]+$/.test(a.p_email) || UC_SCHOOL_OF_EMAIL(a.p_email)?.name!==profile.school) throw Error('Use a school email that matches your profile campus.');
      tables.verification_requests.push({id:nextId(tables.verification_requests),user_id:id,status:'pending',created_at:iso(),school_email:a.p_email,note:a.p_note});
      persist();return null;
    }
    if (name==='campus_pickups') return (tables.pickups||[]).map(({id,school,spot,checked_at})=>({id,school,spot,checked_at}));
    if (name==='manage_pickup') {
      review();const spots=tables.pickups||=[];
      if (a.p_remove) tables.pickups=spots.filter(s=>s.id!==a.p_remove);
      else {
        if (!UC_SCHOOL_BY_NAME(a.p_school) || a.p_spot?.trim().length<2 || a.p_note?.trim().length<5) throw Error('Check the campus details.');
        const item={school:a.p_school,spot:a.p_spot,checked_at:iso(),review_note:a.p_note};
        const existing=spots.find(s=>s.school===item.school && s.spot===item.spot);
        if (existing) Object.assign(existing,item); else spots.push({...item,id:nextId(spots)});
      }
      persist();return null;
    }
    if(name==='market_pulse'){
      const needs=tables.wanted_posts.filter(w=>!w.fulfilled&&!tables.blocks?.some(b=>b.blocked_id===w.user_id));
      function tally(list,name,fn){
        const counts=new Map();
        list.forEach(x=>{const k=fn(x);if(k)counts.set(k,(counts.get(k)||0)+1)});
        return [...counts].map(([k,n])=>({[name]:k,n})).sort((a,b)=>b.n-a.n);
      }
      const prices=[],perCategory=new Map();
      for(const t of tables.transactions){
        const l=listing(t.listing_id);
        if(l?.school!==a.p_school||t.status!=='completed'||!t.handed_over_at||Date.parse(t.handed_over_at)<Date.now()-90*24*hour||t.kind!=='sell'||!t.price_php||t.units>1)continue;
        const group=perCategory.get(l.category)||[];group.push(t);perCategory.set(l.category,group);
      }
      for(const [category,group] of perCategory){
        if(new Set(group.map(t=>t.listing_id)).size<5||new Set(group.map(t=>t.seller_id)).size<3)continue;
        const values=group.map(t=>t.price_php);prices.push({category,low:Math.min(...values),high:Math.max(...values),n:values.length});
      }
      return {prices,campuses:tally(needs,'school',w=>w.school),demand:tally(needs.filter(w=>!w.school||w.school===a.p_school),'label',w=>w.title.toLowerCase()).slice(0,6)};
    }
    if(name==='meetup_options'){
      const l=listing(+a.p_listing);
      let m=tables.meetups.find(x=>x.listing_id===l.id&&['proposed','accepted'].includes(x.status));
      if(l.status!=='reserved'||![l.seller_id,l.reserved_by].includes(id)||(m?.id??null)!==a.p_expected||(m?.choice_key??null)!==a.p_key)throw Error('The schedule changed. Refresh and try again.');
      if(a.p_action==='suggest'){
        const times=a.p_times;
        if(!times?.length||times.length>3||new Set(times).size!==times.length||times.some(t=>!(Date.parse(t)>Date.now()&&Date.parse(t)<=Date.now()+365*24*hour)))throw Error('Choose distinct future times and a pickup spot.');
        if(m?.status!=='accepted'){
          const next=rpc('propose_meetup',{...a,p_at:times[0]});m=tables.meetups.find(x=>x.id===next);
        }
        Object.assign(m,{choices:times,choice_spot:a.p_spot,suggested_by:id,choice_key:crypto.randomUUID()});
        meetupMessage(m,'update','Pickup options available. Open the listing to review the times.');
      }else{
        if(!m?.choice_key)throw Error('Options unavailable.');
        if(a.p_action==='choose'){
          if(m.suggested_by===id||!m.choices.includes(a.p_time)||Date.parse(a.p_time)<=Date.now())throw Error('Choose an available time from the other student.');
          Object.assign(m,{meet_at:a.p_time,spot:m.choice_spot});rpc('accept_meetup',{p_meetup:m.id});
        }else if(a.p_action==='dismiss'){
          if(m.status==='proposed')rpc('cancel_meetup',{p_meetup:m.id});
        }else throw Error('Options unavailable.');
        Object.assign(m,{choices:null,choice_spot:null,suggested_by:null,choice_key:null});
      }
      persist();return m.id;
    }
    if (name==='semester_matches') {
      return Object.fromEntries(tables.semester_items.filter(s=>s.user_id===id && s.state==='needed').map(s=>
        [s.id,matchesFor({...s,max_price_php:s.budget}).slice(0,4)]));
    }
    if (name==='device_settings') {
      tables.devices||={};
      if(a.p_action==='save')tables.devices[id]={start:a.p_from,end:a.p_to};
      if(a.p_action==='remove')delete tables.devices[id];
      persist();return tables.devices[id]||null;
    }
    if(name==='admin_stats'){
      review();
      const students=tables.profiles.filter(p=>p.role!=='guardian');
      return {users:students.length,verified:students.filter(p=>p.verified).length,
        active_listings:tables.listings.filter(l=>l.status==='active').length,reserved_listings:tables.listings.filter(l=>l.status==='reserved').length,
        sold_listings:tables.listings.filter(l=>l.status==='sold').length,completed_transactions:tables.transactions.filter(t=>t.handed_over_at).length,
        cancelled_transactions:tables.transactions.filter(t=>t.status==='cancelled').length,open_reports:tables.reports.filter(r=>['open','reviewing'].includes(r.status)).length,
        pending_verifications:tables.verification_requests.filter(r=>r.status==='pending').length,messages:tables.messages.length};
    }
    if(name==='campus_trends'){
      const counts=new Map();
      for(const s of tables.saves){
        const item=listing(s.listing_id);
        if(item && item.seller_id!==id && s.user_id!==item.seller_id && item.school===profile.school && item.status==='active' && Date.parse(s.created_at)>=Date.now()-168*hour)
          counts.set(item.id,(counts.get(item.id)||0)+1);
      }
      return [...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)).slice(0,4);
    }
    if(name==='campus_stats'){
      review();
      const counts=values=>values.reduce((out,v)=>{out[v]=(out[v]||0)+1;return out;},Object.create(null));
      const closed=tables.transactions.filter(t=>t.status==='completed' && t.handed_over_at);
      const priced=closed.filter(t=>t.kind!=='swap' && t.retail_snapshot!=null);
      const open=tables.wanted_posts.filter(w=>!w.fulfilled);
      const recent=r=>Date.parse(r.updated_at||r.created_at)>=Date.now()-720*hour;
      const users=new Set([...tables.messages.filter(recent).map(m=>m.sender_id),...tables.wanted_posts.filter(recent).map(w=>w.user_id),
        ...tables.listings.filter(recent).map(l=>l.seller_id),...tables.transactions.filter(recent).flatMap(t=>[t.buyer_id,t.seller_id])]);
      return {campuses:counts(tables.profiles.filter(p=>users.has(p.id)&&!p.suspended&&p.role!=='guardian').map(p=>p.school)),
        categories:counts(tables.listings.filter(l=>l.status==='active').map(l=>l.category)),requests:counts(open.map(w=>w.title)),
        unfilled:open.length,handovers:closed.length,units:closed.reduce((n,t)=>n+(t.listing?.bundle?.length||1),0),
        priced:priced.length,savings:priced.reduce((n,t)=>n+Math.max(0,t.retail_snapshot-(t.price_php||0)),0)};
    }
    if (name==='my_export') {
      const clean=({listing,listings,offered,passcode,code,...rest})=>rest;
      const data={exported_at:iso(),email:profile.email,profile:{...profile},meetups:tables.meetups.filter(part).map(clean),transactions:tables.transactions.filter(part).map(clean)};
      delete data.profile.is_admin;
      for (const [table,col] of Object.entries({listing_boosts:'seller_id',semester_items:'user_id',listings:'seller_id',messages:'sender_id',offers:'buyer_id',reports:'reporter_id',saves:'user_id',saved_searches:'user_id',
        verification_requests:'user_id',vouches:'voucher_id',blocks:'blocker_id',queue_entries:'user_id',wanted_posts:'user_id',wanted_replies:'user_id',notifications:'user_id',guardian_alerts:'guardian_id'}))
        data[table]=(tables[table]||[]).filter(r=>r[col]===id).map(clean);
      return data;
    }
  }

  function rpc(name, args) {
    args = args || {};
    const trust=trustRPC(name,args);
    if (trust!==undefined) return trust;
    var l = args.p_listing && listing(args.p_listing);
    var deal = demoDeals(name,args,l);
    if (deal !== undefined) return deal;
    if (name === 'wanted_matches') return matchesFor(tables.wanted_posts.find(function (w) { return w.id === +args.p_wanted; }));
    if (name === 'propose_meetup' && l) {
      cancelMeetups(l.id);
      var prior = activeTx(l.id);
      if (prior && prior.status==='meetup') Object.assign(prior,{status:'reserved',hold_until:iso(24*hour),warned_at:null});
      var proposal = { id: nextId(tables.meetups), listing_id: l.id, seller_id: l.seller_id, buyer_id: l.reserved_by,
        status: 'proposed', proposed_by: ME, spot: args.p_spot, meet_at: args.p_at, created_at: new Date().toISOString() };
      tables.meetups.push(proposal);
      tables.meetup_codes.push({meetup_id:proposal.id,code:'482913'});
      meetupMessage(proposal, 'proposed');
      return proposal.id;
    }
    if (name === 'cancel_meetup' || name === 'accept_meetup') {
      var m = tables.meetups.find(function (m) { return m.id === +args.p_meetup; });
      if (!m) return null;
      m.status = name === 'cancel_meetup' ? 'cancelled' : 'accepted';
      var t = activeTx(m.listing_id);
      if (t && m.status==='accepted') Object.assign(t,{status:'meetup',hold_until:null,updated_at:iso()});
      else if (t && t.status==='meetup') Object.assign(t,{status:'reserved',hold_until:iso(24*hour),warned_at:null,updated_at:iso()});
      meetupMessage(m, m.status);
      return null;
    }
    if (name === 'is_admin') return page === 'admin.html';
    if (name === 'queue_count' && args.p_listing) return tables.queue_entries.filter(function (q) { return q.listing_id === +args.p_listing; }).length;
    return name in rpcs ? rpcs[name] : null;
  }

  // ---------- photos the judge adds (kept small, in this tab only) ----------
  var imgs = {};
  try { imgs = JSON.parse(ss.get('pasau-demo-img') || '{}'); } catch (e) {}
  function keepPhoto(path, blob) {
    return new Promise(function (res) {
      if (!blob || !/^image\//.test(blob.type || '')) return res();
      var u = URL.createObjectURL(blob), im = new Image();
      im.onload = function () {
        var s = Math.min(1, 640 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        imgs[path.split('/').pop()] = c.toDataURL('image/jpeg', 0.8);
        ss.set('pasau-demo-img', JSON.stringify(imgs)); res();
      };
      im.onerror = function () { res(); };
      im.src = u;
    });
  }
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.src.indexOf('/demo/sb/storage/') > -1) { var d = imgs[decodeURIComponent(t.src.split('/').pop())]; if (d) t.src = d; }
  }, true);

  // ---------- fetch: every database call is answered here ----------
  var realFetch = window.fetch.bind(window);
  function reply(body, status, headers) {
    return Promise.resolve(new Response(body === undefined || status === 204 ? null : JSON.stringify(body), { status: status || 200, headers: Object.assign({ 'content-type': 'application/json' }, headers || {}) }));
  }
  function handle(href, init) {
    var url = new URL(href), method = (init.method || 'GET').toUpperCase();
    var hd = new Headers(init.headers || {}), p = url.pathname.slice(url.pathname.indexOf('/demo/sb') + 8);
    var body = init.body;
    function json() { try { return typeof body === 'string' ? JSON.parse(body || '{}') : {}; } catch (e) { return {}; } }
    if (p.indexOf('/storage/v1/object/') === 0) {
      if (method === 'DELETE') {
        (json().prefixes || []).forEach(function (path) { delete imgs[path.split('/').pop()]; });
        ss.set('pasau-demo-img', JSON.stringify(imgs));
        return reply([]);
      }
      var path = decodeURIComponent(p.replace(/^\/storage\/v1\/object\/(public\/)?[^/]+\//, ''));
      var blob = body instanceof Blob ? body : body instanceof FormData ? (function () { var f = null; body.forEach(function (v) { if (v instanceof Blob) f = v; }); return f; })() : null;
      return keepPhoto(path, blob).then(function () { return reply({ Key: path, Id: path }); });
    }
    if (p.indexOf('/auth/v1/') === 0) {
      var ep = p.slice(9);
      if (ep === 'user') return persona === 'visitor' ? reply({ msg: 'no session' }, 401) : reply(userObj());
      if (ep === 'logout') { setPersona('visitor'); return reply(undefined, 204); }
      if (ep === 'signup') { var b = json(); return reply({ id: 'demo-new', email: b.email, aud: 'authenticated', role: '', identities: [{ id: 'x' }], user_metadata: b.data || {}, created_at: new Date().toISOString(), confirmation_sent_at: new Date().toISOString() }); }
      if (ep === 'otp' || ep === 'recover' || ep === 'resend') return reply({});
      if (ep === 'verify' || ep.indexOf('token') === 0) {
        if (url.searchParams.get('grant_type') === 'refresh_token' && persona === 'visitor') return reply({ error: 'invalid_grant', error_description: 'Signed out' }, 400);
        if (persona === 'visitor') setPersona(page === 'family.html' ? 'parent' : 'student');
        return reply(session());
      }
      if (/^factors\/[^/]+\/challenge/.test(ep)) return reply({ id: 'c1', type: 'totp', expires_at: nowS() + 300 });
      if (/^factors\/[^/]+\/verify/.test(ep)) { ss.set('pasau-demo-2fa', '1'); return reply(session()); }
      if (/^factors\/[^/]+$/.test(ep) && method === 'DELETE') { try { sessionStorage.removeItem('pasau-demo-2fa'); } catch (e) {} return reply({ id: 'f1' }); }
      if (ep.indexOf('factors') === 0) return reply({ id: 'f2', type: 'totp', friendly_name: 'PasaU', totp: { qr_code: D.qr, secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/PasaU:andrea.santos@students.uc-bcf.edu.ph?secret=JBSWY3DPEHPK3PXP&issuer=PasaU' } });
      return reply({});
    }
    if (p.indexOf('/rest/v1/') === 0) maybeExpire();
    if (p.indexOf('/rest/v1/rpc/') === 0) {
      try { return reply(rpc(p.slice(13), json())); }
      catch(e) { return reply({message:e.message},400); }
    }
    if (p.indexOf('/rest/v1/') === 0) {
      var table = p.slice(9), single = (hd.get('accept') || '').indexOf('vnd.pgrst.object') > -1;
      if (method === 'GET' || method === 'HEAD') {
        var all = query(table, new URL(url.href.replace(/[?&](limit|offset)=[^&]*/g, ''))), rows = query(table, url);
        var range = { 'content-range': rows.length ? '0-' + (rows.length - 1) + '/' + all.length : '*/' + all.length };
        if (method === 'HEAD') return reply(undefined, 200, range);
        if (single) return rows.length ? reply(rows[0], 200, range) : reply({ code: 'PGRST116', message: 'no rows' }, 406);
        return reply(rows, 200, range);
      }
      var out = write(table, method, url, json());
      if (single) return reply(out[0] || null, out.length ? 200 : 406);
      return reply(out, method === 'POST' ? 201 : 200);
    }
    if (p==='/functions/v1/delete-account' && method==='POST' && json().confirm==='DELETE') return reply({message:'Account deleted.'});
    if (p.indexOf('/functions/v1/') === 0) return reply({});
    return reply({}, 404);
  }
  window.fetch = function (input, init) {
    var href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (href.indexOf('/demo/sb/') > -1 && href.indexOf('/storage/v1/object/public/') < 0) return handle(href, init || {});
    if (/supabase\.co\//.test(href)) return reply({ message: 'Demo mode: the real database is switched off' }, 503);
    return realFetch(input, init);
  };

  // ---------- live updates: a pretend realtime server, so chats and alerts arrive as they happen ----------
  var sockets = [], bindId = 0;
  function FakeSocket(u) {
    var s = this; s.url = String(u); s.readyState = 0; s.topics = {};
    sockets.push(s);
    setTimeout(function () { s.readyState = 1; if (s.onopen) s.onopen({}); }, 20);
  }
  FakeSocket.prototype.send = function (raw) {
    var m; try { m = JSON.parse(raw); } catch (e) { return; }
    var s = this, out = { status: 'ok', response: {} };
    if (m.event === 'phx_join') {
      var pc = ((m.payload || {}).config || {}).postgres_changes || [];
      s.topics[m.topic] = pc.map(function (b) { return Object.assign({ id: ++bindId }, b); });
      out.response = { postgres_changes: s.topics[m.topic] };
    } else if (m.event === 'phx_leave') delete s.topics[m.topic];
    setTimeout(function () { if (s.onmessage && s.readyState === 1) s.onmessage({ data: JSON.stringify({ topic: m.topic, event: 'phx_reply', payload: out, ref: m.ref }) }); }, 10);
  };
  FakeSocket.prototype.close = function () { this.readyState = 3; sockets.splice(sockets.indexOf(this), 1); if (this.onclose) this.onclose({ code: 1000, reason: '' }); };
  FakeSocket.prototype.addEventListener = FakeSocket.prototype.removeEventListener = function () {};
  function pushInsert(table, row) {
    sockets.forEach(function (s) {
      Object.keys(s.topics).forEach(function (topic) {
        var ids = s.topics[topic].filter(function (b) {
          if (b.table !== table || (b.event !== 'INSERT' && b.event !== '*')) return false;
          var f = /^(\w+)=eq\.(.*)$/.exec(b.filter || '');
          return !f || String(row[f[1]]) === f[2];
        }).map(function (b) { return b.id; });
        if (!ids.length || !s.onmessage) return;
        s.onmessage({ data: JSON.stringify({ topic: topic, event: 'postgres_changes', ref: null,
          payload: { ids: ids, data: { schema: 'public', table: table, type: 'INSERT', commit_timestamp: row.created_at, columns: [], record: row, errors: null } } }) });
      });
    });
  }
  // The other student answers a moment after the judge sends a message
  var REPLIES = ['Hi! Yes, it’s still available.', 'Sure! I can meet you at the {spot} tomorrow after class.', 'Great, see you there! Message me if anything changes.', 'Thanks! 😊'];
  function replyLater(m) {
    var c = tables.conversations.filter(function (x) { return x.id === m.conversation_id; })[0];
    if (!c) return;
    var other = c.buyer_id === ME ? c.seller_id : c.buyer_id, l = c.listings || listing(c.listing_id) || {};
    var who = tables.profiles.filter(function (p) { return p.id === other; })[0] || {};
    var said = tables.messages.filter(function (x) { return x.conversation_id === c.id && x.bot; }).length;
    setTimeout(function () {
      var now = new Date().toISOString();
      var r = { id: nextId(tables.messages), conversation_id: c.id, sender_id: other, body: REPLIES[Math.min(said, REPLIES.length - 1)].replace('{spot}', (l.pickup_spot || 'library lobby').toLowerCase()), created_at: now, bot: true };
      var n = { id: nextId(tables.notifications), user_id: ME, kind: 'chat', body: 'New message from ' + (who.display_name || 'a student') + ' about "' + (l.title || 'your listing') + '"', listing_id: c.listing_id, read: false, created_at: now };
      tables.messages.push(r); tables.notifications.push(n); persist();
      pushInsert('messages', r); pushInsert('notifications', n);
      document.dispatchEvent(new CustomEvent('pasau-demo:reply', { detail: r }));
    }, 2200);
  }
  var RealWS = window.WebSocket;
  window.WebSocket = function (u, pr) {
    if (String(u).indexOf('/demo/sb/') < 0 && !/supabase\.co/.test(String(u))) return new RealWS(u, pr);
    return new FakeSocket(u);
  };
  ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k, i) { window.WebSocket[k] = i; });

  window.PasaUDemo = {
    boosts: window.createDemoBoosts?.({tables, me: ME, student: () => persona === 'student', listing, persist}),
    setPersona: function (p) { setPersona(p); syncSession(); },
    persona: function () { return persona; },
    photo: function (path) { return imgs[path.split('/').pop()]; },
    page: page
  };
})();
