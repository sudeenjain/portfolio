// One shared native <dialog>: focus trap, Esc and backdrop-close come from the platform.
import { icon } from './icons.js';

let dlg;
function ensure() {
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.className = 'modal';
  dlg.setAttribute('aria-label', 'Details');
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  dlg.addEventListener('close', () => { document.documentElement.classList.remove('modal-open'); dlg.dispatchEvent(new CustomEvent('modal-closed')); });
  dlg.addEventListener('click', (e) => {            // gallery thumbnails
    const t = e.target.closest('.thumbs button');
    if (!t) return;
    const main = dlg.querySelector('[data-main-image]');
    main.src = t.dataset.src; main.alt = t.dataset.alt;
    dlg.querySelectorAll('.thumbs button').forEach((b) => b.removeAttribute('aria-current'));
    t.setAttribute('aria-current', 'true');
  });
  document.body.appendChild(dlg);
  return dlg;
}

export function openModal(html, { wide = false, label = 'Details', onClose } = {}) {
  const d = ensure();
  d.className = 'modal' + (wide ? ' wide' : '');
  d.setAttribute('aria-label', label);
  d.innerHTML = `<button class="icon-btn modal-close" type="button" data-close aria-label="Close dialog">${icon('x')}</button><div class="modal-scroll">${html}</div>`;
  document.documentElement.classList.add('modal-open');
  if (onClose) d.addEventListener('modal-closed', onClose, { once: true });
  if (!d.open) d.showModal();
  d.querySelector('.modal-scroll').scrollTop = 0;
  return d;
}
export const closeModal = () => { if (dlg?.open) dlg.close(); };
