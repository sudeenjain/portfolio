// The ONLY place with project configuration.
// The anon/publishable key is public by design: what it can do is decided by the RLS policies in supabase/schema.sql.
// NEVER put the service_role key (or any password) in this file or anywhere in the browser code.
export const CONFIG = {
  SUPABASE_URL: 'https://uvupqgbytsyaxtedlmto.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_2mU75YRVju40bt645Mxt3Q_5H9_o3gF',
  // Canonical origin of the site, e.g. 'https://sudeenjain.dev' (no trailing slash).
  // Leave empty to auto-detect: the Netlify build uses its URL variable, the browser uses window.location.origin.
  SITE_URL: '',
};

export const siteUrl = () => (CONFIG.SITE_URL || window.location.origin).replace(/\/+$/, '');
