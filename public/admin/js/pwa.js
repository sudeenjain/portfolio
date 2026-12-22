// Install button: Chrome/Edge/Android use beforeinstallprompt; iOS Safari has no prompt, so we show a short hint.
import { icon } from '../../js/lib/icons.js';
import { withBase } from '../../js/config.js';
import { openDialog } from './ui.js';

let deferred = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; window.dispatchEvent(new Event('sj-install-ready')); });

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // When a new version takes over a page that is already open, reload once so old and new script files never run together
  // (that mix is what shows "Failed to fetch dynamically imported module"). Typed form data is kept by the automatic drafts.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register(withBase('/admin/sw.js'), { scope: withBase('/admin/') }).catch(() => { /* optional */ });
}

/** Last-resort repair: forget the cached copy of the admin and load everything fresh. */
export async function refreshApp() {
  try { (await navigator.serviceWorker?.getRegistrations?.() || []).forEach((r) => r.unregister()); } catch (e) { /* ignore */ }
  try { await Promise.all((await caches.keys()).map((k) => caches.delete(k))); } catch (e) { /* ignore */ }
  location.reload();
}

/** Call after a successful login. Shows the button only when installing is possible and not yet done. */
export function initInstallButton(btn) {
  const paint = () => {
    if (standalone()) { btn.hidden = true; return; }
    if (deferred) { btn.hidden = false; btn.innerHTML = `${icon('download', { size: 16 })} Install app`; return; }
    if (isIos()) { btn.hidden = false; btn.innerHTML = `${icon('share', { size: 16 })} Install on iPhone`; return; }
    btn.hidden = true;
  };
  btn.onclick = async () => {
    if (deferred) {
      deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === 'accepted') btn.hidden = true;
      deferred = null;
    } else if (isIos()) {
      const d = openDialog(`<div class="admin-form"><h2>Install on iPhone / iPad</h2><ol class="install-hint"><li>Open this page in <strong>Safari</strong>.</li><li>Tap the <strong>Share</strong> button.</li><li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li></ol><p class="hint">Sign in once inside the installed app; it will keep you signed in.</p><div class="form-actions"><button class="btn btn-primary" data-close type="button">Got it</button></div></div>`, { label: 'Install instructions' });
      d.querySelector('[data-close]').focus();
    }
  };
  window.addEventListener('sj-install-ready', paint);
  window.addEventListener('appinstalled', () => { btn.hidden = true; deferred = null; });
  paint();
}
