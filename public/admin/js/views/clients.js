// Clients -> websites -> SEO audits. Routes: #/clients, ?client=ID, ?site=ID, ?report=ID, ?compare=ID,ID
// No automatic drafts here on purpose: client data is never written to browser storage.
import { icon } from '../../../js/lib/icons.js';
import { esc, safeUrl } from '../../../js/lib/ui.js';
import { CONFIG, withBase } from '../../../js/config.js';
import { overallScore, CATEGORIES } from '../../../js/lib/seo-score.js';
import { reportHtml, scoreClass, when, STATUS } from '../../../js/lib/report-view.js';
import { downloadPdf } from '../../../js/lib/report-pdf.js';
import { renderFields, readFields } from '../forms.js';
import { sb, ok } from '../supa.js';
import { busy, confirmDialog, fail, openDialog, toast } from '../ui.js';

const CLIENT = [
  { key: 'name', label: 'Client name', type: 'text', required: true, max: 120 },
  { key: 'contact_person', label: 'Contact person', type: 'text', max: 120 },
  { key: 'email', label: 'Email', type: 'text', max: 254 },
  { key: 'phone', label: 'Phone', type: 'text', max: 40 },
  { key: 'notes', label: 'Notes', type: 'textarea', max: 4000 },
];
const SITE = [
  { key: 'name', label: 'Website name', type: 'text', required: true, max: 120 },
  { key: 'url', label: 'Website URL', type: 'url', required: true, max: 500 },
  { key: 'domain', label: 'Domain', type: 'text', max: 253, help: 'Leave empty to take it from the URL.' },
  { key: 'hosting_provider', label: 'Hosting provider', type: 'text', max: 120 },
  { key: 'domain_registrar', label: 'Domain registrar', type: 'text', max: 120 },
  { key: 'notes', label: 'Notes', type: 'textarea', max: 4000 },
  { key: 'scan_approved', label: 'Approved for scanning (I own this site or have permission)', type: 'toggle' },
];

/** Returns an error message, or fills in the domain and normalises the URL. */
export function prepareSite(v) {
  let u;
  try { u = new URL(v.url); } catch (e) { return 'Enter a full URL starting with https://'; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return 'Use a plain http(s) URL without a user name or port number.';
  const domain = (v.domain || u.hostname).toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
  if (!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(domain)) return 'Enter a valid domain such as example.com';
  if (u.hostname !== domain && !u.hostname.endsWith('.' + domain)) return `The URL is not on ${domain}`;
  u.hash = '';
  Object.assign(v, { url: u.href, domain });
  return '';
}

function formDialog(title, fields, row, save) {
  const d = openDialog(`<form class="admin-form" novalidate><h2>${esc(title)}</h2>${renderFields(fields, row)}<p class="err" role="alert" data-error></p>
    <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`, { label: title, cls: 'form-dialog' });
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { values } = readFields(d, fields);
    if (!values) return;
    await busy(e.submitter || d.querySelector('[type=submit]'), async () => {
      try { await save(values); d.close(); toast('Saved', 'ok'); }
      catch (err) { d.querySelector('[data-error]').textContent = err.message; }
    });
  });
}

const head = (title, sub, actions = '', back = '') => `${back ? `<p class="flush"><a href="${back}">Back</a></p>` : ''}<div class="view-head"><div><h1>${esc(title)}</h1><p>${sub}</p></div><div class="actions">${actions}</div></div>`;
const chip = (score) => (score === undefined ? '<span class="chip">Not audited</span>' : `<span class="chip">${score === null ? 'Not scored' : `${score}/100`}</span>`);
const info = (pairs) => `<dl class="report-meta">${pairs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v ? esc(v) : '<span class="muted">Not set</span>'}</dd></div>`).join('')}</dl>`;
const go = (q) => { location.hash = `#/clients${q ? '?' + q : ''}`; };
const reload = () => dispatchEvent(new HashChangeEvent('hashchange'));

/* ---------------- client list ---------------- */
async function list(el) {
  const [clients, sites] = await Promise.all([sb.from('clients').select('*').order('name'), sb.from('client_websites').select('client_id')]).then((r) => r.map(ok));
  el.innerHTML = head('Clients', 'Your clients and their websites.', `<button class="btn btn-primary" type="button" data-add>${icon('plus', { size: 18 })} Add client</button>`)
    + `<div class="toolbar-admin"><input class="field search" type="search" placeholder="Search clients" aria-label="Search clients"><label class="check"><input type="checkbox" data-archived> Show archived</label></div><div class="rows" data-rows></div>`;
  const rows = el.querySelector('[data-rows]'), q = el.querySelector('[type=search]'), arch = el.querySelector('[data-archived]');
  const paint = () => {
    const found = clients.filter((c) => (arch.checked || !c.archived) && `${c.name} ${c.contact_person} ${c.email}`.toLowerCase().includes(q.value.toLowerCase()));
    rows.innerHTML = found.length ? found.map((c) => { const n = sites.filter((s) => s.client_id === c.id).length; return `<a class="mail-item" href="#/clients?client=${c.id}"><span class="row-title">${esc(c.name)}${c.archived ? ' (archived)' : ''}</span><span class="row-sub">${esc([c.contact_person, c.email, `${n} website${n === 1 ? '' : 's'}`].filter(Boolean).join(' · '))}</span></a>`; }).join('')
      : `<div class="panel"><p class="flush">${clients.length ? 'No clients match.' : 'No clients yet. Add your first client, then add their websites.'}</p></div>`;
  };
  q.oninput = arch.onchange = paint; paint();
  el.querySelector('[data-add]').onclick = () => formDialog('Add client', CLIENT, {}, async (v) => { const c = ok(await sb.from('clients').insert(v).select('id').single()); go(`client=${c.id}`); });
}

/* ---------------- one client ---------------- */
async function client(el, id) {
  const [c, sites] = await Promise.all([sb.from('clients').select('*').eq('id', id).single(), sb.from('client_websites').select('*').eq('client_id', id).order('name')]).then((r) => r.map(ok));
  const latest = sites.length ? ok(await sb.from('seo_latest').select('website_id,overall_score,created_at').in('website_id', sites.map((s) => s.id))) : [];
  el.innerHTML = head(c.name, c.archived ? 'Archived client' : 'Client profile', `<button class="btn btn-ghost" type="button" data-edit>${icon('edit', { size: 16 })} Edit</button><button class="btn btn-ghost" type="button" data-archive>${c.archived ? 'Restore' : 'Archive'}</button>`, '#/clients')
    + `<section class="panel mb">${info([['Contact person', c.contact_person], ['Email', c.email], ['Phone', c.phone], ['Notes', c.notes]])}</section>
    <div class="view-head"><h2 class="flush">Websites</h2><button class="btn btn-primary btn-sm" type="button" data-add>${icon('plus', { size: 16 })} Add website</button></div>
    <div class="rows">${sites.map((s) => { const l = latest.find((x) => x.website_id === s.id); return `<a class="mail-item" href="#/clients?site=${s.id}"><span class="row-title">${esc(s.name)}</span><span class="row-sub">${esc(s.url)}</span><span>${chip(l?.overall_score)} <small class="muted">${l ? esc(when(l.created_at)) : ''}</small></span></a>`; }).join('') || '<div class="panel"><p class="flush">No websites yet.</p></div>'}</div>`;
  el.querySelector('[data-edit]').onclick = () => formDialog('Edit client', CLIENT, c, async (v) => { ok(await sb.from('clients').update(v).eq('id', id)); reload(); });
  el.querySelector('[data-archive]').onclick = async () => {
    if (!c.archived && !(await confirmDialog(`Archive ${c.name}? Its data and reports are kept, and you can restore it later.`, { confirmLabel: 'Archive', danger: false }))) return;
    try { ok(await sb.from('clients').update({ archived: !c.archived }).eq('id', id)); reload(); } catch (e) { fail(e); }
  };
  el.querySelector('[data-add]').onclick = () => formDialog('Add website', SITE, {}, async (v) => {
    const bad = prepareSite(v); if (bad) throw new Error(bad);
    const s = ok(await sb.from('client_websites').insert({ ...v, client_id: id }).select('id').single()); go(`site=${s.id}`);
  });
}

/* ---------------- scanning ---------------- */
async function callScanner(body) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${(CONFIG.SCANNER_URL || '').replace(/\/+$/, '')}/.netlify/functions/seo-scan`, { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json', authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || `The scanner is not reachable (HTTP ${res.status}). It only runs on Netlify or "netlify dev" (see SETUP.md).`);
  return data;
}

async function runAudit(websiteId, withSpeed, progress) {
  progress('Checking technical and on-page SEO…');
  const scan = await callScanner({ websiteId, action: 'scan' });
  const checks = [...scan.checks];
  let performance = null;
  if (withSpeed && scan.loaded) {
    progress('Running PageSpeed for mobile and desktop. This can take a minute…');
    const runs = await Promise.all(['mobile', 'desktop'].map((strategy) => callScanner({ websiteId, action: 'pagespeed', strategy })
      .catch((e) => ({ checks: [{ category: 'performance', key: `psi-${strategy}`, label: `${strategy} performance (Lighthouse)`, weight: 0, status: 'unavailable', detail: e.message, fix: '' }], performance: {} }))));
    for (const r of runs) { checks.push(...r.checks); if (Object.keys(r.performance).length) performance = { ...performance, ...r.performance }; }
  } else {
    checks.push({ category: 'performance', key: 'psi', label: 'PageSpeed Insights', weight: 0, status: 'unavailable', detail: withSpeed ? 'Skipped because the page could not be loaded.' : 'Not requested for this audit.', fix: '' });
  }
  progress('Saving the report…');
  return ok(await sb.rpc('save_seo_report', { p_website: websiteId, p_report: { ...overallScore(checks, scan.loaded), performance, checks } }));
}

/* ---------------- one website ---------------- */
async function site(el, id) {
  const s = ok(await sb.from('client_websites').select('*, clients(id,name,archived)').eq('id', id).single());
  const reports = ok(await sb.from('seo_reports').select('id,created_at,overall_score,passed,warnings,failed,unavailable').eq('website_id', id).order('created_at', { ascending: false }).limit(50));
  const last = reports[0];
  const blocked = s.clients.archived ? 'Restore the client to run checks.' : s.scan_approved ? '' : 'Edit the website and approve it for scanning first.';
  const link = safeUrl(s.url);
  el.innerHTML = head(s.name, link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a>` : esc(s.url), `<button class="btn btn-ghost" type="button" data-edit>${icon('edit', { size: 16 })} Edit</button><button class="btn btn-ghost btn-danger" type="button" data-remove>${icon('trash', { size: 16 })} Remove</button>`, `#/clients?client=${s.clients.id}`)
    + `<section class="panel mb"><div class="panel-head"><div class="score-row"><div class="score ${scoreClass(last?.overall_score)}">${last?.overall_score ?? '–'}</div><div><h2 class="flush">Latest SEO score</h2><p class="muted flush">${last ? `Last audit ${esc(when(last.created_at))}` : 'Never audited'}</p></div></div>
      <div><button class="btn btn-primary" type="button" data-run ${blocked ? 'disabled' : ''}>${icon('activity', { size: 18 })} Run SEO Check</button><label class="check"><input type="checkbox" data-speed checked> Include PageSpeed</label></div></div>
      <p class="muted flush" role="status" data-progress>${esc(blocked)}</p>
      ${last ? `<p class="flush"><strong>${last.passed}</strong> passed, <strong>${last.warnings}</strong> warnings, <strong>${last.failed}</strong> failed, ${last.unavailable} not available. <a href="#/clients?report=${last.id}">Open report</a></p>` : ''}</section>
    <section class="panel mb">${info([['Domain', s.domain], ['Hosting provider', s.hosting_provider], ['Domain registrar', s.domain_registrar], ['Notes', s.notes]])}</section>
    <section class="panel"><div class="panel-head"><h2>Audit history</h2><button class="btn btn-ghost btn-sm" type="button" data-compare disabled>Compare two</button></div>
      ${reports.length ? `<div class="table-scroll"><table class="table"><thead><tr><th><span class="muted">Pick</span></th><th>Date</th><th class="num">Score</th><th class="num">Change</th><th class="num">Failed</th></tr></thead><tbody>${reports.map((r, i) => {
        const prev = reports[i + 1], d = r.overall_score != null && prev?.overall_score != null ? r.overall_score - prev.overall_score : null;
        return `<tr><td><input type="checkbox" value="${r.id}" aria-label="Select audit of ${esc(when(r.created_at))}"></td><td><a href="#/clients?report=${r.id}">${esc(when(r.created_at))}</a></td><td class="num">${r.overall_score ?? '–'}</td><td class="num ${d > 0 ? 'delta-up' : d < 0 ? 'delta-down' : ''}">${d === null ? '' : d > 0 ? '+' + d : d}</td><td class="num">${r.failed}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">No audits yet.</p>'}</section>`;
  const $ = (q) => el.querySelector(q);
  const picked = () => [...el.querySelectorAll('tbody input:checked')].map((x) => x.value);
  el.querySelector('tbody')?.addEventListener('change', () => { $('[data-compare]').disabled = picked().length !== 2; });
  $('[data-compare]').onclick = () => go(`compare=${picked().reverse().join(',')}`);
  $('[data-run]').onclick = (e) => busy(e.currentTarget, async () => {
    try {
      const rid = await runAudit(id, $('[data-speed]').checked, (t) => { $('[data-progress]').textContent = t; });
      toast('Audit saved', 'ok');
      if (el.isConnected) go(`report=${rid}`);
    } catch (err) { $('[data-progress]').textContent = err.message; fail(err, 'SEO check failed'); }
  });
  $('[data-edit]').onclick = () => formDialog('Edit website', SITE, s, async (v) => { const bad = prepareSite(v); if (bad) throw new Error(bad); ok(await sb.from('client_websites').update(v).eq('id', id)); reload(); });
  $('[data-remove]').onclick = async () => {
    if (!(await confirmDialog(`Remove ${s.name}? This permanently deletes its ${reports.length} audit report(s) and their share links.`, { confirmLabel: 'Remove' }))) return;
    try { ok(await sb.from('client_websites').delete().eq('id', id)); go(`client=${s.clients.id}`); } catch (e) { fail(e); }
  };
}

/* ---------------- one report ---------------- */
const load = async (id) => {
  const [r, checks] = await Promise.all([sb.from('seo_reports').select('*').eq('id', id).single(), sb.from('seo_checks').select('check_key,category,label,status,detail,fix').eq('report_id', id).order('position')]).then((x) => x.map(ok));
  return { r, checks: checks.map((c) => ({ ...c, key: c.check_key })) };
};

async function report(el, id) {
  const { r, checks } = await load(id);
  const profile = ok(await sb.from('profile').select('full_name,tagline').eq('id', 1).maybeSingle());
  el.innerHTML = head('Audit report', `${esc(r.website_name)}, ${esc(when(r.created_at))}`, `<button class="btn btn-ghost" type="button" data-pdf>${icon('download', { size: 16 })} Download PDF</button><button class="btn btn-primary" type="button" data-share>${icon('share', { size: 16 })} Share report</button>`, `#/clients?site=${r.website_id}`)
    + `<section class="panel mb" data-links hidden></section>${reportHtml(r, checks)}`;
  const box = el.querySelector('[data-links]');
  async function links() {
    const rows = ok(await sb.from('seo_report_shares').select('id,created_at,expires_at,revoked_at').eq('report_id', id).order('created_at', { ascending: false }));
    box.hidden = !rows.length;
    box.innerHTML = `<h2>Share links</h2>` + rows.map((x) => {
      const state = x.revoked_at ? 'Revoked' : x.expires_at && new Date(x.expires_at) <= new Date() ? 'Expired' : x.expires_at ? `Active until ${when(x.expires_at)}` : 'Active, no expiry';
      return `<p>Created ${esc(when(x.created_at))}: <strong>${esc(state)}</strong> ${x.revoked_at ? '' : `<button class="btn btn-ghost btn-sm btn-danger" type="button" data-revoke="${x.id}">Revoke</button>`}</p>`;
    }).join('');
  }
  box.onclick = async (e) => {
    const b = e.target.closest('[data-revoke]'); if (!b) return;
    if (!(await confirmDialog('Revoke this link? Anyone who has it will stop seeing the report.', { confirmLabel: 'Revoke' }))) return;
    try { ok(await sb.from('seo_report_shares').update({ revoked_at: new Date().toISOString() }).eq('id', b.dataset.revoke)); toast('Link revoked', 'ok'); await links(); } catch (err) { fail(err); }
  };
  el.querySelector('[data-pdf]').onclick = (e) => busy(e.currentTarget, () => downloadPdf(r, checks, { name: profile?.full_name, tagline: profile?.tagline }).catch((err) => fail(err, 'PDF')));
  el.querySelector('[data-share]').onclick = () => {
    const d = openDialog(`<form class="admin-form"><h2>Share report</h2><p class="flush">Anyone with the link can view this one report, without signing in.</p>
      <label>Expiry date (optional)<input class="field" type="date" name="expires"></label><div data-result></div>
      <div class="form-actions"><button class="btn btn-ghost" type="button" data-close>Close</button><button class="btn btn-primary" type="submit">Create link</button></div></form>`, { label: 'Share report' });
    d.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const day = e.target.expires.value;
      busy(e.submitter, async () => {
        try {
          const token = ok(await sb.rpc('create_report_share', { p_report: id, p_expires: day ? new Date(`${day}T23:59:59`).toISOString() : null }));
          const url = `${location.origin}${withBase('/report/')}#${token}`;
          d.querySelector('[data-result]').innerHTML = `<label>Link (shown only now, so copy it)<input class="field" readonly value="${esc(url)}"></label><p class="actions"><button class="btn btn-primary btn-sm" type="button" data-copy>Copy link</button>${navigator.share ? '<button class="btn btn-ghost btn-sm" type="button" data-native>Send…</button>' : ''}</p>`;
          d.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Link copied', 'ok'); } catch (err) { d.querySelector('[readonly]').select(); } };
          d.querySelector('[data-native]')?.addEventListener('click', () => navigator.share({ title: `SEO report: ${r.website_name}`, url }).catch(() => {}));
          await links();
        } catch (err) { fail(err, 'Share'); }
      });
    };
  };
  await links();
}

/* ---------------- compare two audits ---------------- */
async function compare(el, ids) {
  const [a, b] = await Promise.all(ids.split(',').slice(0, 2).map(load));
  const delta = (x, y) => (x == null || y == null ? '' : y > x ? `<span class="delta-up">+${y - x}</span>` : y < x ? `<span class="delta-down">${y - x}</span>` : '0');
  const rows = [['Overall', a.r.overall_score, b.r.overall_score], ...Object.entries(CATEGORIES).map(([k, [n]]) => [n, a.r.category_scores[k], b.r.category_scores[k]])];
  const keys = [...new Set([...a.checks, ...b.checks].map((c) => c.key))];
  const changed = keys.map((k) => [a.checks.find((c) => c.key === k), b.checks.find((c) => c.key === k)]).filter(([x, y]) => x?.status !== y?.status);
  el.innerHTML = head('Compare audits', esc(a.r.website_name), '', `#/clients?site=${a.r.website_id}`)
    + `<section class="panel mb table-scroll"><table class="table"><thead><tr><th>Score</th><th class="num">${esc(when(a.r.created_at))}</th><th class="num">${esc(when(b.r.created_at))}</th><th class="num">Change</th></tr></thead><tbody>${rows.map(([n, x, y]) => `<tr><td>${n}</td><td class="num">${x ?? '–'}</td><td class="num">${y ?? '–'}</td><td class="num">${delta(x, y)}</td></tr>`).join('')}</tbody></table>
      ${Object.keys(a.r.category_scores).join() !== Object.keys(b.r.category_scores).join() ? '<p class="hint warn">These audits scored different categories, so compare the categories rather than the overall number.</p>' : ''}</section>
    <section class="panel"><h2>Checks that changed (${changed.length})</h2>${changed.length ? `<ul class="check-list">${changed.map(([x, y]) => `<li><span><strong>${esc((y || x).label)}</strong>: ${x ? STATUS[x.status] : 'Not run'} then ${y ? STATUS[y.status] : 'Not run'}<span class="fix">${esc((y || x).detail)}</span></span></li>`).join('')}</ul>` : '<p class="muted">No check changed status.</p>'}</section>`;
}

export async function viewClients(el) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  if (q.get('client')) return client(el, q.get('client'));
  if (q.get('site')) return site(el, q.get('site'));
  if (q.get('report')) return report(el, q.get('report'));
  if (q.get('compare')) return compare(el, q.get('compare'));
  return list(el);
}
