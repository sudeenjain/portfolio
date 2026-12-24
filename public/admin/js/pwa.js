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
  // A new version takes over an open page: reload once so old and new script files never run together. If a dialog is open
  // (you are typing), wait until it is closed; the automatic drafts keep anything typed anyway.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  const reloadWhenIdle = () => {
    if (reloaded) return;
    if (document.querySelector('dialog[open]')) { setTimeout(reloadWhenIdle, 3000); return; }
    reloaded = true; location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) reloadWhenIdle(); });
  navigator.serviceWorker.register(withBase('/admin/sw.js'), { scope: withBase('/admin/'), updateViaCache: 'none' }).then((reg) => {
    // Browsers only look for a new version when the admin is opened (or about once a day). Look again whenever you come back to
    // the tab and every 15 minutes, so a copy left open, or an installed app, picks up updates by itself.
    const check = () => reg.update().catch(() => { /* offline */ });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    addEventListener('online', check);
    setInterval(check, 15 * 60 * 1000);
  }).catch(() => { /* optional */ });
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

/** Looks at the files on the server and says which ones are missing or still an old version (shown on the error screen). */
export async function diagnose() {
  const FILES = ['/admin/js/main.js', '/admin/js/drafts.js', '/admin/js/forms.js', '/admin/js/crud.js', '/admin/js/ui.js', '/admin/js/supa.js', '/admin/js/upload.js', '/admin/js/pwa.js',
    ...['clients', 'client-overview', 'collections', 'content', 'dashboard', 'messages', 'profile', 'seo', 'settings', 'vault'].map((v) => `/admin/js/views/${v}.js`),
    '/js/lib/data.js', '/js/lib/api.js', '/js/lib/ui.js', '/js/lib/icons.js', '/js/config.js', '/admin/css/admin.css', '/css/site.css'];
  // [file, text it must contain if it is the current version]
  const MUST = { '/admin/js/forms.js': 'looseValues', '/admin/js/crud.js': './drafts.js', '/js/lib/ui.js': 'fmtPeriod', '/admin/js/views/collections.js': 'project_type', '/admin/js/pwa.js': 'refreshApp' };
  const problems = [];
  await Promise.all(FILES.map(async (f) => {
    try {
      const res = await fetch(withBase(f) + '?probe=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) { problems.push(`${f} is missing on the server (HTTP ${res.status})`); return; }
      if (MUST[f] && !(await res.text()).includes(MUST[f])) problems.push(`${f} on the server is an old version`);
    } catch (e) { problems.push(`${f} could not be loaded (${e.message})`); }
  }));
  return problems.length ? 'Problem found: ' + problems.sort().join('; ') + '. Upload these files to GitHub, wait for the deploy to finish, then tap "Refresh app".'
    : 'All admin files are on the server and up to date. Tap "Refresh app" once; if this screen comes back, close the app completely and open it again.';
}
