/* Shared marketplace navigation and category icons. */
(function () {
  'use strict';
  var paths = {
    all: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    books: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    uniforms: 'M8 3q4 6 8 0l6 3-2 6-3-1v10H7V11l-3 1-2-6z',
    supplies: 'M3 21l1-5L17 3a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20zM14 6l4 4M4 16l4 4',
    lab_art: 'M8 3h8m-6 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10',
    electronics: 'M4 17V5h16v12M2 17h20l-1 3H3z',
    dorm: 'M2 19V5m0 11h20v3m0-3v-5a2 2 0 0 0-2-2h-8v7M6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    others: 'M4 11a1 1 0 1 1 0 2 1 1 0 1 1 0-2m8 0a1 1 0 1 1 0 2 1 1 0 1 1 0-2m8 0a1 1 0 1 1 0 2 1 1 0 1 1 0-2',
    saved: 'M12 21S2 15 2 9a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-10 12-10 12Z',
    market: 'M3 10l2-6h14l2 6q-2 5-6 1-3 4-6 0-4 4-6-1ZM5 13v8h14v-8M10 21v-6h4v6',
    plus: 'M12 5v14M5 12h14',
    chats: 'M21 11.5a9 8.5 0 0 1-12 8L3 21l1.5-5A9 8.5 0 1 1 21 11.5ZM8 10h8m-8 4h5',
    profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 6 0 1 1 16 0',
    swap: 'M3 8h17l-4-4m5 12H4l4 4',
    match: 'M6 4v10a6 6 0 0 0 12 0V4h-4v10a2 2 0 0 1-4 0V4zM6 8h4m4 0h4',
    sort: 'M7 21V3L3 7M7 3l4 4M17 3v18l-4-4m4 4 4-4',
    filters: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0'
  };
  function icon(name) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', paths[name]);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    return svg;
  }
  document.querySelectorAll('.chips [data-cat]').forEach(function (b) { b.prepend(icon(b.dataset.cat)); });
  var sort = document.querySelector('.sort-wrap');
  if (sort) sort.prepend(icon('sort'));
  var filters = document.querySelector('.filters .more');
  if (filters) filters.prepend(icon('filters'));

  var home = !!document.getElementById('hero-search');
  var tabs = document.querySelector('.nav-links');
  function link(label, href, symbol) {
    var a = document.createElement('a');
    a.href = href;
    if (symbol) a.append(icon(symbol));
    a.append(label);
    return a;
  }
  if (!tabs) {
    tabs = document.createElement('nav');
    tabs.className = 'nav-links';
    tabs.setAttribute('aria-label', 'Main');
    tabs.append(link('Marketplace', 'index.html#shop'), link('PasaMatch', 'unimatch.html', 'match'),
      link('Free & swaps', 'index.html#spotlight'));
    document.querySelector('.nav-right').before(tabs);
  }
  tabs.lastElementChild.prepend(icon('swap'));
  var bottom = document.createElement('nav');
  bottom.className = 'mobile-nav';
  bottom.setAttribute('aria-label', 'Shortcuts');
  var sell = link('Sell', 'index.html?sell=1', 'plus');
  sell.className = 'sell-link';
  if (home) sell.addEventListener('click', function (event) {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && window.UC && UC.openSell) { event.preventDefault(); UC.openSell(); }
  });
  var messages = link('Chats', 'messages.html', 'chats');
  bottom.append(link('Shop', home ? '#top' : 'index.html', 'market'), link('Saved', 'profile.html#saved', 'saved'),
    window.PASAU_LOCKED ? link('Match', 'unimatch.html', 'match') : sell,
    messages, link('Profile', 'profile.html#dashboard', 'profile'));
  document.body.append(bottom);
  function highlight() {
    var current = home ? 'index.html' : location.pathname.split('/').pop();
    var saved = current === 'profile.html' && location.hash === '#saved';
    bottom.querySelectorAll('a').forEach(function (a) {
      var page = a.pathname.split('/').pop();
      if ((home && a.hash === '#top') || (!home && page === current && (a.hash === '#saved') === saved))
        a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    Array.from(tabs.children).forEach(function (a, i) {
      if (home ? i === (location.hash === '#spotlight' ? 2 : 0) : current === 'unimatch.html' && i === 1)
        a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }
  highlight();
  window.addEventListener('hashchange', highlight);
  var profileTabs = document.querySelector('.p-tabs');
  if (profileTabs) profileTabs.addEventListener('click', highlight);

  // Keep the same chat trigger, including unread count and focus return, at both sizes.
  var dock = document.querySelector('.dock-btn');
  if (dock) {
    var small = matchMedia('(max-width: 760px)');
    var label = document.createElement('span');
    label.textContent = 'Chats ';
    function positionChats() {
      if (small.matches) { dock.querySelector('.dock-badge').before(label); messages.before(dock); }
      else { label.remove(); document.getElementById('dock-panel').before(dock); }
    }
    small.addEventListener('change', positionChats);
    positionChats();
  }
})();
