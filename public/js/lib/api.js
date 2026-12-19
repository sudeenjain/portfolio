// Minimal PostgREST client for the PUBLIC site (reads + the two public inserts). No SDK needed.
import { CONFIG } from '../config.js';

const REST = `${CONFIG.SUPABASE_URL}/rest/v1/`;
const KEY = CONFIG.SUPABASE_ANON_KEY;
const HEADERS = { apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}) };

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function request(path, init = {}) {
  let res;
  try {
    res = await fetch(REST + path, { ...init, headers: { ...HEADERS, ...(init.headers || {}) } });
  } catch (e) {
    throw new ApiError('Network error', 0);
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).message || msg; } catch (e) { /* not json */ }
    throw new ApiError(msg, res.status);
  }
  return res;
}

export async function select(table, query = '') {
  const res = await request(`${table}?${query}`);
  return res.json();
}

export async function insert(table, row) {
  await request(table, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(row),
    keepalive: true,
  });
}

/* ---- stale-while-revalidate cache: show the last known data instantly, refresh in the background ---- */
const PREFIX = 'sj:v1:';
const readCache = (key) => { try { return JSON.parse(localStorage.getItem(PREFIX + key)); } catch (e) { return null; } };
const writeCache = (key, v) => { try { localStorage.setItem(PREFIX + key, JSON.stringify(v)); } catch (e) { /* quota or blocked */ } };

/**
 * swr(key, loader, onData): calls onData(cachedValue) right away when a cache exists,
 * then onData(freshValue) only if the network result differs. Rejects only when there is nothing to show.
 */
export async function swr(key, loader, onData) {
  const cached = readCache(key);
  if (cached !== null) onData(cached, true);
  try {
    const fresh = await loader();
    if (cached === null || JSON.stringify(cached) !== JSON.stringify(fresh)) {
      writeCache(key, fresh);
      onData(fresh, false);
    }
  } catch (e) {
    if (cached === null) throw e;
  }
}
