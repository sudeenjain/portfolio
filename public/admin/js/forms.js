// Declarative form fields shared by every admin screen: render -> bind -> read+validate.
import { esc, safeUrl, slugify } from '../../js/lib/ui.js';
import { icon } from '../../js/lib/icons.js';
import { uploadFile } from './upload.js';
import { fail, toast } from './ui.js';

const PREC = [['day', 'Exact day'], ['month', 'Month only'], ['year', 'Year only']];

export function renderField(d, value, row = {}) {
  const id = `f_${d.key}`;
  const v = value ?? '';
  const help = d.help ? `<span class="help">${esc(d.help)}</span>` : '';
  const req = d.required ? ' <span aria-hidden="true">*</span>' : '';
  const label = `<label for="${id}">${esc(d.label)}${req}</label>`;
  let control = '';
  switch (d.type) {
    case 'textarea': control = `<textarea class="field" id="${id}" name="${d.key}" ${d.max ? `maxlength="${d.max}"` : ''} ${d.required ? 'required' : ''}>${esc(v)}</textarea>`; break;
    case 'select': control = `<select class="field" id="${id}" name="${d.key}">${d.options.map((o) => { const [val, text] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(text)}</option>`; }).join('')}</select>`; break;
    case 'toggle': return `<div class="fld" data-key="${d.key}"><label class="check"><input type="checkbox" id="${id}" name="${d.key}" ${v === true || v === 'true' ? 'checked' : ''}> ${esc(d.label)}</label>${help}</div>`;
    case 'tags': control = `<input class="field" id="${id}" name="${d.key}" value="${esc((value || []).join(', '))}" autocomplete="off">`; break;
    case 'date': {
      const prec = d.precisionKey ? `<select class="field" name="${d.precisionKey}" aria-label="${esc(d.label)} precision">${PREC.map(([k, t]) => `<option value="${k}" ${(row[d.precisionKey] || 'day') === k ? 'selected' : ''}>${t}</option>`).join('')}</select>` : '';
      control = `<div class="form-grid ${prec ? 'two' : ''}"><input class="field" type="date" id="${id}" name="${d.key}" value="${esc(v)}">${prec}</div>`; break;
    }
    case 'image': {
      control = `<div class="img-field" data-image data-folder="${esc(d.folder || 'misc')}" data-maxdim="${d.maxDim || 1600}" data-accept="${esc(d.accept || 'image/*')}">
        <input class="field" type="text" id="${id}" name="${d.key}" value="${esc(v)}" placeholder="https://… or upload a file" autocomplete="off">
        <div class="img-preview" data-preview></div>
        <div class="actions"><button class="btn btn-ghost btn-sm" type="button" data-upload>${icon('upload', { size: 16 })} Upload</button><button class="btn btn-ghost btn-sm" type="button" data-clear>Remove</button><input type="file" hidden accept="${esc(d.accept || 'image/*')}"></div></div>`; break;
    }
    case 'gallery': {
      control = `<div class="img-field" data-gallery data-folder="${esc(d.folder || 'misc')}" data-maxdim="${d.maxDim || 1600}" data-urls="${esc(JSON.stringify(value || []))}" id="${id}"><div class="img-preview" data-preview></div>
        <div class="actions"><button class="btn btn-ghost btn-sm" type="button" data-upload>${icon('plus', { size: 16 })} Add images</button><input type="file" hidden multiple accept="image/*"></div></div>`; break;
    }
    case 'socials': {
      control = `<div class="repeater" data-socials id="${id}" data-items="${esc(JSON.stringify(value || []))}"></div><div><button class="btn btn-ghost btn-sm" type="button" data-add-social>${icon('plus', { size: 16 })} Add link</button></div>`; break;
    }
    default: control = `<input class="field" id="${id}" name="${d.key}" type="${d.type === 'number' ? 'number' : d.type === 'url' ? 'url' : 'text'}" value="${esc(v)}" ${d.max ? `maxlength="${d.max}"` : ''} ${d.required ? 'required' : ''} ${d.type === 'number' ? `min="${d.min ?? ''}" max="${d.maxValue ?? ''}"` : ''} autocomplete="off">`;
  }
  return `<div class="fld" data-key="${d.key}">${label}${control}${help}<span class="err" role="alert"></span></div>`;
}

export const renderFields = (defs, row = {}) => defs.map((d) => renderField(d, row[d.key], row)).join('');

/** Wires uploads, previews, repeaters and slug auto-fill inside `root`. */
export function bindFields(root, defs) {
  root.querySelectorAll('[data-image]').forEach((box) => {
    const input = box.querySelector('input[type=text]'), file = box.querySelector('input[type=file]'), prev = box.querySelector('[data-preview]');
    const paint = () => {
      const u = safeUrl(input.value);
      prev.innerHTML = u ? (/\.pdf(\?|$)/i.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${icon('file')} Open PDF</a>` : `<div class="item"><img src="${esc(u)}" alt="Preview"></div>`) : '';
    };
    input.addEventListener('input', paint); paint();
    box.querySelector('[data-upload]').onclick = () => file.click();
    box.querySelector('[data-clear]').onclick = () => { input.value = ''; paint(); };
    file.onchange = async () => {
      if (!file.files[0]) return;
      const btn = box.querySelector('[data-upload]'); btn.disabled = true; btn.textContent = 'Uploading…';
      try { input.value = await uploadFile(file.files[0], { folder: box.dataset.folder, maxDim: +box.dataset.maxdim }); paint(); toast('Uploaded', 'ok'); }
      catch (e) { fail(e, 'Upload failed'); }
      finally { btn.disabled = false; btn.innerHTML = `${icon('upload', { size: 16 })} Upload`; file.value = ''; }
    };
  });
  root.querySelectorAll('[data-gallery]').forEach((box) => {
    const prev = box.querySelector('[data-preview]'), file = box.querySelector('input[type=file]');
    const urls = () => JSON.parse(box.dataset.urls);
    const paint = () => {
      prev.innerHTML = urls().map((u, i) => `<div class="item"><img src="${esc(safeUrl(u))}" alt="Gallery image ${i + 1}"><button class="rm" type="button" data-rm="${i}" aria-label="Remove image ${i + 1}">${icon('x', { size: 14 })}</button></div>`).join('');
    };
    prev.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; const a = urls(); a.splice(+b.dataset.rm, 1); box.dataset.urls = JSON.stringify(a); paint(); });
    box.addEventListener('refresh', paint);
    box.querySelector('[data-upload]').onclick = () => file.click();
    file.onchange = async () => {
      const a = urls();
      for (const f of file.files) { try { a.push(await uploadFile(f, { folder: box.dataset.folder, maxDim: +box.dataset.maxdim })); } catch (e) { fail(e, f.name); } }
      box.dataset.urls = JSON.stringify(a); paint(); file.value = '';
    };
    paint();
  });
  root.querySelectorAll('[data-socials]').forEach((box) => {
    const add = (s = {}) => {
      const r = document.createElement('div'); r.className = 'rep-row';
      r.innerHTML = `<input class="field" data-l placeholder="Label (GitHub)" aria-label="Label" value="${esc(s.label || '')}" maxlength="40"><input class="field" data-u type="url" placeholder="https://…" aria-label="URL" value="${esc(s.url || '')}"><button class="btn btn-ghost btn-sm" type="button" aria-label="Remove link">${icon('trash', { size: 16 })}</button>`;
      r.querySelector('button').onclick = () => r.remove();
      box.appendChild(r);
    };
    JSON.parse(box.dataset.items).forEach(add);
    box.addEventListener('refresh', () => { box.replaceChildren(); JSON.parse(box.dataset.items).forEach((x) => add(x)); });
    box.parentElement.querySelector('[data-add-social]').onclick = () => add();
  });
  const title = root.querySelector('[name=title]'), slug = root.querySelector('[name=slug]');
  if (title && slug) { let touched = !!slug.value; slug.addEventListener('input', () => { touched = true; }); title.addEventListener('input', () => { if (!touched) slug.value = slugify(title.value); }); }
}

/** The form's current values exactly as typed, with no validation (used for drafts). */
export function looseValues(root, defs) {
  const values = {};
  for (const d of defs) {
    const wrap = root.querySelector(`.fld[data-key="${d.key}"]`);
    if (!wrap) continue;
    switch (d.type) {
      case 'toggle': values[d.key] = wrap.querySelector('input').checked; break;
      case 'tags': values[d.key] = wrap.querySelector('input').value.split(',').map((x) => x.trim()).filter(Boolean); break;
      case 'gallery': values[d.key] = JSON.parse(wrap.querySelector('[data-gallery]').dataset.urls); break;
      case 'socials': values[d.key] = [...wrap.querySelectorAll('.rep-row')].map((r) => ({ label: r.querySelector('[data-l]').value, url: r.querySelector('[data-u]').value })); break;
      case 'date': values[d.key] = wrap.querySelector('input[type=date]').value || null; if (d.precisionKey) values[d.precisionKey] = wrap.querySelector('select').value; break;
      default: values[d.key] = wrap.querySelector('input, textarea, select').value;
    }
  }
  return values;
}

/** Puts values produced by looseValues() back into a bound form. */
export function applyValues(root, defs, values) {
  for (const d of defs) {
    const wrap = root.querySelector(`.fld[data-key="${d.key}"]`);
    if (!wrap || !(d.key in values)) continue;
    const v = values[d.key];
    switch (d.type) {
      case 'toggle': wrap.querySelector('input').checked = v === true || v === 'true'; break;
      case 'tags': wrap.querySelector('input').value = (v || []).join(', '); break;
      case 'gallery': { const box = wrap.querySelector('[data-gallery]'); box.dataset.urls = JSON.stringify(v || []); box.dispatchEvent(new Event('refresh')); break; }
      case 'socials': { const box = wrap.querySelector('[data-socials]'); box.dataset.items = JSON.stringify(v || []); box.dispatchEvent(new Event('refresh')); break; }
      case 'date': wrap.querySelector('input[type=date]').value = v || ''; if (d.precisionKey && values[d.precisionKey]) wrap.querySelector('select').value = values[d.precisionKey]; break;
      default: {
        const el = wrap.querySelector('input, textarea, select');
        el.value = v ?? '';
        if (d.type === 'image' || d.type === 'slug') el.dispatchEvent(new Event('input'));      // repaint the preview / stop slug auto-fill from overwriting it
      }
    }
  }
}

const URL_RE = /^https?:\/\//i, ASSET_RE = /^(https?:\/\/|\/)/i;

/** Reads values and validates. Returns { values } or { errors } (and paints messages). */
export function readFields(root, defs) {
  const values = {}, errors = {};
  root.querySelectorAll('.err').forEach((e) => { e.textContent = ''; });
  for (const d of defs) {
    const wrap = root.querySelector(`.fld[data-key="${d.key}"]`);
    let v;
    switch (d.type) {
      case 'toggle': v = wrap.querySelector('input').checked; break;
      case 'tags': v = wrap.querySelector('input').value.split(',').map((s) => s.trim()).filter(Boolean); break;
      case 'gallery': v = JSON.parse(wrap.querySelector('[data-gallery]').dataset.urls); break;
      case 'socials': v = [...wrap.querySelectorAll('.rep-row')].map((r) => ({ label: r.querySelector('[data-l]').value.trim(), url: r.querySelector('[data-u]').value.trim() })).filter((s) => s.label || s.url); break;
      case 'number': v = wrap.querySelector('input').value === '' ? null : Number(wrap.querySelector('input').value); break;
      case 'date': v = wrap.querySelector('input[type=date]').value || null; if (d.precisionKey) values[d.precisionKey] = wrap.querySelector('select').value; break;
      default: { const el = wrap.querySelector('input, textarea, select'); v = el.value.trim(); if ((d.type === 'url' || d.type === 'image') && v === '') v = d.nullable === false ? '' : null; }
    }
    const empty = v === '' || v === null || (Array.isArray(v) && !v.length);
    let msg = '';
    if (d.required && empty) msg = `${d.label} is required.`;
    else if (!empty && typeof v === 'string' && d.max && v.length > d.max) msg = `${d.label} must be at most ${d.max} characters.`;
    else if (!empty && d.type === 'url' && !URL_RE.test(v)) msg = 'Enter a full URL starting with https://';
    else if (!empty && d.type === 'image' && !ASSET_RE.test(v)) msg = 'Enter an https:// URL or upload a file.';
    else if (!empty && d.type === 'slug' && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v)) msg = 'Use lowercase letters, numbers and single dashes.';
    else if (d.type === 'socials') { const bad = v.find((s) => !s.label || !URL_RE.test(s.url)); if (bad) msg = 'Each link needs a label and an https:// URL.'; }
    if (msg) { errors[d.key] = msg; wrap.querySelector('.err').textContent = msg; }
    values[d.key] = v;
  }
  if (Object.keys(errors).length) { root.querySelector(`.fld[data-key="${Object.keys(errors)[0]}"] input, .fld[data-key="${Object.keys(errors)[0]}"] textarea`)?.focus(); return { errors }; }
  return { values };
}
