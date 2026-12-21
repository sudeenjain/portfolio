// Site content editor: every row of site_settings, grouped by section, rendered from the row's own `kind`.
import { esc } from '../../../js/lib/ui.js';
import { sb, ok } from '../supa.js';
import { bindFields, readFields, renderField } from '../forms.js';
import { busy, fail, toast } from '../ui.js';
import { attachDraft } from '../drafts.js';

const toDef = (r) => ({
  key: r.key, label: r.label || r.key, help: r.help,
  type: { text: 'text', textarea: 'textarea', number: 'number', toggle: 'toggle', image: 'image', url: 'url' }[r.kind] || 'text',
  folder: 'site', maxDim: 1200, nullable: false, ...(r.kind === 'number' ? { min: 1, maxValue: /^landing_(projects|badges)_count$/.test(r.key) ? 12 : 6 } : {}),
});

export async function viewContent(el, { sections: only, title = 'Site content', subtitle = 'Edit every text on the public site. Changes appear immediately; no redeploy needed.' } = {}) {
  el.innerHTML = '<div class="view-head"><div><h1></h1><p></p></div></div><div aria-busy="true">Loading…</div>';
  el.querySelector('h1').textContent = title; el.querySelector('p').textContent = subtitle;
  let rows;
  try { rows = ok(await sb.from('site_settings').select('*').order('sort_order')); } catch (e) { el.lastElementChild.textContent = e.message; return; }
  if (only) rows = rows.filter((r) => only.includes(r.section));
  const groups = new Map();
  rows.forEach((r) => { if (!groups.has(r.section)) groups.set(r.section, []); groups.get(r.section).push(r); });
  const defs = rows.map(toDef);
  const form = document.createElement('form');
  form.className = 'admin-form'; form.noValidate = true;
  form.innerHTML = [...groups].map(([section, list]) => `<section class="panel"><h2>${esc(section)}</h2><div class="form-grid two">${
    list.map((r) => { const d = toDef(r); return renderField(d, r.value).replace('class="fld"', `class="fld${['textarea', 'image'].includes(d.type) ? ' wide' : ''}"`); }).join('')}</div></section>`).join('')
    + '<div class="form-actions"><button class="btn btn-primary" type="submit">Save changes</button></div>';
  form.querySelectorAll('.fld.wide').forEach((w) => { w.style.gridColumn = '1 / -1'; });
  el.lastElementChild.replaceWith(form);
  bindFields(form, defs);
  const draft = attachDraft(form, defs, `content:${only ? only.join('|') : 'all'}`);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = readFields(form, defs);
    if (res.errors) return;
    await busy(form.querySelector('[type=submit]'), async () => {
      try {
        const changed = rows.filter((r) => String(res.values[r.key]) !== r.value);
        await Promise.all(changed.map((r) => sb.from('site_settings').update({ value: String(res.values[r.key]) }).eq('key', r.key).then(ok)));
        changed.forEach((r) => { r.value = String(res.values[r.key]); });
        draft.clear();
        toast(changed.length ? `Saved ${changed.length} change${changed.length > 1 ? 's' : ''}` : 'Nothing changed', 'ok');
      } catch (err) { fail(err, 'Save failed'); }
    });
  });
}
