import { esc } from '../../../js/lib/ui.js';
import { changePassword, signOut } from '../auth.js';
import { busy, confirmDialog, fail, toast } from '../ui.js';
import { viewContent } from './content.js';

export async function viewSettings(el) {
  el.innerHTML = '<div data-content></div><section class="panel" data-account></section>';
  await viewContent(el.querySelector('[data-content]'), { sections: ['Branding', 'Analytics'], title: 'Settings', subtitle: 'Logo, favicon, analytics and your account.' });
  const acc = el.querySelector('[data-account]');
  acc.innerHTML = `<h2>Account</h2>
    <form class="admin-form" data-pw novalidate>
      <label>New password<input class="field" type="password" name="p1" autocomplete="new-password" minlength="12"></label>
      <label>Repeat new password<input class="field" type="password" name="p2" autocomplete="new-password" minlength="12"></label>
      <p class="hint">At least 12 characters. Never reuse a password. The password is sent straight to Supabase Auth and is not stored anywhere else.</p>
      <div class="actions"><button class="btn btn-primary" type="submit">Change password</button>
      <button class="btn btn-ghost" type="button" data-all>Sign out of all devices</button></div>
    </form>`;
  const f = acc.querySelector('form');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const [a, b] = [f.p1.value, f.p2.value];
    if (a.length < 12) return toast('Use at least 12 characters.', 'error');
    if (a !== b) return toast('The passwords do not match.', 'error');
    await busy(f.querySelector('[type=submit]'), async () => { try { await changePassword(a); f.reset(); toast('Password changed', 'ok'); } catch (err) { fail(err, 'Could not change password'); } });
  });
  f.querySelector('[data-all]').onclick = async () => { if (await confirmDialog('Sign out on every device, including this one?', { confirmLabel: 'Sign out everywhere', danger: false })) { await signOut(true); location.reload(); } };
}
