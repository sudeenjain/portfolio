import { createClient } from '../vendor/supabase.js';
import { CONFIG } from '../../js/config.js';

// Session is persisted (localStorage, key below) and the access token refreshes itself, so the admin stays signed in
// across browser/PWA restarts until Logout. Only tokens are stored - never the password.
export const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'sj-admin-auth' },
});
export const BUCKET = 'portfolio';
export const VAULT = 'vault';            // private bucket, admin-only (supabase/vault.sql)

/** Throws with a readable message when a Supabase call failed. */
export function ok({ data, error }) {
  if (error) throw new Error(error.message || 'Request failed');
  return data;
}
