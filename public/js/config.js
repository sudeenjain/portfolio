// The ONLY place with project configuration.
// The anon/publishable key is public by design: what it can do is decided by the RLS policies in supabase/schema.sql.
// NEVER put the service_role key (or any password) in this file or anywhere in the browser code.
export const CONFIG = {
  SUPABASE_URL: 'https://uvupqgbytsyaxtedlmto.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_2mU75YRVju40bt645Mxt3Q_5H9_o3gF',
  // Canonical origin of the site (with optional subpath), e.g. 'https://sudeenjain.github.io/portfolio' (no trailing slash).
  // Leave empty to auto-detect on root domains; set for GitHub Pages subpath deploys.
  SITE_URL: 'https://sudeenjain.github.io/portfolio',
  // Set automatically by tools/build-seo.js when SITE_URL includes a subpath (e.g. '/portfolio').
  BASE_PATH: '',
  // Origin of the Netlify site that runs the SEO scanner, e.g. 'https://my-site.netlify.app'. Leave empty when the admin
  // itself is served by Netlify. Needed on GitHub Pages, which cannot run functions.
  SCANNER_URL: 'https://sudeenjain.netlify.app',
};

export const basePath = () => (CONFIG.BASE_PATH || '').replace(/\/+$/, '');
export const withBase = (p) => {
  if (!p || !p.startsWith('/') || p.startsWith('//')) return p;
  const b = basePath();
  return b && p !== b && !p.startsWith(b + '/') ? b + p : p;
};
export const siteUrl = () => {
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  return (CONFIG.SITE_URL && (!local || basePath()) ? CONFIG.SITE_URL : window.location.origin + basePath()).replace(/\/+$/, '');
};
export const absUrl = (p = '/') => (!p ? siteUrl() : /^https?:\/\//i.test(p) ? p : new URL(siteUrl()).origin + withBase(p));
