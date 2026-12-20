import { sb, ok } from './supa.js';

const GUARD = 'sj_login_guard';          // failed-attempt counter only; never credentials
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;
const read = () => { try { return JSON.parse(localStorage.getItem(GUARD)) || { fails: 0, until: 0 }; } catch (e) { return { fails: 0, until: 0 }; } };
const write = (g) => { try { localStorage.setItem(GUARD, JSON.stringify(g)); } catch (e) { /* ignore */ } };

export const lockRemaining = () => Math.max(0, read().until - Date.now());

export async function isAdmin() {
  const { data, error } = await sb.rpc('is_admin');
  if (error) { const e = new Error(error.message); e.network = !error.code && /fetch|network/i.test(error.message); e.code = error.code || ''; throw e; }
  return data === true;
}

function fail() {
  const g = read();
  g.fails += 1;
  if (g.fails >= MAX_FAILS) { g.fails = 0; g.until = Date.now() + LOCK_MS; }
  write(g);
}

/** Client-side throttle is a courtesy; the real limits are Supabase Auth rate limits / CAPTCHA (see SETUP.md). */
export async function signIn(email, password) {
  if (lockRemaining() > 0) { const e = new Error('locked'); e.locked = true; throw e; }
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) { fail(); throw new Error('Invalid email or password.'); }
  let admin = false;
  try { admin = await isAdmin(); } catch (e) { await sb.auth.signOut(); throw new Error('Could not verify access. Please try again.'); }
  if (!admin) { await sb.auth.signOut(); fail(); throw new Error('Invalid email or password.'); }
  write({ fails: 0, until: 0 });
  try { localStorage.setItem('sj_no_track', '1'); } catch (e) { /* ignore */ }   // keep my own visits out of the analytics
}

export async function signOut(everywhere = false) {
  await sb.auth.signOut({ scope: everywhere ? 'global' : 'local' });
}

export async function changePassword(newPassword) { ok(await sb.auth.updateUser({ password: newPassword })); }

/** Re-checks the password of the signed-in admin (used to unlock the private vault). Shares the login throttle. */
export async function verifyPassword(password) {
  if (lockRemaining() > 0) throw new Error('Too many attempts. Try again later.');
  const { data: { session } } = await sb.auth.getSession();
  if (!session?.user?.email) throw new Error('Please sign in again.');
  const { error } = await sb.auth.signInWithPassword({ email: session.user.email, password });
  if (error) { fail(); throw new Error('Incorrect password.'); }
  write({ fails: 0, until: 0 });
}
