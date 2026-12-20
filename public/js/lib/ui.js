// Small, dependency-free helpers shared by the public site and the admin.
import { withBase } from '../config.js';
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Only http(s), mailto, tel and same-site paths may end up in an href/src. Everything else becomes ''. */
export function safeUrl(u) {
  const s = String(u ?? '').trim();
  if (!s) return '';
  if (/^(https?:\/\/|mailto:|tel:)/i.test(s)) return s;
  if (s.startsWith('/') && !s.startsWith('//')) return withBase(s);
  return '';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-04-14" + precision -> "Apr 14, 2026" | "Apr 2026" | "2026". Dates are parsed by hand to avoid timezone shifts. */
export function fmtDate(iso, precision = 'day') {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return '';
  if (precision === 'year') return m[1];
  if (precision === 'month') return `${MONTHS[+m[2] - 1]} ${m[1]}`;
  return `${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}`;
}

export function fmtPeriod(e) {
  if (e.start_date) {
    const end = e.end_date ? fmtDate(e.end_date, 'month') : e.is_current ? 'Present' : '';
    return end ? `${fmtDate(e.start_date, 'month')} – ${end}` : fmtDate(e.start_date, 'month');
  }
  return e.duration_label || '';
}

/** Plain text -> safe HTML: blank line = paragraph, "- " lines = list, **bold**. */
export function richText(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  return String(text || '').trim().split(/\n{2,}/).filter(Boolean).map((block) => {
    const lines = block.split('\n');
    if (lines.every((l) => /^\s*[-•]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-•]\s+/, ''))}</li>`).join('')}</ul>`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}

export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+n) ? +n : lo));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const slugify = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);
export const initials = (s) => String(s || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
export const uniq = (a) => [...new Set(a.filter(Boolean))];
