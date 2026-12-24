import { icon } from '../../js/lib/icons.js';
import { esc } from '../../js/lib/ui.js';
import { withBase } from '../../js/config.js';
import { isAdmin, lockRemaining, signIn, signOut } from './auth.js';
import { diagnose, initInstallButton, refreshApp, registerServiceWorker } from './pwa.js';
import { ok, sb } from './supa.js';
import { busy, fail, toast } from './ui.js';

// Whatever path served this page (/admin, /anything/admin ...), normalise to the admin base path and keep the hash route.
const ADMIN_PATH = withBase('/admin/');
if (location.pathname !== ADMIN_PATH) history.replaceState(null, '', ADMIN_PATH + location.search + location.hash);

const ROUTES = {
  dashboard: ['Dashboard', 'home', () => import('./views/dashboard.js').then((m) => m.viewDashboard)],
  projects: ['Projects', 'layers', () => import('./views/collections.js').then((m) => m.viewProjects)],
  certificates: ['Certificates', 'award', () => import('./views/collections.js').then((m) => m.viewCertificates)],
  badges: ['Badges', 'shield', () => import('./views/collections.js').then((m) => m.viewBadges)],
  experience: ['Experience', 'briefcase', () => import('./views/collections.js').then((m) => m.viewExperience)],
  content: ['Site content', 'edit', () => import('./views/content.js').then((m) => (el) => m.viewContent(el, { sections: ['Hero', 'About', 'Section titles', 'Contact & footer', 'SEO', 'Landing page'] }))],
  profile: ['Profile & skills', 'user', () => import('./views/profile.js').then((m) => m.viewProfile)],
  messages: ['Messages', 'inbox', () => import('./views/messages.js').then((m) => (el) => m.viewMessages(el, { refreshBadge }))],
  vault: ['Private docs', 'lock', () => import('./views/vault.js').then((m) => m.viewVault)],
  clients: ['Clients', 'briefcase', () => import('./views/clients.js').then((m) => m.viewClients)],
  seo: ['SEO health', 'activity', () => import('./views/seo.js').then((m) => m.viewSeo)],
  settings: ['Settings', 'settings', () => import('./views/settings.js').then((m) => m.viewSettings)],
};

const $ = (id) => document.getElementById(id);
const show = (which) => { ['boot', 'login', 'app'].forEach((k) => { $(k).hidden = k !== which; }); };
let cleanup = null, channel = null, started = false;

/* ---------------- icons on static chrome ---------------- */
$('drawer-btn').innerHTML = icon('menu');
$('topbar-site').innerHTML = icon('external');
$('side-site').innerHTML = `${icon('external', { size: 16 })} View site`;
$('logout-btn').innerHTML = `${icon('logout', { size: 16 })} Log out`;
$('pw-toggle').innerHTML = icon('eye');

/* ---------------- login ---------------- */
let lockTimer;
function paintLock() {
  const ms = lockRemaining(), st = $('login-status'), btn = $('login-btn');
  clearInterval(lockTimer);
  if (ms <= 0) { btn.disabled = false; if (st.dataset.locked) { st.textContent = ''; delete st.dataset.locked; } return; }
  btn.disabled = true; st.dataset.locked = '1';
  const tick = () => { const r = lockRemaining(); if (r <= 0) return paintLock(); st.textContent = `Too many attempts. Try again in ${Math.ceil(r / 60000)} min.`; };
  tick(); lockTimer = setInterval(tick, 5000);
}
function showLogin(message = '') {
  show('login');
  $('login-status').textContent = message;
  paintLock();
  sb.from('site_settings').select('value').eq('key', 'logo_url').maybeSingle().then(({ data }) => { if (data?.value && /^(https?:\/\/|\/)/.test(data.value)) $('login-logo').src = withBase(data.value); });
}
$('pw-toggle').addEventListener('click', () => {
  const i = document.querySelector('#login-form [name=password]'), shown = i.type === 'text';
  i.type = shown ? 'password' : 'text';
  $('pw-toggle').setAttribute('aria-pressed', String(!shown)); $('pw-toggle').setAttribute('aria-label', shown ? 'Show password' : 'Hide password');
  $('pw-toggle').innerHTML = icon(shown ? 'eye' : 'eye-off');
});
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, st = $('login-status');
  if (!f.email.value || !f.password.value) { st.textContent = 'Enter your email and password.'; return; }
  st.textContent = '';
  await busy($('login-btn'), async () => {
    try { await signIn(f.email.value, f.password.value); f.password.value = ''; await start(); }
    catch (err) { f.password.value = ''; st.textContent = err.locked ? '' : err.message; }
  });
  paintLock();
});

/* ---------------- app shell ---------------- */
async function refreshBadge() {
  try {
    const { count } = await sb.from('contact_messages').select('id', { count: 'exact', head: true }).eq('is_read', false);
    const a = document.querySelector('#nav a[data-route=messages]');
    a?.querySelector('.count')?.remove();
    if (a && count) a.insertAdjacentHTML('beforeend', `<span class="count" aria-label="${count} unread">${count > 99 ? '99+' : count}</span>`);
  } catch (e) { /* badge is optional */ }
}

function buildNav() {
  $('nav').innerHTML = Object.entries(ROUTES).map(([k, [label, ic]]) => `<a href="#/${k}" data-route="${k}">${icon(ic)} <span>${esc(label)}</span></a>`).join('');
}

const isDesktop = matchMedia('(min-width: 900px)');
const drawer = (open, { restoreFocus = false } = {}) => {
  const was = $('sidebar').classList.contains('open');
  $('sidebar').classList.toggle('open', open); $('scrim').hidden = !open;
  document.documentElement.classList.toggle('drawer-open', open);
  $('drawer-btn').setAttribute('aria-expanded', String(open));
  if (open && !was) $('nav').querySelector('a[aria-current]')?.focus({ preventScroll: true });   // keyboard / screen-reader users land inside the panel
  if (!open && was && restoreFocus) $('drawer-btn').focus();
};
$('drawer-btn').addEventListener('click', () => drawer(!$('sidebar').classList.contains('open')));
$('scrim').addEventListener('click', () => drawer(false));
$('nav').addEventListener('click', (e) => { if (e.target.closest('a')) drawer(false); });
$('side-site').addEventListener('click', () => drawer(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('sidebar').classList.contains('open')) drawer(false, { restoreFocus: true }); });
isDesktop.addEventListener('change', (e) => { if (e.matches) drawer(false); });   // rotating to a wide screen must not leave the page locked
addEventListener('pageshow', (e) => { if (e.persisted) drawer(false); });

let routeSeq = 0;
async function route() {
  const key = (location.hash.replace(/^#\//, '') || 'dashboard').split('?')[0];
  const r = ROUTES[key] || ROUTES.dashboard;
  const name = ROUTES[key] ? key : 'dashboard';
  document.querySelectorAll('#nav a').forEach((a) => (a.dataset.route === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = `${r[0]} | Sudeen Admin`;
  if (typeof cleanup === 'function') { cleanup(); cleanup = null; }
  const seq = ++routeSeq;
  // Every navigation renders into its own holder, so a slow view that is still loading when you switch pages
  // can only write into its own (now detached) holder and never into the page you moved to.
  const view = $('view'), holder = document.createElement('div');
  holder.innerHTML = '<p class="muted" role="status">Loading…</p>';
  view.replaceChildren(holder);
  try {
    const fn = await r[2]();
    holder.innerHTML = '';
    const c = (await fn(holder)) || null;
    if (seq !== routeSeq) { if (typeof c === 'function') c(); return; }
    cleanup = c;
    view.focus({ preventScroll: true }); scrollTo(0, 0);
  } catch (e) {
    if (seq !== routeSeq) return;
    const stale = /dynamically imported module|does not provide an export|importing a module script failed/i.test(e.message || '');
    fail(stale ? new Error('The admin has just been updated. Tap "Refresh app" to load the new version.') : e, 'Could not open this page');
    holder.innerHTML = `<div class="error-box" role="alert"><span>${esc(stale ? 'The admin has just been updated, so some files are out of date.' : e.message)}</span>${stale ? '<button class="btn btn-primary btn-sm" type="button" data-refresh>Refresh app</button>' : ''}</div>`;
    holder.querySelector('[data-refresh]')?.addEventListener('click', refreshApp);
    if (stale) {
      const diag = document.createElement('p'); diag.className = 'muted'; diag.setAttribute('role', 'status'); diag.textContent = 'Checking the files on the server…';
      holder.append(diag);
      diagnose().then((t) => { diag.textContent = t + `  (Technical detail: ${e.message})`; });
    }
  }
}
window.addEventListener('hashchange', route);

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showLogin();
  let admin;
  try { admin = await isAdmin(); }
  catch (e) {
    // Tell the real reason instead of always blaming the connection (the usual first-run cause is the SQL not being run yet).
    const missing = /PGRST20[25]|42883|schema cache|could not find the function|does not exist/i.test(`${e.code} ${e.message}`);
    const denied = /42501|permission denied/i.test(`${e.code} ${e.message}`);
    const [title, hint] = e.network ? ['Can’t reach the server', 'Check your connection. You are still signed in.']
      : missing ? ['Database isn’t set up yet', 'You are signed in, but the admin tables are missing. In Supabase → SQL Editor run supabase/schema.sql, storage-policies.sql, vault.sql, seed.sql, then make-admin.sql (SETUP.md §1).']
      : denied ? ['Database permissions missing', 'Re-run supabase/schema.sql in the Supabase SQL Editor, then make-admin.sql.']
      : ['Couldn’t verify admin access', 'Check that SUPABASE_URL and the anon key in js/config.js belong to the project where you ran the SQL.'];
    show('boot');
    $('boot').innerHTML = `<img src="${withBase('/assets/brand/logo.svg')}" width="56" height="56" alt=""><h1>${title}</h1><p class="muted">${hint}</p><p class="muted"><small>${esc(e.message)}</small></p><p><button class="btn btn-primary" id="retry" type="button">Retry</button> <button class="btn btn-ghost" id="boot-out" type="button">Sign out</button></p>`;
    $('retry').onclick = () => location.reload();
    $('boot-out').onclick = async () => { await signOut(); location.reload(); };
    return;
  }
  if (!admin) { await signOut(); return showLogin('This account does not have admin access.'); }

  $('who').textContent = session.user.email;
  if (!started) {
    started = true;
    buildNav();
    initInstallButton($('install-btn'));
    channel = sb.channel('inbox').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'contact_messages' }, (p) => { toast(`New message from ${p.new.name}`, 'ok'); refreshBadge(); }).subscribe();
    sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') { channel && sb.removeChannel(channel); location.hash = ''; location.reload(); } });
  }
  show('app');
  refreshBadge();
  route();
}

$('logout-btn').addEventListener('click', async () => { await signOut(); location.hash = ''; location.reload(); });

registerServiceWorker();
start();
