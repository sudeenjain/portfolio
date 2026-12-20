// Private document vault: names + files (images, PDFs, Office docs) stored in the PRIVATE "vault" bucket.
// Files are never public and have no long-lived URLs: they are downloaded with the admin's session into a blob
// (shown / downloaded / shared from memory) and the blob URL is revoked when the dialog closes.
// The password "unlock" below is a UI barrier for an unattended phone; the real protection is RLS (see SETUP.md).
import { icon } from '/js/lib/icons.js';
import { debounce, esc } from '/js/lib/ui.js';
import { sb, ok, VAULT } from '../supa.js';
import { verifyPassword } from '../auth.js';
import { busy, confirmDialog, fail, fmtDateTime, openDialog, toast } from '../ui.js';

const MAX = 25 * 1024 * 1024;
const IDLE_MS = 5 * 60 * 1000, HIDDEN_MS = 60 * 1000;
const CATEGORIES = ['Identity', 'Education', 'Finance', 'Medical', 'Property', 'Work', 'Travel', 'Other'];
const EXT = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif',
  txt: 'text/plain', csv: 'text/csv', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*,application/pdf';
const OK_MIME = new Set(Object.values(EXT));

/* ---------- lock state (memory only: closing or reloading the app locks it) ---------- */
let unlocked = false, lastActive = 0, hiddenAt = 0, repaint = null;
const lock = (msg = '') => { unlocked = false; repaint?.(msg); };
const touch = () => { if (unlocked) lastActive = Date.now(); };
document.addEventListener('pointerdown', touch, { passive: true });
document.addEventListener('keydown', touch);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (unlocked && hiddenAt && Date.now() - hiddenAt > HIDDEN_MS) lock('Locked while the app was in the background.');
});

/* ---------- helpers ---------- */
const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const extOf = (name) => (/\.([A-Za-z0-9]{1,5})$/.exec(name || '')?.[1] || '').toLowerCase();
const mimeOf = (file) => (OK_MIME.has(file.type) ? file.type : EXT[extOf(file.name)] || '');
const isImage = (d) => /^image\/(jpeg|png|webp|gif)$/.test(d.mime_type);
const kind = (d) => (d.mime_type.startsWith('image/') ? 'image' : 'file');

async function getBlob(doc) {
  const { data, error } = await sb.storage.from(VAULT).download(doc.file_path);
  if (error || !data) throw new Error(error?.message || 'Could not download the file');
  return data.type ? data : new Blob([data], { type: doc.mime_type });
}
function saveBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const downloadName = (d) => d.file_name || `${d.name}.${extOf(d.file_path)}`;

/* ---------- view ---------- */
export async function viewVault(el) {
  let docs = [], query = '', cat = '';
  let timer;
  const cleanups = [];

  const paintGate = (message = '') => {
    el.innerHTML = `<div class="view-head"><div><h1>Private docs</h1><p>Your personal documents, visible only to you.</p></div></div>
      <div class="panel vault-gate"><div class="vault-lock" aria-hidden="true">${icon('lock', { size: 36 })}</div>
        <h2>Vault is locked</h2><p class="muted">Enter your admin password to open your private documents.</p>
        <form data-unlock class="admin-form" autocomplete="off"><label>Password<input class="field" type="password" name="pw" autocomplete="current-password" required></label>
          <p class="err" data-err role="alert">${esc(message)}</p>
          <div class="form-actions"><button class="btn btn-primary" type="submit">${icon('lock', { size: 16 })} Unlock</button></div></form></div>`;
    const f = el.querySelector('[data-unlock]');
    f.pw.focus();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = el.querySelector('[data-err]');
      err.textContent = '';
      await busy(f.querySelector('button'), async () => {
        try { await verifyPassword(f.pw.value); f.pw.value = ''; unlocked = true; lastActive = Date.now(); await paintVault(); }
        catch (ex) { f.pw.value = ''; err.textContent = ex.message; }
      });
    });
  };

  async function paintVault() {
    el.innerHTML = `<div class="view-head"><div><h1>Private docs</h1><p>Stored in a private bucket. Only you can open them.</p></div>
      <div class="actions"><button class="btn btn-ghost" type="button" data-lock>${icon('lock', { size: 16 })} Lock</button>
      <button class="btn btn-primary" type="button" data-add>${icon('plus', { size: 18 })} Add document</button></div></div>
      <div class="toolbar-admin"><div class="search">${icon('search')}<input type="search" placeholder="Search documents…" aria-label="Search documents" data-q></div>
        <select class="field vault-cat" aria-label="Filter by category" data-cat><option value="">All categories</option></select></div>
      <div class="rows vault-list" data-rows aria-busy="true"></div>`;
    const rowsEl = el.querySelector('[data-rows]'), catSel = el.querySelector('[data-cat]');

    const draw = () => {
      rowsEl.setAttribute('aria-busy', 'false');
      const cats = [...new Set(docs.map((d) => d.category))].sort();
      catSel.innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option${c === cat ? ' selected' : ''}>${esc(c)}</option>`).join('');
      const q = query.toLowerCase();
      const v = docs.filter((d) => (!cat || d.category === cat) && (!q || `${d.name} ${d.category} ${d.notes} ${d.file_name}`.toLowerCase().includes(q)));
      rowsEl.innerHTML = v.length ? v.map((d) => `<article class="doc" data-id="${esc(d.id)}">
          <button class="doc-open" type="button" data-act="view" aria-label="View ${esc(d.name)}">
            <span class="doc-ico ${kind(d)}">${icon(kind(d) === 'image' ? 'image' : 'file', { size: 24 })}<small>${esc(extOf(d.file_path) || 'file')}</small></span>
            <span class="doc-main"><strong>${esc(d.name)}</strong><span class="row-sub">${esc(d.category)} · ${esc(fmtSize(d.size_bytes))} · ${esc(fmtDateTime(d.created_at))}</span></span></button>
          <div class="doc-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-act="download">${icon('download', { size: 16 })} Download</button>
            <button class="btn btn-ghost btn-sm" type="button" data-act="edit">${icon('edit', { size: 16 })} Edit</button>
            <button class="btn btn-ghost btn-sm btn-danger" type="button" data-act="del">${icon('trash', { size: 16 })} Delete</button></div></article>`).join('')
        : `<div class="empty"><h3>${docs.length ? 'No matching documents' : 'No documents yet'}</h3><p class="muted">${docs.length ? 'Try a different search.' : 'Tap “Add document” to store your first file.'}</p></div>`;
    };

    try { docs = ok(await sb.from('private_docs').select('*').order('created_at', { ascending: false })); draw(); }
    catch (e) { rowsEl.innerHTML = `<div class="error-box" role="alert"><span>${esc(e.message)}</span><span class="muted">Did you run supabase/vault.sql?</span></div>`; return; }

    el.querySelector('[data-lock]').onclick = () => lock();
    el.querySelector('[data-q]').addEventListener('input', debounce((e) => { query = e.target.value.trim(); draw(); }, 150));
    catSel.addEventListener('change', () => { cat = catSel.value; draw(); });
    el.querySelector('[data-add]').onclick = () => form(null);
    rowsEl.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const d = docs.find((x) => x.id === b.closest('[data-id]').dataset.id);
      if (!d) return;
      touch();
      try {
        if (b.dataset.act === 'view') await preview(d);
        if (b.dataset.act === 'download') await busy(b, async () => { saveBlob(await getBlob(d), downloadName(d)); });
        if (b.dataset.act === 'edit') form(d);
        if (b.dataset.act === 'del' && await confirmDialog(`Delete “${d.name}” and its file permanently?`)) {
          const { error } = await sb.storage.from(VAULT).remove([d.file_path]);
          if (error) throw new Error(error.message);
          ok(await sb.from('private_docs').delete().eq('id', d.id));
          docs = docs.filter((x) => x.id !== d.id); draw(); toast('Deleted', 'ok');
        }
      } catch (err) { fail(err); }
    });

    /* ----- preview ----- */
    async function preview(d) {
      const dlg = openDialog(`<div class="admin-form"><h2>${esc(d.name)}</h2><p class="muted" role="status">Opening securely…</p></div>`, { label: d.name, cls: 'form-dialog' });
      let url = '';
      dlg.addEventListener('close', () => { if (url) URL.revokeObjectURL(url); });
      try {
        const blob = await getBlob(d);
        url = URL.createObjectURL(blob);
        const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([blob], downloadName(d), { type: blob.type })] });
        dlg.querySelector('.modal-scroll').innerHTML = `<div class="admin-form"><h2>${esc(d.name)}</h2>
          ${isImage(d) ? `<img class="vault-img" src="${url}" alt="${esc(d.name)}">`
            : `<div class="vault-file">${icon('file', { size: 40 })}<p>${esc(d.file_name || d.name)}</p>${d.mime_type === 'application/pdf' ? `<a class="btn btn-primary" href="${url}" target="_blank" rel="noopener">${icon('external', { size: 16 })} Open PDF</a>` : '<p class="muted">Preview isn’t available for this type. Download it to open.</p>'}</div>`}
          <dl class="dl"><dt>Category</dt><dd>${esc(d.category)}</dd><dt>File</dt><dd>${esc(d.file_name || '—')} · ${esc(fmtSize(d.size_bytes))}</dd><dt>Added</dt><dd>${esc(fmtDateTime(d.created_at))}</dd></dl>
          ${d.notes ? `<div><strong>Notes</strong><p class="vault-notes">${esc(d.notes)}</p></div>` : ''}
          <div class="form-actions">${canShare ? `<button class="btn btn-ghost" type="button" data-share>${icon('share', { size: 16 })} Share</button>` : ''}
            <button class="btn btn-primary" type="button" data-dl>${icon('download', { size: 16 })} Download</button></div></div>`;
        dlg.querySelector('[data-dl]').onclick = () => saveBlob(blob, downloadName(d));
        dlg.querySelector('[data-share]')?.addEventListener('click', async () => {
          try { await navigator.share({ files: [new File([blob], downloadName(d), { type: blob.type })], title: d.name }); } catch (err) { if (err.name !== 'AbortError') fail(err); }
        });
      } catch (err) { dlg.close(); throw err; }
    }

    /* ----- add / edit ----- */
    function form(d) {
      const dlg = openDialog(`<form class="admin-form" novalidate><h2>${d ? 'Edit document' : 'Add document'}</h2>
        <div class="form-grid two">
          <label>Name<input class="field" name="name" maxlength="120" required value="${esc(d?.name || '')}" placeholder="e.g. Aadhaar card"><span class="err" data-e="name"></span></label>
          <label>Category<input class="field" name="category" list="vault-cats" maxlength="40" value="${esc(d?.category || 'Other')}"><datalist id="vault-cats">${CATEGORIES.map((c) => `<option value="${c}">`).join('')}</datalist></label></div>
        <label>Notes <span class="help">(optional)</span><textarea class="field" name="notes" maxlength="2000">${esc(d?.notes || '')}</textarea></label>
        <div class="img-field"><span><strong>File</strong> <span class="help">${d ? 'Leave empty to keep the current file. ' : ''}PDF, images, Word, Excel, PowerPoint, text. Max 25 MB.</span></span>
          <div class="actions"><label class="btn btn-ghost btn-sm">${icon('upload', { size: 16 })} Choose file<input class="sr-only" type="file" name="file" accept="${ACCEPT}"></label>
            <label class="btn btn-ghost btn-sm">${icon('camera', { size: 16 })} Take photo<input class="sr-only" type="file" name="cam" accept="image/*" capture="environment"></label></div>
          <p class="hint" data-picked>${d ? esc(d.file_name || 'Current file kept') : 'No file chosen'}</p><span class="err" data-e="file"></span></div>
        <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${d ? 'Save' : 'Upload'}</button></div></form>`,
      { label: d ? 'Edit document' : 'Add document', cls: 'form-dialog' });
      const f = dlg.querySelector('form'), picked = dlg.querySelector('[data-picked]');
      let file = null;
      const pick = (e) => { const x = e.target.files[0]; if (!x) return; file = x; picked.textContent = `${x.name || 'photo'} · ${fmtSize(x.size)}`; if (!f.elements.name.value.trim()) f.elements.name.value = (x.name || '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 120); };
      f.file.addEventListener('change', pick); f.cam.addEventListener('change', pick);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = (k, m) => { dlg.querySelector(`[data-e="${k}"]`).textContent = m; return !!m; };
        const name = f.elements.name.value.trim();
        let bad = err('name', name ? '' : 'Give the document a name.');
        const mime = file ? mimeOf(file) : d?.mime_type;
        bad = err('file', !d && !file ? 'Choose a file or take a photo.' : file && !mime ? 'This file type is not supported.' : file && file.size > MAX ? 'File is larger than 25 MB.' : '') || bad;
        if (bad) return;
        await busy(f.querySelector('[type=submit]'), async () => {
          let newPath = '';
          try {
            const meta = { name, category: f.category.value.trim() || 'Other', notes: f.notes.value.trim() };
            if (file) {
              const ext = extOf(file.name) || mime.split('/')[1].replace('jpeg', 'jpg');
              newPath = `${crypto.randomUUID()}.${ext}`;
              const up = await sb.storage.from(VAULT).upload(newPath, file, { contentType: mime, cacheControl: '0', upsert: false });
              if (up.error) throw new Error(up.error.message);
              Object.assign(meta, { file_path: newPath, file_name: (file.name || `photo.${ext}`).slice(0, 200), mime_type: mime, size_bytes: file.size });
            }
            if (d) {
              ok(await sb.from('private_docs').update(meta).eq('id', d.id));
              if (newPath) await sb.storage.from(VAULT).remove([d.file_path]);
              Object.assign(d, meta);
            } else { docs.unshift(ok(await sb.from('private_docs').insert(meta).select().single())); }
            dlg.close(); draw(); toast(d ? 'Saved' : 'Document stored', 'ok');
          } catch (ex) {
            if (newPath) await sb.storage.from(VAULT).remove([newPath]).catch(() => {});
            fail(ex, 'Could not save');
          }
        });
      });
    }
  }

  repaint = (msg) => { if (!el.isConnected) return; document.querySelectorAll('dialog.modal').forEach((m) => m.close()); paintGate(msg); };
  timer = setInterval(() => { if (unlocked && Date.now() - lastActive > IDLE_MS) lock('Locked after 5 minutes of inactivity.'); }, 15000);
  cleanups.push(() => clearInterval(timer));

  if (unlocked && Date.now() - lastActive < IDLE_MS) { lastActive = Date.now(); await paintVault(); } else { unlocked = false; paintGate(); }
  return () => { cleanups.forEach((fn) => fn()); repaint = null; };
}
