// First-party, privacy-friendly analytics: no cookies, no raw IPs (the database hashes them), honours Do-Not-Track.
// Country is added server-side from the CDN header. A session id lives in sessionStorage only (one per tab).
import { insert } from './api.js';

let enabled = false;
let sid = '';

function sessionId() {
  try {
    let s = sessionStorage.getItem('sj_sid');
    if (!s) { s = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); sessionStorage.setItem('sj_sid', s); }
    return s;
  } catch (e) { return sid || (sid = Math.random().toString(16).slice(2).padEnd(16, '0')); }
}

function agent() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const w = Math.min(screen.width, screen.height) || window.innerWidth;
  const device = /iPad|Tablet/.test(ua) || (w >= 600 && w < 1024 && /Android|iPad/.test(ua)) ? 'tablet' : /Mobi|iPhone|Android/.test(ua) || w < 600 ? 'mobile' : 'desktop';
  return { browser, os, device };
}

function externalReferrer() {
  try {
    if (!document.referrer) return null;
    const u = new URL(document.referrer);
    return u.host !== location.host ? u.host.replace(/^www\./, '').slice(0, 200) : null;
  } catch (e) { return null; }
}

export function track(event_type, item_slug = null) {
  if (!enabled) return;
  const path = location.pathname.replace(/index\.html$/, '').slice(0, 300) || '/';
  const row = { event_type, path, session_id: sessionId(), item_slug, ...agent() };
  if (event_type === 'page_view') row.referrer = externalReferrer();
  insert('analytics_events', row).catch(() => { /* analytics must never break the page */ });
}

export function initTracker(settings) {
  let optedOut = false;
  try { optedOut = localStorage.getItem('sj_no_track') === '1'; } catch (e) { /* ignore */ }   // set by the admin app on login
  const bot = navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent);
  enabled = settings.analytics_enabled !== 'false' && navigator.doNotTrack !== '1' && !optedOut && !bot;
  if (!enabled) return;
  track('page_view');
  setInterval(() => { if (document.visibilityState === 'visible') track('ping'); }, 90000);   // powers "live visitors"
}
