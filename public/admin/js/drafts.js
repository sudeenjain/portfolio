// Automatic drafts for the admin forms. Whatever you type is kept in this browser (localStorage) every couple of seconds,
// when you switch tab/page, close the dialog or reload, and is put back the next time you open the same form.
// A draft is removed when you save, or when you press "Discard draft". It never touches the database.
import { applyValues, looseValues } from './forms.js';

const PREFIX = 'sj-draft:v1:';
const read = (key) => { try { return JSON.parse(localStorage.getItem(PREFIX + key)); } catch (e) { return null; } };
const write = (key, value) => { try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch (e) { return false; } };

export const hasDraft = (key) => !!read(key)?.values;
export const clearDraft = (key) => { try { localStorage.removeItem(PREFIX + key); } catch (e) { /* storage blocked */ } };

const clock = (ms) => new Date(ms).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });

/**
 * attachDraft(form, defs, key): call after bindFields(). Restores a saved draft into the form (with a notice and a Discard
 * button), then keeps saving changes. Returns { clear(), flush() }: call clear() after a successful save.
 */
export function attachDraft(form, defs, key) {
  const baseline = JSON.stringify(looseValues(form, defs));
  const baseValues = JSON.parse(baseline);
  let done = false, last = baseline, debounce, timer;

  let status = form.querySelector('.draft-status');
  if (!status) {
    status = document.createElement('span'); status.className = 'draft-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    const actions = form.querySelector('.form-actions');
    if (actions) actions.prepend(status);
  }

  const save = () => {
    if (done) return;
    const now = JSON.stringify(looseValues(form, defs));
    if (now === last) return;
    last = now;
    if (now === baseline) { clearDraft(key); status.textContent = ''; return; }          // back to the saved version: nothing to keep
    status.textContent = write(key, { savedAt: Date.now(), values: JSON.parse(now) }) ? `Draft saved ${clock(Date.now())}` : 'Could not keep a draft (browser storage is full or blocked)';
  };
  const onHide = () => { if (document.visibilityState === 'hidden') save(); };
  const stop = () => { clearInterval(timer); clearTimeout(debounce); document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', save); };

  const saved = read(key);
  if (saved?.values) {
    applyValues(form, defs, saved.values);
    last = JSON.stringify(looseValues(form, defs));
    const note = document.createElement('div');
    note.className = 'draft-note'; note.setAttribute('role', 'status');
    note.innerHTML = `<span>Your unsaved draft from ${clock(saved.savedAt)} was restored.</span><button class="btn btn-ghost btn-sm" type="button">Discard draft</button>`;
    note.querySelector('button').onclick = () => {
      clearDraft(key); applyValues(form, defs, baseValues); last = baseline; status.textContent = ''; note.remove();
    };
    const h2 = form.querySelector(':scope > h2');
    if (h2) h2.after(note); else form.prepend(note);
    status.textContent = `Draft saved ${clock(saved.savedAt)}`;
  }

  form.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(save, 500); });
  form.addEventListener('change', () => { clearTimeout(debounce); debounce = setTimeout(save, 200); });
  document.addEventListener('visibilitychange', onHide);
  addEventListener('pagehide', save);
  // Also catches changes that fire no event (an image upload finishing) and the form being removed (dialog closed, other admin page opened).
  timer = setInterval(() => { save(); if (done || !form.isConnected) stop(); }, 2000);

  return {
    flush: save,
    clear() { done = true; stop(); clearDraft(key); status.textContent = ''; form.querySelector('.draft-note')?.remove(); },
  };
}
