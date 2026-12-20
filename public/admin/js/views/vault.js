// Private document vault: names + files (images, PDFs, Office docs) stored in the PRIVATE "vault" bucket.
// Files are never public and have no long-lived URLs: they are downloaded with the admin's session into a blob
// (shown / downloaded / shared from memory) and the blob URL is revoked when the dialog closes.
// The password "unlock" below is a UI barrier for an unattended phone; the real protection is RLS (see SETUP.md).
import { icon } from '../../../js/lib/icons.js';
import { debounce, esc } from '../../../js/lib/ui.js';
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
const MAX_FILES = 20;
const NEW_CAT = '__new__';
const ci = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0;
const cleanCat = (v) => v.replace(/\s+/g, ' ').trim().slice(0, 40);
/** Reuse the exact spelling of an existing category (so "marks card" and "Marks card" never become two). */
const canonCat = (v, known) => { const c = cleanCat(v) || 'Other'; return known.find((k) => ci(k, c)) || c; };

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
      <button class="btn btn-primary" type="button" data-add>${icon('plus', { size: 18 })} Add documents</button></div></div>
      <div class="toolbar-admin"><div class="search">${icon('search')}<input type="search" placeholder="Search documents…" aria-label="Search documents" data-q></div></div>
      <div class="vault-cats" role="group" aria-label="Filter by category" data-cats></div>
      <div class="rows vault-list" data-rows aria-busy="true"></div>`;
    const rowsEl = el.querySelector('[data-rows]'), catsEl = el.querySelector('[data-cats]');

    /** Categories in use (with counts), most used first. */
    const usedCats = () => {
      const m = new Map();
      docs.forEach((d) => { const k = [...m.keys()].find((x) => ci(x, d.category)) || d.category; m.set(k, (m.get(k) || 0) + 1); });
      return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    };
    const knownCats = () => {
      const used = usedCats().map(([c]) => c);
      return [...used, ...CATEGORIES.filter((c) => !used.some((u) => ci(u, c)))];
    };

    const draw = () => {
      rowsEl.setAttribute('aria-busy', 'false');
      const used = usedCats();
      if (cat && !used.some(([c]) => ci(c, cat))) cat = '';            // the chosen category no longer exists (renamed / emptied)
      catsEl.innerHTML = docs.length ? [`<button type="button" class="chip-btn" data-cat="" aria-pressed="${!cat}">All <small>${docs.length}</small></button>`,
        ...used.map(([c, n]) => `<button type="button" class="chip-btn" data-cat="${esc(c)}" aria-pressed="${ci(c, cat)}">${esc(c)} <small>${n}</small></button>`),
        cat ? `<button type="button" class="chip-btn ghost" data-rename>${icon('edit', { size: 14 })} Rename “${esc(cat)}”</button>` : ''].join('') : '';
      const q = query.toLowerCase();
      const v = docs.filter((d) => (!cat || ci(d.category, cat)) && (!q || `${d.name} ${d.category} ${d.notes} ${d.file_name}`.toLowerCase().includes(q)));
      rowsEl.innerHTML = v.length ? v.map((d) => `<article class="doc" data-id="${esc(d.id)}">
          <button class="doc-open" type="button" data-act="view" aria-label="View ${esc(d.name)}">
            <span class="doc-ico ${kind(d)}">${icon(kind(d) === 'image' ? 'image' : 'file', { size: 24 })}<small>${esc(extOf(d.file_path) || 'file')}</small></span>
            <span class="doc-main"><strong>${esc(d.name)}</strong><span class="row-sub">${esc(d.category)} · ${esc(fmtSize(d.size_bytes))} · ${esc(fmtDateTime(d.created_at))}</span></span></button>
          <div class="doc-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-act="download">${icon('download', { size: 16 })} Download</button>
            <button class="btn btn-ghost btn-sm" type="button" data-act="edit">${icon('edit', { size: 16 })} Edit</button>
            <button class="btn btn-ghost btn-sm btn-danger" type="button" data-act="del">${icon('trash', { size: 16 })} Delete</button></div></article>`).join('')
        : `<div class="empty"><h3>${docs.length ? 'No matching documents' : 'No documents yet'}</h3><p class="muted">${docs.length ? 'Try a different search or category.' : 'Tap “Add documents” to store your first files.'}</p></div>`;
    };

    try { docs = ok(await sb.from('private_docs').select('*').order('created_at', { ascending: false })); draw(); }
    catch (e) { rowsEl.innerHTML = `<div class="error-box" role="alert"><span>${esc(e.message)}</span><span class="muted">Did you run supabase/vault.sql?</span></div>`; return; }

    el.querySelector('[data-lock]').onclick = () => lock();
    el.querySelector('[data-q]').addEventListener('input', debounce((e) => { query = e.target.value.trim(); draw(); }, 150));
    catsEl.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-rename')) { touch(); renameCategory(); return; }
      cat = b.dataset.cat; draw();
    });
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

    /* ----- category helpers for the dialogs ----- */
    const catField = (selected) => {
      const list = knownCats();
      return `<label>Category<select class="field" name="category">${list.map((c) => `<option${ci(c, selected) ? ' selected' : ''}>${esc(c)}</option>`).join('')}<option value="${NEW_CAT}">＋ New category…</option></select></label>
        <label data-newcat hidden>New category name<input class="field" name="newcat" maxlength="40" placeholder="e.g. 10th marks card" autocomplete="off"></label>`;
    };
    const wireCat = (f) => {
      const sel = f.elements.category, nw = f.elements.newcat, box = f.querySelector('[data-newcat]');
      sel.addEventListener('change', () => { box.hidden = sel.value !== NEW_CAT; if (!box.hidden) nw.focus(); });
      return () => canonCat(sel.value === NEW_CAT ? nw.value : sel.value, knownCats());
    };

    function renameCategory() {
      const old = cat; if (!old) return;
      const dlg = openDialog(`<form class="admin-form" novalidate><h2>Rename category</h2>
        <label>Category name<input class="field" name="to" maxlength="40" value="${esc(old)}" required></label>
        <p class="hint">Every document in “${esc(old)}” moves to the new name. If that name already exists, they are merged.</p><span class="err" data-e="to"></span>
        <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Rename</button></div></form>`, { label: 'Rename category', cls: 'form-dialog' });
      const f = dlg.querySelector('form'); f.elements.to.select();
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const others = knownCats().filter((c) => !ci(c, old));
        const to = canonCat(f.elements.to.value, others);
        if (!cleanCat(f.elements.to.value)) { dlg.querySelector('[data-e=to]').textContent = 'Enter a name.'; return; }
        await busy(f.querySelector('[type=submit]'), async () => {
          try {
            const ids = docs.filter((d) => ci(d.category, old)).map((d) => d.id);
            ok(await sb.from('private_docs').update({ category: to }).in('id', ids));
            docs.forEach((d) => { if (ids.includes(d.id)) d.category = to; });
            cat = to; dlg.close(); draw(); toast('Category renamed', 'ok');
          } catch (ex) { fail(ex, 'Could not rename'); }
        });
      });
    }

    /* ----- add (many files) / edit (one document) ----- */
    function form(d) {
      const queue = [];                                     // add mode: [{ file, name, error }]
      const dlg = openDialog(`<form class="admin-form" novalidate><h2>${d ? 'Edit document' : 'Add documents'}</h2>
        ${d ? `<label>Name<input class="field" name="name" maxlength="120" required value="${esc(d.name)}"><span class="err" data-e="name"></span></label>` : ''}
        <div class="img-field"><span><strong>${d ? 'Replace file' : 'Files'}</strong> <span class="help">${d ? '(optional). ' : 'Pick several at once. '}PDF, images, Word, Excel, PowerPoint, text. Max 25 MB each${d ? '' : `, up to ${MAX_FILES} at a time`}.</span></span>
          <div class="actions"><label class="btn btn-ghost btn-sm">${icon('upload', { size: 16 })} ${d ? 'Choose file' : 'Choose files'}<input class="sr-only" type="file" name="file" accept="${ACCEPT}"${d ? '' : ' multiple'}></label>
            <label class="btn btn-ghost btn-sm">${icon('camera', { size: 16 })} Take photo<input class="sr-only" type="file" name="cam" accept="image/*" capture="environment"></label></div>
          <p class="hint" data-picked>${d ? esc(d.file_name || 'Current file is kept') : 'No files chosen'}</p><span class="err" data-e="file" role="alert"></span>
          <ul class="queue" data-queue></ul></div>
        <div class="form-grid two">${catField(d?.category || cat || usedCats()[0]?.[0] || 'Other')}</div>
        <label>Notes <span class="help">(optional${d ? '' : ', applies to every file'})</span><textarea class="field" name="notes" maxlength="2000">${esc(d?.notes || '')}</textarea></label>
        <p class="hint" data-progress role="status"></p>
        <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${d ? 'Save' : 'Upload'}</button></div></form>`,
      { label: d ? 'Edit document' : 'Add documents', cls: 'form-dialog' });
      const f = dlg.querySelector('form'), picked = dlg.querySelector('[data-picked]'), list = dlg.querySelector('[data-queue]'), submit = f.querySelector('[type=submit]');
      const getCat = wireCat(f);
      const fileErr = (m) => { dlg.querySelector('[data-e="file"]').textContent = m; };
      const baseName = (x) => (x.name || 'Photo').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 120) || 'Document';

      const paint = () => {
        list.innerHTML = queue.map((q, i) => `<li data-i="${i}"><span class="q-ico">${icon(q.file.type.startsWith('image/') ? 'image' : 'file', { size: 18 })}</span>
          <input class="field" aria-label="Name for file ${i + 1}" maxlength="120" value="${esc(q.name)}" data-name>
          <small>${esc(fmtSize(q.file.size))}</small><button class="icon-btn" type="button" data-rm aria-label="Remove ${esc(q.name)}">${icon('x', { size: 16 })}</button>
          ${q.error ? `<span class="err">${esc(q.error)}</span>` : ''}</li>`).join('');
        if (!d) { picked.textContent = queue.length ? `${queue.length} file${queue.length > 1 ? 's' : ''} ready` : 'No files chosen'; submit.textContent = queue.length > 1 ? `Upload ${queue.length} files` : 'Upload'; }
      };
      let single = null;                                    // edit mode: replacement file
      const take = (files) => {
        const problems = [];
        for (const x of files) {
          const m = mimeOf(x);
          if (!m) problems.push(`${x.name}: unsupported type`);
          else if (x.size > MAX) problems.push(`${x.name}: larger than 25 MB`);
          else if (d) { single = x; picked.textContent = `${x.name || 'photo'} · ${fmtSize(x.size)}`; }
          else if (queue.length >= MAX_FILES) { problems.push(`Only ${MAX_FILES} files at a time`); break; }
          else queue.push({ file: x, name: baseName(x) });
        }
        fileErr(problems.join(' · ')); paint();
      };
      f.elements.file.addEventListener('change', (e) => { take([...e.target.files]); e.target.value = ''; });
      f.elements.cam.addEventListener('change', (e) => { take([...e.target.files]); e.target.value = ''; });
      list.addEventListener('input', (e) => { const li = e.target.closest('li'); if (li && e.target.matches('[data-name]')) queue[+li.dataset.i].name = e.target.value; });
      list.addEventListener('click', (e) => { const rm = e.target.closest('[data-rm]'); if (rm) { queue.splice(+rm.closest('li').dataset.i, 1); paint(); } });
      paint();

      const store = async (file, meta) => {
        const mime = mimeOf(file), ext = extOf(file.name) || mime.split('/')[1].replace('jpeg', 'jpg');
        const path = `${crypto.randomUUID()}.${ext}`;
        const up = await sb.storage.from(VAULT).upload(path, file, { contentType: mime, cacheControl: '0', upsert: false });
        if (up.error) throw new Error(up.error.message);
        return { ...meta, file_path: path, file_name: (file.name || `photo.${ext}`).slice(0, 200), mime_type: mime, size_bytes: file.size };
      };

      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const category = getCat(), notes = f.elements.notes.value.trim();
        if (f.elements.category.value === NEW_CAT && !cleanCat(f.elements.newcat.value)) { f.elements.newcat.focus(); fileErr('Type the new category name.'); return; }
        fileErr('');
        if (d) {                                                      // ---- edit one ----
          const name = f.elements.name.value.trim();
          if (!name) { dlg.querySelector('[data-e=name]').textContent = 'Give the document a name.'; return; }
          await busy(submit, async () => {
            let meta = { name, category, notes }, newPath = '';
            try {
              if (single) { meta = await store(single, meta); newPath = meta.file_path; }
              ok(await sb.from('private_docs').update(meta).eq('id', d.id));
              if (newPath) await sb.storage.from(VAULT).remove([d.file_path]);
              Object.assign(d, meta); dlg.close(); draw(); toast('Saved', 'ok');
            } catch (ex) { if (newPath) await sb.storage.from(VAULT).remove([newPath]).catch(() => {}); fail(ex, 'Could not save'); }
          });
          return;
        }
        if (!queue.length) { fileErr('Choose at least one file or take a photo.'); return; }   // ---- add many ----
        const empty = queue.findIndex((q) => !q.name.trim());
        if (empty >= 0) { queue[empty].error = 'Give this file a name.'; paint(); return; }
        const progress = dlg.querySelector('[data-progress]'), total = queue.length;
        let done = 0;
        await busy(submit, async () => {
          for (const q of [...queue]) {
            progress.textContent = `Uploading ${done + 1} of ${total}…`;
            let meta = null;
            try {
              meta = await store(q.file, { name: q.name.trim(), category, notes });
              docs.unshift(ok(await sb.from('private_docs').insert(meta).select().single()));
              queue.splice(queue.indexOf(q), 1); done++;
            } catch (ex) {
              if (meta) await sb.storage.from(VAULT).remove([meta.file_path]).catch(() => {});
              q.error = ex.message || 'Upload failed';
            }
          }
        });
        progress.textContent = '';
        docs.sort((x, y) => y.created_at.localeCompare(x.created_at));
        draw();
        if (!queue.length) { dlg.close(); toast(done > 1 ? `${done} documents stored` : 'Document stored', 'ok'); }
        else { paint(); toast(`${done} stored, ${queue.length} failed. Fix and try again.`, 'error'); }
      });
    }
  }

  repaint = (msg) => { if (!el.isConnected) return; document.querySelectorAll('dialog.modal').forEach((m) => m.close()); paintGate(msg); };
  timer = setInterval(() => { if (unlocked && Date.now() - lastActive > IDLE_MS) lock('Locked after 5 minutes of inactivity.'); }, 15000);
  cleanups.push(() => clearInterval(timer));

  if (unlocked && Date.now() - lastActive < IDLE_MS) { lastActive = Date.now(); await paintVault(); } else { unlocked = false; paintGate(); }
  return () => { cleanups.forEach((fn) => fn()); repaint = null; };
}
