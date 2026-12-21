// Shared page chrome: header, footer, theme toggle, scroll progress, scroll-spy, reveal animations, meta updates.
import { absUrl, basePath, withBase } from '../config.js';
import { load } from './data.js';
import { icon, socialIcon } from './icons.js';
import { initTracker } from './track.js';
import { $, $$, esc, safeUrl } from './ui.js';

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const HOME_NAV = [['About', '#about'], ['Skills', '#skills'], ['Projects', '/projects/'], ['Experience', '/experience/'], ['Certificates', '/certificates/'], ['Badges', '/badges/'], ['Contact', '#contact']];
const PAGE_NAV = [['Home', '/'], ['Projects', '/projects/'], ['Experience', '/experience/'], ['Certificates', '/certificates/'], ['Badges', '/badges/'], ['Contact', '/#contact']];

/* ---------------- mobile menu ----------------
   The header is re-rendered whenever profile/settings arrive (first load, cache -> fresh data). The open/closed state therefore
   lives here, outside the markup, and is re-applied after every render: previously a re-render while the menu was open
   closed the panel but left the scrim up and the page scroll-locked. Document-level listeners are added once only. */
let menuOpen = false, menuGlobals = false;

function setMenu(open, { restoreFocus = false } = {}) {
  const nav = $('#primary-nav'), toggle = $('#nav-toggle'), scrim = document.querySelector('.nav-scrim');
  if (!nav || !toggle) return;
  menuOpen = open;
  nav.classList.toggle('open', open);
  if (scrim) scrim.hidden = !open;
  document.documentElement.classList.toggle('nav-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  toggle.innerHTML = icon(open ? 'x' : 'menu');
  if (restoreFocus) toggle.focus();
}

function bindMenu() {
  const nav = $('#primary-nav'), toggle = $('#nav-toggle');
  let scrim = document.querySelector('.nav-scrim');
  if (!scrim) {
    scrim = document.createElement('div');
    scrim.className = 'nav-scrim'; scrim.hidden = true; scrim.setAttribute('aria-hidden', 'true');
    document.body.appendChild(scrim);
  }
  toggle.addEventListener('click', () => setMenu(!menuOpen));
  scrim.onclick = () => setMenu(false);
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  setMenu(menuOpen);                       // keep the state across a re-render
  if (menuGlobals) return;
  menuGlobals = true;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen) setMenu(false, { restoreFocus: true }); });
  matchMedia('(min-width: 1024px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });
  addEventListener('pageshow', (e) => { if (e.persisted) setMenu(false); });   // back/forward cache restores the page as it was left
}

/* ---------------- header ---------------- */
function renderHeader(profile, settings, isHome) {
  const here = location.pathname.replace(/index\.html$/, '');
  const links = (isHome ? HOME_NAV : PAGE_NAV)
    .map(([label, href]) => {
      const target = href.startsWith('#') ? href : withBase(href);
      return `<a href="${target}"${!isHome && href !== '/' && !href.startsWith('/#') && here.startsWith(target) ? ' aria-current="page"' : ''}>${label}</a>`;
    }).join('');
  const name = esc(profile?.full_name || 'Sudeen Jain H R');
  const resume = safeUrl(profile?.resume_url);
  const socials = (profile?.socials || []).filter((x) => safeUrl(x.url)).map((x) => `<a class="icon-btn" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(x.label)}">${icon(socialIcon(x))}</a>`).join('');
  const extra = `<div class="nav-extra"><a class="btn btn-primary" href="${isHome ? '#contact' : withBase('/#contact')}">Let's talk</a>${resume ? `<a class="btn btn-ghost" href="${esc(resume)}" download data-resume>Resume</a>` : ''}<div class="socials">${socials}</div></div>`;
  $('#site-header').innerHTML = `
    <div class="container header-inner">
      <a class="brand" href="${withBase('/')}" aria-label="${name} – home"><img src="${esc(safeUrl(settings.logo_url) || withBase('/assets/brand/logo.svg'))}" width="42" height="42" alt=""><span>${name}</span></a>
      <nav id="primary-nav" class="nav" aria-label="Primary">${links}${extra}</nav>
      <div class="header-actions">
        <button class="icon-btn" id="theme-toggle" type="button" aria-label="Switch colour theme"></button>
        <button class="icon-btn nav-toggle" id="nav-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="primary-nav">${icon('menu')}</button>
      </div>
    </div>
    <div class="progress" aria-hidden="true"><span></span></div>`;

  bindMenu();

  const themeBtn = $('#theme-toggle');
  const paint = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    themeBtn.innerHTML = icon(dark ? 'sun' : 'moon');
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.remove());
    const m = document.createElement('meta'); m.name = 'theme-color'; m.content = dark ? '#0b0d12' : '#f6f5f1'; document.head.appendChild(m);
  };
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('sj-theme', next); } catch (e) { /* ignore */ }
    paint();
  });
  paint();
}

/* ---------------- footer ---------------- */
function renderFooter(profile, settings) {
  const text = (settings.footer_text || '© {year} Sudeen Jain H R. All rights reserved.').replace('{year}', new Date().getFullYear());
  const socials = (profile?.socials || []).map((s) => safeUrl(s.url) && `<a class="icon-btn" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.label)}">${icon(socialIcon(s))}</a>`).filter(Boolean).join('');
  $('#site-footer').innerHTML = `
    <div class="container footer-inner">
      <p>${esc(text)}</p>
      <div class="socials">${socials}</div>
      <a class="to-top" href="#top">Back to top ${icon('arrow-up', { size: 16 })}</a>
    </div>`;
}

/* ---------------- motion ---------------- */
let revealObserver;
export function observeReveals(root = document) {
  const els = $$('.reveal:not(.in)', root);
  if (!els.length) return;
  if (reduceMotion() || !('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('in')); return; }
  revealObserver ||= new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); revealObserver.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  els.forEach((el, i) => { el.style.setProperty('--d', `${Math.min(i % 6, 5) * 60}ms`); revealObserver.observe(el); });
}

function initProgress() {
  let ticking = false;
  const update = () => {
    ticking = false;
    const bar = $('.progress span');       // looked up each time: the header (and this bar) is re-rendered when data arrives
    if (!bar) return;
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

function initScrollSpy() {
  const navLinks = () => $$('#primary-nav > a');
  const b = basePath();
  const idOf = (href) => {
    let h = href || '';
    if (b && h.startsWith(b + '/')) h = h.slice(b.length);
    return h.replace(/^\/|\/$/g, '').replace(/^#/, '');
  };
  const ids = [...new Set(navLinks().map((a) => {
    let h = a.getAttribute('href') || '';
    if (b && h.startsWith(b + '/')) h = h.slice(b.length);
    return h;
  }).filter((h) => h && h !== '/' && !h.startsWith('/#') && (h.startsWith('#') || (h.startsWith('/') && h.endsWith('/')))).map(idOf))];
  if (!ids.length || !('IntersectionObserver' in window)) return;
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const cur = navLinks();
      cur.forEach((a) => a.removeAttribute('aria-current'));
      cur.find((a) => idOf(a.getAttribute('href')) === en.target.id)?.setAttribute('aria-current', 'true');
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  ids.forEach((id) => { const s = document.getElementById(id); if (s) spy.observe(s); });
}

/* ---------------- meta / branding ---------------- */
function setMeta(selector, attr, value) { const el = $(selector); if (el && value) el.setAttribute(attr, value); }

function applyBranding(settings, isHome) {
  const fav = safeUrl(settings.favicon_url);
  if (fav && !/favicon-32\.png$/.test(fav)) $$('link[rel="icon"]').forEach((l) => l.setAttribute('href', fav));
  const og = safeUrl(settings.og_image_url);
  if (og) { const abs = absUrl(og); setMeta('meta[property="og:image"]', 'content', abs); setMeta('meta[name="twitter:image"]', 'content', abs); }
  const path = location.pathname.replace(/index\.html$/, '');
  setMeta('link[rel=canonical]', 'href', absUrl(path));
  setMeta('meta[property="og:url"]', 'content', absUrl(path));
  if (isHome) {
    if (settings.seo_title) { document.title = settings.seo_title; setMeta('meta[property="og:title"]', 'content', settings.seo_title); setMeta('meta[name="twitter:title"]', 'content', settings.seo_title); }
    if (settings.seo_description) { ['meta[name=description]', 'meta[property="og:description"]', 'meta[name="twitter:description"]'].forEach((s) => setMeta(s, 'content', settings.seo_description)); }
  }
}

function updatePersonSchema(profile) {
  const el = $('script[type="application/ld+json"][data-person]');
  if (!el || !profile) return;
  try {
    const ld = JSON.parse(el.textContent);
    const person = ld['@graph'].find((n) => n['@type'] === 'Person');
    Object.assign(person, {
      name: profile.full_name, jobTitle: profile.tagline, description: profile.bio,
      image: absUrl(profile.photo_url || '/assets/profile/profile.jpg'),
      sameAs: (profile.socials || []).map((s) => safeUrl(s.url)).filter((u) => /^https?:/.test(u)),
    });
    if (profile.email) person.email = profile.email;
    el.textContent = JSON.stringify(ld);
  } catch (e) { /* keep static schema */ }
}

/* ---------------- boot ---------------- */
export const markReady = () => { document.documentElement.dataset.ready = '1'; };

/** Loads profile + settings (cached), builds the chrome, starts analytics. */
export async function bootPage({ home = false } = {}) {
  const state = { profile: null, settings: {} };
  const subscribers = [];
  let booted = false, started = false;
  const paint = () => {
    renderHeader(state.profile, state.settings, home);
    if (started) dispatchEvent(new Event('scroll'));   // repaint the progress bar in the fresh header
    renderFooter(state.profile, state.settings);
    applyBranding(state.settings, home);
    updatePersonSchema(state.profile);
    if (!started) { started = true; initProgress(); if (home) initScrollSpy(); }
  };
  await new Promise((resolve) => {
    const seen = new Set();
    const got = (key) => { seen.add(key); if (seen.size === 2) resolve(); };
    const apply = (key) => (v) => {
      state[key] = key === 'settings' ? v || {} : v;
      if (!booted) { got(key); return; }
      paint(); subscribers.forEach((f) => f(state));
    };
    load('profile', apply('profile')).catch(() => got('profile'));
    load('settings', apply('settings')).catch(() => got('settings'));
    setTimeout(resolve, 1200);          // never leave the page without chrome on a slow network
  });
  booted = true;
  paint();
  initTracker(state.settings);
  return { state, onChange: (f) => subscribers.push(f) };
}
