/* Search subscriptions and listing discovery. Stored searches are private to the signed-in student. */
window.PasaDiscovery = function (context) {
  'use strict';
  var { UC, db, h, sheet, icon, spotCard, categories, read, restore } = context;
  var manager = sheet(), manualShare = sheet(), toast = UC.toast;
  var user = function () { return UC.user() && UC.user().id; };

  function action(label, fn, cls) {
    return h('button', { type: 'button', class: cls || 'pill light small', text: label, onclick: fn });
  }
  function campus(code) { return window.UC_SCHOOL_OF(code); }
  function askMatch() {
    return action(window.PASAU_LOCKED ? 'Browse PasaMatch' : 'Ask PasaMatch', function () {
      var state = read(), params = new URLSearchParams();
      if (!window.PASAU_LOCKED) {
        if (state.invalid) { toast('Check your price filters first.'); UC.openFilters(); return; }
        if (state.q) params.set('need', state.q.slice(0, 60));
        if (categories[state.category]) params.set('cat', state.category);
        if (state.kind === 'free') params.set('max', '0');
        else if (state.max != null) params.set('max', String(Math.min(state.max, 1000000)));
        var sc = campus(state.campus);
        params.set('school', sc ? sc.name : '');
      }
      location.href = 'unimatch.html' + (params.size ? '?' + params : '');
    }, 'pill ghost ask-match');
  }

  function description(f) {
    var sc = campus(f.campus);
    return [f.q && '“' + f.q + '”', categories[f.category], f.course, f.code, f.year, f.cond, f.spec,
      { free: 'Free', swap: 'Swap', sell: 'For sale' }[f.kind],
      f.min != null && 'From ₱' + f.min, f.max != null && 'Up to ₱' + f.max,
      sc ? window.UC_SCHOOL_LABEL(sc) + (f.only ? ' only' : ' first · all campuses') : 'All campuses'
    ].filter(Boolean).join(' · ');
  }
  function openSearches() {
    var uid = user();
    if (!uid) { UC.openLogin(); return; }
    manager.dlg.dataset.owner = uid;
    var f = read(), notice = h('p', { class: 'muted', role: 'status' });
    var list = h('div', { class: 'search-list' });
    var current = h('div', { class: 'search-current' });
    var canSave = !f.invalid && f.category !== 'saved' && (f.q || f.only || f.category !== 'all' ||
      f.course || f.code || f.year || f.kind || f.cond || f.spec || f.min != null || f.max != null);
    delete f.invalid;
    var trigger = action('Save search', save, 'pill small');
    var alertBox = h('input', { type: 'checkbox', checked: true });
    var prefs = h('a', { href: 'profile.html#settings', text: 'Notification settings', class: 'linkish' });
    if (canSave) {
      current.append(h('strong', { text: description(f) }),
        h('label', { class: 'check' }, [alertBox, 'Alert me in PasaU when new listings match']), trigger);
    } else current.append(h('p', { text: 'Enter a search or choose a filter in the marketplace to save a new search.' }));
    manager.open('Saved searches', [current, notice, list, prefs]);
    var rows = [];
    var key = function (filters) { return JSON.stringify(filters, Object.keys(filters).sort()); };
    function busy(value) {
      list.inert = value;
      current.hidden = rows.some(function (row) { return key(row.filters) === key(f); });
      trigger.disabled = value || current.hidden;
      alertBox.disabled = value;
    }
    function draw() {
      list.replaceChildren();
      if (!rows.length) list.append(h('p', { class: 'muted', text: 'No saved searches yet.' }));
      rows.forEach(function (row) {
        var run = action(description(row.filters), function () {
          manager.close();
          restore(row.filters);
        }, 'search-run');
        var toggle = action(row.alerts ? 'Pause alerts' : 'Turn on alerts', function () { change(row, false); });
        var remove = action('Remove', function () { change(row, true); }, 'linkish');
        list.append(h('div', { class: 'search-entry' }, [run, h('div', { class: 'search-actions' },
          [h('span', { text: row.alerts ? 'Alerts on' : 'Paused', class: row.alerts ? 'verified' : 'muted' }), toggle, remove])]));
      });
      busy(false);
    }
    async function save() {
      if (user() !== uid || trigger.disabled) return;
      busy(true);
      var r = await db.from('saved_searches').insert({ user_id: uid, filters: f, alerts: alertBox.checked }).select('*').single();
      if (user() !== uid) return;
      if (r.error || !r.data) {
        notice.textContent = r.error && r.error.code === '23505' ? 'This search is already saved.' : 'Couldn’t save this search. Please try again.';
        busy(false); return;
      }
      rows.unshift(r.data);
      notice.textContent = 'Search saved. Select its name to run it again.';
      draw();
    }
    async function change(row, remove) {
      if (user() !== uid) return;
      busy(true);
      var table = db.from('saved_searches');
      var r = await (remove ? table.delete() : table.update({ alerts: !row.alerts }))
        .eq('user_id', uid).eq('id', row.id).select('id').single();
      if (r.error || !r.data) { notice.textContent = 'Couldn’t update the search. Please try again.'; busy(false); return; }
      if (remove) rows = rows.filter(function (x) { return x !== row; });
      else row.alerts = !row.alerts;
      notice.textContent = remove ? 'Search removed.' : row.alerts ? 'Alerts turned on.' : 'Alerts paused.';
      draw();
    }
    busy(true);
    notice.textContent = 'Loading searches…';
    db.from('saved_searches').select('*').eq('user_id', uid).order('created_at', { ascending: false }).then(function (r) {
      if (user() !== uid) return;
      if (r.error) {
        notice.textContent = 'Saved searches are unavailable right now. Your other filters still work.';
        list.append(action('Try again', openSearches)); list.inert = false; return;
      }
      rows = r.data || [];
      notice.textContent = rows.length ? 'Choose a search to run it again.' : '';
      draw();
    });
  }
  var manage = action('Saved searches', openSearches, 'linkish manage-searches');
  document.getElementById('f-more').append(manage);
  document.querySelectorAll('[data-searches]').forEach(function (b) { b.onclick = openSearches; });
  UC.saveSearchButton = function () {
    var b = action('Save search', openSearches, 'afchip save-query');
    b.prepend(icon('M6 4h12v17l-6-4-6 4z'));
    return b;
  };
  var deepLink = new URL(location.href);
  if (deepLink.searchParams.has('searches')) {
    deepLink.searchParams.delete('searches');
    history.replaceState(history.state, '', deepLink);
    db.auth.getSession().then(function (result) {
      if (!result.data.session) { UC.openLogin(); return; }
      if (user()) openSearches();
      else document.addEventListener('uc:user', function ready(e) {
        if (e.detail) { document.removeEventListener('uc:user', ready); openSearches(); }
      });
    });
  }

  // Keep only listing IDs on this device. Demo data stays in the demo tab.
  var recent = document.getElementById('recent-items'), rail = document.getElementById('recent-items-row');
  var demo = false;
  try { demo = !!sessionStorage.getItem('pasau-demo'); } catch (e) {}
  function historyKey() { return 'pasau-viewed:' + (user() || 'guest'); }
  function ids() {
    try {
      var values = JSON.parse((demo ? sessionStorage : localStorage).getItem(historyKey()) || '[]');
      return Array.isArray(values) ? values.filter(Number.isSafeInteger) : [];
    } catch (e) { return []; }
  }
  function allowed(l) {
    return l && !UC.blocked[l.seller_id] && (!UC.onlyCampus || (campus(l.school) || {}).code === UC.campus);
  }
  function drawRecent() {
    var items = ids().map(function (id) { return UC.listings[id]; }).filter(allowed);
    rail.replaceChildren.apply(rail, items.map(spotCard));
    recent.hidden = !items.length;
  }
  function remember(l) {
    if (!allowed(l)) return;
    var last = [l.id].concat(ids().filter(function (id) { return id !== l.id; })).slice(0, 12);
    try { (demo ? sessionStorage : localStorage).setItem(historyKey(), JSON.stringify(last)); } catch (e) { return; }
    drawRecent();
  }
  ['uc:campus', 'uc:blocks', 'uc:listings', 'uc:user'].forEach(function (event) { document.addEventListener(event, drawRecent); });
  document.addEventListener('uc:user', function () { if (manager.dlg.open && manager.dlg.dataset.owner !== user()) manager.close(); });
  document.getElementById('clear-history').onclick = function () {
    try { (demo ? sessionStorage : localStorage).removeItem(historyKey()); Campus.clear(); } catch (e) { toast('Couldn’t clear this device’s history.'); return; }
    drawRecent(); toast('Viewing history cleared.');
  };
  document.querySelector('[data-viewed]').onclick = function () {
    drawRecent();
    if (recent.hidden) toast('No recently viewed items here yet.');
    else recent.scrollIntoView({ block: 'start' });
  };
  function similar(l) {
    var candidates = Object.values(UC.listings).filter(function (other) {
      return other.id !== l.id && other.status === 'active' && other.seller_id !== user() &&
        allowed(other) && (other.category === l.category || (l.course_code && l.course_code === other.course_code));
    });
    if (!candidates.length) return null;
    function score(item) {
      return (l.course_code && item.course_code === l.course_code ? 8 : 0) + (l.category === item.category ? 4 : 0) +
        (l.school === item.school ? 2 : 0) + (l.kind === item.kind ? 1 : 0);
    }
    candidates.sort(function (a, b) {
      return score(b) - score(a) || Math.abs(a.price_php - l.price_php) - Math.abs(b.price_php - l.price_php) || b.id - a.id;
    });
    return h('section', { class: 'similar' }, [h('h3', { text: 'Similar listings' }),
      h('div', { class: 'spot-row', role: 'list' }, candidates.slice(0, 4).map(spotCard))]);
  }
  function share(l) {
    var url = new URL(demo ? 'judges.html?explore' : 'index.html', location.href);
    url.searchParams.set('open', l.id);
    var b = action('Share', async function () {
      if (navigator.share) {
        try { await navigator.share({ title: l.title, text: l.title + ' · PasaU', url: url.href }); return; }
        catch (err) { if (err.name === 'AbortError') return; }
      }
      try {
        await navigator.clipboard.writeText(url.href);
        b.lastChild.textContent = 'Copied!';
        setTimeout(function () { b.lastChild.textContent = 'Share'; }, 2400);
      }
      catch (e) {
        var input = h('input', { readOnly: true, value: url.href, 'aria-label': 'Listing link' });
        manualShare.open('Share listing', [input, h('p', { text: 'Copy the link and paste it into your chat.' })]);
        input.focus(); input.select();
      }
    }, 'pill light small share-listing');
    b.prepend(icon('M12 15V3m-4 4 4-4 4 4M5 11v9h14v-9'));
    return b;
  }
  return { remember: remember, similar: similar, share: share, askMatch: askMatch };
};
