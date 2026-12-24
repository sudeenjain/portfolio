// POST /.netlify/functions/seo-scan   { websiteId, action: 'scan' | 'pagespeed', strategy?: 'mobile' | 'desktop' }
// Header: Authorization: Bearer <the admin's Supabase access token>
// The caller never sends a URL: it is read from the database with the caller's own token, so RLS decides.
// Env: SUPABASE_URL, SUPABASE_ANON_KEY (public values), PAGESPEED_API_KEY (optional), ALLOWED_ORIGINS (optional).
const { auditSite } = require('../lib/audit');
const { pageSpeed } = require('../lib/pagespeed');
const { parseUrl, inDomain, safeFetch } = require('../lib/safe-fetch');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

exports.handler = async (event) => {
  const origin = event.headers.origin || '';
  const allowed = String(process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin',
    ...(allowed.includes(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS' } : {}) };
  const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
  const {
  SUPABASE_URL = 'https://uvupqgbytsyaxtedlmto.supabase.co',
  SUPABASE_ANON_KEY = 'sb_publishable_2mU75YRVju40bt645Mxt3Q_5H9_o3gF',
} = process.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return reply(500, { error: 'The scanner is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY in Netlify.' });
  const token = /^Bearer\s+([\w.-]+)$/.exec(event.headers.authorization || '')?.[1];
  if (!token) return reply(401, { error: 'Sign in first.' });

  let input;
  try { input = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { error: 'Bad request' }); }
  const { websiteId, action = 'scan', strategy = 'mobile' } = input || {};
  if (!UUID.test(websiteId || '') || !['scan', 'pagespeed'].includes(action) || !['mobile', 'desktop'].includes(strategy)) return reply(400, { error: 'Bad request' });

  const rest = async (path, init = {}) => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, signal: AbortSignal.timeout(8000), headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    if (!res.ok) throw Object.assign(new Error(`database ${res.status}`), { status: res.status });
    return res.json();
  };
  let site;
  try {
    if ((await rest('rpc/is_admin', { method: 'POST', body: '{}' })) !== true) return reply(403, { error: 'Admin access required.' });
    [site] = await rest(`client_websites?select=id,url,domain,scan_approved&id=eq.${websiteId}`);
  } catch (e) { return reply(e.status === 401 || e.status === 403 ? 401 : 502, { error: 'Could not verify access with Supabase.' }); }
  if (!site) return reply(404, { error: 'This website is not registered.' });
  if (!site.scan_approved) return reply(403, { error: 'Scanning is not approved for this website. Edit it and tick the approval box.' });

  try {
    if (!inDomain(parseUrl(site.url).hostname, site.domain)) return reply(400, { error: 'The website URL does not belong to its registered domain.' });
    if (action === 'scan') return reply(200, await auditSite(site));
    // resolve it ourselves first (public addresses only) before handing the URL to Google
    const probe = await safeFetch(site.url, { method: 'HEAD', allowHost: (h) => inDomain(h, site.domain), deadline: Date.now() + 8000 });
    return reply(200, await pageSpeed(probe.url, strategy, { timeout: 40000 }));
  } catch (e) {
    console.error('seo-scan', e.code || e.message);
    return reply(e.code ? 422 : 500, { error: e.code ? e.message : 'The scan failed unexpectedly.' });
  }
};
