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

/** Landing-page selection: featured first (admin order), topped up to at least 3, capped at `max`. */
export function pickLanding(items, max) {
  const featured = items.filter((i) => i.featured);
  const picked = featured.slice(0, max);
  if (picked.length < 3) {
    for (const i of items) { if (picked.length >= Math.min(3, items.length)) break; if (!picked.includes(i)) picked.push(i); }
  }
  return picked;
}
