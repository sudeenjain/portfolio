import { sb, ok } from '../supa.js';
import { bindFields, readFields, renderFields } from '../forms.js';
import { busy, fail, toast } from '../ui.js';
import { attachDraft } from '../drafts.js';
import { mountCrud } from '../crud.js';
import { skills } from './collections.js';

const FIELDS = [
  { key: 'full_name', label: 'Full name', type: 'text', required: true, max: 120 },
  { key: 'tagline', label: 'Tagline / job title', type: 'text', max: 160 },
  { key: 'bio', label: 'Short bio', type: 'textarea', max: 1200, help: 'Used in search results, social cards and structured data.' },
  { key: 'photo_url', label: 'Profile photo', type: 'image', folder: 'profile', maxDim: 1000 },
  { key: 'resume_url', label: 'Resume (PDF)', type: 'image', accept: 'application/pdf', folder: 'profile', help: 'Upload a PDF; the "Download resume" buttons use it.' },
  { key: 'email', label: 'Public email', type: 'text', max: 254 },
  { key: 'phone', label: 'Phone', type: 'text', max: 40 },
  { key: 'location', label: 'Location', type: 'text', max: 120 },
  { key: 'socials', label: 'Social links', type: 'socials' },
];

export async function viewProfile(el) {
  el.innerHTML = '<div class="view-head"><div><h1>Profile</h1><p>Your details, resume and skills. Changes show on the site immediately.</p></div></div><div data-p aria-busy="true">Loading…</div><div data-skills></div>';
  let row;
  try { row = ok(await sb.from('profile').select('*').eq('id', 1).single()); } catch (e) { el.querySelector('[data-p]').textContent = e.message; return; }
  const form = document.createElement('form');
  form.className = 'admin-form panel'; form.noValidate = true;
  form.innerHTML = `<div class="form-grid two">${renderFields(FIELDS, row)}</div><div class="form-actions"><button class="btn btn-primary" type="submit">Save profile</button></div>`;
  form.querySelectorAll('.fld').forEach((w) => { if (['bio', 'photo_url', 'resume_url', 'socials'].includes(w.dataset.key)) w.style.gridColumn = '1 / -1'; });
  el.querySelector('[data-p]').replaceWith(form);
  bindFields(form, FIELDS);
  const draft = attachDraft(form, FIELDS, 'profile');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = readFields(form, FIELDS);
    if (res.errors) return;
    await busy(form.querySelector('[type=submit]'), async () => {
      try { ok(await sb.from('profile').update(res.values).eq('id', 1)); draft.clear(); toast('Profile saved', 'ok'); } catch (err) { fail(err, 'Save failed'); }
    });
  });
  const skillsBox = el.querySelector('[data-skills]');
  skillsBox.className = 'skills-box';
  await mountCrud(skillsBox, skills);
}
