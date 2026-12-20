// What the public site reads from Supabase. Every list is cached under one key and shared by all pages.
import { select, swr } from './api.js';

const ORDER = 'order=sort_order.asc,created_at.desc';

export const loaders = {
  profile:      () => select('profile', 'select=*&id=eq.1').then((r) => r[0] || null),
  settings:     () => select('site_settings', 'select=key,value').then((r) => Object.fromEntries(r.map((x) => [x.key, x.value]))),
  skills:       () => select('skills', `select=name,category&published=eq.true&${ORDER}`),
  projects:     () => select('projects', `select=*&published=eq.true&${ORDER}`),
  certificates: () => select('certificates', `select=*&published=eq.true&${ORDER}`),
  badges:       () => select('badges', `select=*&published=eq.true&${ORDER}`),
  experience:   () => select('experience', `select=*&published=eq.true&${ORDER}`),
};

/** load('projects', (rows, fromCache) => render(rows)) */
export const load = (name, onData) => swr(name, loaders[name], onData);

export const toNumber = (v, fallback) => (Number.isFinite(+v) && v !== '' ? +v : fallback);

const bySort = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0);
const yearOf = (label) => { const m = /\b(20\d{2})\b/.exec(label || ''); return m ? `${m[1]}-01-01` : ''; };
/** Recency key (ISO date string, bigger = more recent). Items with no usable date get '' and sort last. */
const KEYS = {
  experience:   (e) => (e.is_current ? '9999-12-31' : e.end_date || e.start_date || yearOf(e.duration_label)),
  certificates: (c) => c.issued_on || '',
  badges:       (b) => b.issued_on || '',
  projects:     (p) => p.project_date || (p.created_at || '').slice(0, 10),
};
/** Most recent first (current internship first, then newest). Ties and undated items keep the admin's own order. */
export function recent(name, rows) {
  const key = KEYS[name];
  if (!key) return rows;
  return [...rows].sort((a, b) => key(b).localeCompare(key(a)) || bySort(a, b));
}

/** Landing-page selection: the most recent items, capped at `max` (optionally with Featured ones first). */
export function pickLanding(items, max, featuredFirst = false) {
  if (!featuredFirst) return items.slice(0, max);
  const featured = items.filter((i) => i.featured);
  const picked = featured.slice(0, max);
  if (picked.length < 3) {
    for (const i of items) { if (picked.length >= Math.min(3, items.length)) break; if (!picked.includes(i)) picked.push(i); }
  }
  return picked;
}
