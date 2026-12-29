/* End of the pre-pilot test: no new listings, Looking For posts or accounts. Chats, reserves and meetups on existing listings still work.
   The database blocks the same things (db/lockdown.sql). To reopen: set LOCKED to false here and run the "reopen" line in db/lockdown.sql.
   The judges' demo (sample data in this tab only) is never locked. */
(function () {
  var LOCKED = true;
  var demo = false;
  try { demo = !!sessionStorage.getItem('pasau-demo'); } catch (e) {}
  window.PASAU_LOCKED = LOCKED && !demo;
  if (!window.PASAU_LOCKED) return;

  window.PASAU_LOCKED_MSG = 'The pre-pilot test is over, so new listings and Looking For posts are paused. You can still message sellers about existing listings.';
  document.documentElement.classList.add('pasau-locked');

  var css = document.createElement('style');
  css.textContent =
    /* Everything that starts a new listing or a new account */
    '.pasau-locked [data-sell], .pasau-locked #login-modes, .pasau-locked .um-form .field, .pasau-locked .um-form .um-row, .pasau-locked #um-post { display: none !important; }';
  document.head.appendChild(css);

  function bar() {
    if (document.querySelector('.lock-bar')) return;
    var b = document.createElement('div');
    b.className = 'lock-bar';
    b.setAttribute('role', 'note');
    b.innerHTML = '<details><summary><b>Pre-pilot ended.</b> New accounts and posts are paused.</summary>' +
      '<p>You can still message sellers and finish existing deals. Signups, new listings and Looking For posts are paused.</p></details>';
    document.body.insertBefore(b, document.body.firstChild);
  }
  if (document.body) bar(); else document.addEventListener('DOMContentLoaded', bar);
})();
