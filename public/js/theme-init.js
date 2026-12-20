// Runs before first paint (render-blocking on purpose, ~300 bytes) so the saved theme never flashes.
(function () {
  var t = null;
  try { t = localStorage.getItem('sj-theme'); } catch (e) { /* storage blocked */ }
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
document.documentElement.classList.add('js');
// Opening animation: home page only, on every load/refresh, never with reduced motion. (?nointro skips it.)
try {
  var BASE = '';
  var q = location.search, p = location.pathname;
  if (BASE && p.indexOf(BASE) === 0) p = p.slice(BASE.length) || '/';
  var home = p === '/' || p === '/index.html';
  var off = localStorage.getItem('sj_intro_off') === '1';
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (home && !/[?&]nointro/.test(q) && !still && (!off || /[?&]intro/.test(q))) document.documentElement.classList.add('intro-on');
  // Hero photo reveal: starts from CSS on first paint so the photo never flashes; the admin switch is remembered here (see applyFx in fx.js).
  if (home && !still && (localStorage.getItem('sj_fx_off') || '').indexOf('reveal') < 0) document.documentElement.classList.add('fx-reveal');
} catch (e) { /* storage blocked: no intro */ }
