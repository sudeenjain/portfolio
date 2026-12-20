import { icon } from '../../js/lib/icons.js';
import { esc } from '../../js/lib/ui.js';

export function toast(message, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3200);
}
export const fail = (e, prefix = '') => { console.error(e); toast((prefix ? prefix + ': ' : '') + (e?.message || 'Something went wrong'), 'error'); };

/** Runs fn, disabling the button meanwhile. */
export async function busy(btn, fn) {
  btn.disabled = true;
  try { return await fn(); } finally { btn.disabled = false; }
}

function dialog(className = '') {
  const d = document.createElement('dialog');
  d.className = `modal ${className}`;
  d.addEventListener('close', () => { document.documentElement.classList.remove('modal-open'); d.remove(); });
  document.body.appendChild(d);
  return d;
}

export function confirmDialog(message, { confirmLabel = 'Delete', danger = true } = {}) {
  return new Promise((resolve) => {
    const d = dialog();
    d.setAttribute('aria-label', 'Confirm');
    d.innerHTML = `<div class="admin-form"><h2>Are you sure?</h2><p>${esc(message)}</p>
      <div class="form-actions"><button class="btn btn-ghost" type="button" data-no>Cancel</button><button class="btn ${danger ? 'btn-primary btn-danger-solid' : 'btn-primary'}" type="button" data-yes>${esc(confirmLabel)}</button></div></div>`;
    let result = false;
    d.querySelector('[data-no]').onclick = () => d.close();
    d.querySelector('[data-yes]').onclick = () => { result = true; d.close(); };
    d.addEventListener('close', () => resolve(result));
    document.documentElement.classList.add('modal-open');
    d.showModal();
    d.querySelector('[data-no]').focus();
  });
}

/** Opens a dialog with arbitrary HTML; returns the dialog element (call .close() to dismiss). */
export function openDialog(html, { label = 'Dialog', cls = '' } = {}) {
  const d = dialog(cls);
  d.setAttribute('aria-label', label);
  d.innerHTML = `<button class="icon-btn modal-close" type="button" data-close aria-label="Close">${icon('x')}</button><div class="modal-scroll">${html}</div>`;
  d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) d.close(); });
  document.documentElement.classList.add('modal-open');
  d.showModal();
  return d;
}

export const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
export const fmtNum = (n) => new Intl.NumberFormat().format(n ?? 0);

/** Drag-and-drop (mouse, touch, keyboard) reordering. onReorder receives ids in the new order. */
export function makeSortable(container, { itemSel = '.row-item', handleSel = '.grip', idAttr = 'id', onReorder }) {
  let dragEl = null;
  const items = () => [...container.querySelectorAll(itemSel)];
  const ids = () => items().map((i) => i.dataset[idAttr]);
  container.addEventListener('pointerdown', (e) => {
    const h = e.target.closest(handleSel);
    if (!h) return;
    dragEl = h.closest(itemSel);
    dragEl.classList.add('dragging');
    h.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  container.addEventListener('pointermove', (e) => {
    if (!dragEl) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest(itemSel);
    if (!over || over === dragEl || over.parentElement !== container) return;
    const r = over.getBoundingClientRect();
    container.insertBefore(dragEl, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
  });
  const end = () => { if (!dragEl) return; dragEl.classList.remove('dragging'); dragEl = null; onReorder(ids()); };
  container.addEventListener('pointerup', end);
  container.addEventListener('pointercancel', end);
  container.addEventListener('keydown', (e) => {
    const h = e.target.closest(handleSel);
    if (!h || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const it = h.closest(itemSel);
    const sib = e.key === 'ArrowUp' ? it.previousElementSibling : it.nextElementSibling;
    if (!sib) return;
    container.insertBefore(it, e.key === 'ArrowUp' ? sib : sib.nextSibling);
    h.focus();
    onReorder(ids());
  });
}
