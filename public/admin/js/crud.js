// Generic list + add/edit/delete + drag-reorder + quick toggles for one table.
import { recent } from '../../js/lib/data.js';
import { icon } from '../../js/lib/icons.js';
import { debounce, esc, initials, safeUrl } from '../../js/lib/ui.js';
import { sb, ok } from './supa.js';
import { bindFields, readFields, renderFields } from './forms.js';
import { attachDraft, hasDraft } from './drafts.js';
import { busy, confirmDialog, fail, makeSortable, openDialog, toast } from './ui.js';
import { removeByUrl } from './upload.js';

export async function mountCrud(el, cfg) {
  let items = [], query = '';
  el.innerHTML = `
    <div class="view-head"><div><h1>${esc(cfg.title)}</h1><p>${esc(cfg.subtitle || '')}</p></div>
      <div class="actions"><button class="btn btn-primary" type="button" data-add>${icon('plus', { size: 18 })} Add ${esc(cfg.noun)}</button></div></div>
    <div class="toolbar-admin"><div class="search">${icon('search')}<input type="search" placeholder="Search ${esc(cfg.noun)}s…" aria-label="Search ${esc(cfg.noun)}s" data-q></div></div>
    <p class="hint" data-hint></p>
    <div class="rows" data-rows aria-busy="true"></div>`;
  const rowsEl = el.querySelector('[data-rows]'), hint = el.querySelector('[data-hint]');

  const dkey = (r) => `crud:${cfg.table}:${r ? r.id : 'new'}`;
  const addBtn = el.querySelector('[data-add]');
  const paintAdd = () => { addBtn.innerHTML = `${icon('plus', { size: 18 })} ${hasDraft(dkey(null)) ? `Continue ${esc(cfg.noun)} draft` : `Add ${esc(cfg.noun)}`}`; };

  const row = (r) => {
    const thumb = cfg.thumb ? safeUrl(cfg.thumb(r)) : '';
    const tags = [
      r.published === false ? '<span class="chip">Draft</span>' : '',
      r.featured ? '<span class="chip chip-accent">Featured</span>' : '',
      hasDraft(dkey(r)) ? '<span class="chip chip-wip" title="You have unsaved changes here. Open Edit to continue.">Unsaved changes</span>' : '',
      ...(cfg.tags ? cfg.tags(r) : []),
    ].join('');
    return `<div class="row-item" data-id="${esc(r.id)}">
      <button class="grip" type="button" aria-label="Drag to reorder ${esc(cfg.rowTitle(r))}. Use arrow keys to move." title="Drag to reorder">${icon('grip')}</button>
      ${cfg.thumb ? (thumb ? `<img class="thumb" src="${esc(thumb)}" alt="" loading="lazy">` : `<div class="thumb ph" aria-hidden="true">${esc(initials(cfg.rowTitle(r)))}</div>`) : '<span></span>'}
      <div class="row-main"><div class="row-title">${esc(cfg.rowTitle(r))}</div><div class="row-sub">${esc(cfg.rowSub ? cfg.rowSub(r) : '')}</div><div class="row-tags">${tags}</div></div>
      <div class="row-actions">
        ${'featured' in r && cfg.hasFeatured ? `<button class="btn btn-ghost btn-sm" type="button" data-toggle="featured" aria-pressed="${!!r.featured}" title="Show on landing page">${icon('star', { size: 16 })} ${r.featured ? 'Unfeature' : 'Feature'}</button>` : ''}
        <button class="btn btn-ghost btn-sm" type="button" data-toggle="published" aria-pressed="${!!r.published}">${icon(r.published ? 'eye-off' : 'eye', { size: 16 })} ${r.published ? 'Unpublish' : 'Publish'}</button>
        <button class="btn btn-ghost btn-sm" type="button" data-edit>${icon('edit', { size: 16 })} Edit</button>
        <button class="btn btn-ghost btn-sm btn-danger" type="button" data-del>${icon('trash', { size: 16 })} Delete</button>
      </div></div>`;
  };

  function render() {
    rowsEl.setAttribute('aria-busy', 'false');
    const q = query.toLowerCase();
    const list = q ? items.filter((r) => cfg.search(r).toLowerCase().includes(q)) : items;
    rowsEl.innerHTML = list.length ? list.map(row).join('') : `<div class="empty"><h3>${q ? 'No matches' : `No ${esc(cfg.noun)}s yet`}</h3><p>${q ? 'Try another search.' : `Use “Add ${esc(cfg.noun)}” to create the first one.`}</p></div>`;
    hint.className = 'hint';
    hint.textContent = cfg.recentOrder
      ? 'The site shows the most recent first (by date; the current one on top). Set the date on each item. The drag order only breaks ties and undated items.' + (q ? ' Clear the search to reorder.' : '')
      : (q ? 'Clear the search to reorder.' : 'Drag the handle to reorder: the first item is shown first on the site.');
  }

  async function load() {
    try {
      items = ok(await sb.from(cfg.table).select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: false }));
      if (cfg.recentOrder) items = recent(cfg.table, items);        // same order as the public site: newest first
      render();
    } catch (e) { rowsEl.innerHTML = `<div class="error-box" role="alert"><span>${esc(e.message)}</span></div>`; }
  }

  makeSortable(rowsEl, {
    onReorder: async (ids) => {
      if (query) return;
      const byId = new Map(items.map((r) => [r.id, r]));
      const next = ids.map((id) => byId.get(id));
      const changes = [];
      next.forEach((r, i) => { const so = (i + 1) * 10; if (r.sort_order !== so) { changes.push([r.id, so]); r.sort_order = so; } });
      items = next;
      try {
        await Promise.all(changes.map(([id, so]) => sb.from(cfg.table).update({ sort_order: so }).eq('id', id).then(ok)));
        if (changes.length) toast('Order saved', 'ok');
      } catch (e) { fail(e, 'Could not save order'); load(); }
    },
  });

  function form(existing) {
    const isNew = !existing;
    const d = openDialog(`<form class="admin-form" novalidate><h2>${isNew ? 'Add' : 'Edit'} ${esc(cfg.noun)}</h2>
      <div class="form-grid two">${renderFields(cfg.fields, existing || cfg.defaults || {})}</div>
      <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`,
      { label: `${isNew ? 'Add' : 'Edit'} ${cfg.noun}`, cls: 'form-dialog' });
    const f = d.querySelector('form');
    f.querySelectorAll('.fld').forEach((w) => { const def = cfg.fields.find((x) => x.key === w.dataset.key); if (def && (def.wide || ['textarea', 'image', 'gallery', 'socials', 'tags'].includes(def.type))) w.style.gridColumn = '1 / -1'; });
    bindFields(f, cfg.fields);
    const draft = attachDraft(f, cfg.fields, dkey(existing));       // restores an unsaved draft and keeps saving while you type
    d.addEventListener('close', () => { draft.flush(); render(); paintAdd(); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = readFields(f, cfg.fields);
      if (res.errors) return;
      await busy(f.querySelector('[type=submit]'), async () => {
        try {
          if (isNew) {
            const saved = ok(await sb.from(cfg.table).insert({ ...res.values, sort_order: 0 }).select().single());   // 0 = "on top" (DB trigger)
            items.unshift(saved); items.sort((a, b) => a.sort_order - b.sort_order);
          } else {
            const saved = ok(await sb.from(cfg.table).update(res.values).eq('id', existing.id).select().single());
            Object.assign(existing, saved);
          }
          draft.clear(); d.close(); render(); toast('Saved', 'ok');
        } catch (err) { fail(/duplicate|unique/i.test(err.message) ? new Error('That slug is already used. Choose another.') : err, 'Save failed'); }
      });
    });
  }

  paintAdd();
  addBtn.onclick = () => form(null);
  el.querySelector('[data-q]').addEventListener('input', debounce((e) => { query = e.target.value.trim(); render(); }, 150));
  rowsEl.addEventListener('click', async (e) => {
    const item = e.target.closest('.row-item');
    if (!item) return;
    const r = items.find((x) => x.id === item.dataset.id);
    if (e.target.closest('[data-edit]')) form(r);
    const tg = e.target.closest('[data-toggle]');
    if (tg) {
      const key = tg.dataset.toggle;
      await busy(tg, async () => { try { ok(await sb.from(cfg.table).update({ [key]: !r[key] }).eq('id', r.id)); r[key] = !r[key]; render(); } catch (err) { fail(err); } });
    }
    if (e.target.closest('[data-del]') && await confirmDialog(`Delete “${cfg.rowTitle(r)}”? This cannot be undone.`)) {
      try {
        ok(await sb.from(cfg.table).delete().eq('id', r.id));
        items = items.filter((x) => x.id !== r.id); render(); toast('Deleted', 'ok');
        for (const k of cfg.imageKeys || []) for (const u of [].concat(r[k] || [])) removeByUrl(u).catch(() => {});
      } catch (err) { fail(err, 'Delete failed'); }
    }
  });
  await load();
}
