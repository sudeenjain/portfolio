// Runs before first paint (render-blocking on purpose, ~300 bytes) so the saved theme never flashes.
(function () {
  var t = null;
  try { t = localStorage.getItem('sj-theme'); } catch (e) { /* storage blocked */ }
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
})();
document.documentElement.classList.add('js');
