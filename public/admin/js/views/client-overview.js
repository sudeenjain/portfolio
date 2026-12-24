// "Client SEO" block on the dashboard. "Needs attention" = latest audit scored under 80, or could not be scored.
import { esc } from '../../../js/lib/ui.js';
import { sb, ok } from '../supa.js';
import { fmtDateTime } from '../ui.js';

export async function mountClientOverview(el) {
  try {
    const [clients, sites, latest, recent] = await Promise.all([
      sb.from('clients').select('id,name,archived,created_at'), sb.from('client_websites').select('id,client_id,name,created_at'),
      sb.from('seo_latest').select('id,website_id,website_name,client_name,overall_score,created_at'),
      sb.from('seo_reports').select('id,website_name,overall_score,created_at').order('created_at', { ascending: false }).limit(5),
    ]).then((r) => r.map(ok));
    const active = new Set(clients.filter((c) => !c.archived).map((c) => c.id));
    const live = sites.filter((s) => active.has(s.client_id)), ids = new Set(live.map((s) => s.id));
    const audited = latest.filter((l) => ids.has(l.website_id));
    const attention = audited.filter((l) => l.overall_score === null || l.overall_score < 80);
    const activity = [
      ...recent.map((r) => [r.created_at, `Audited ${r.website_name}: ${r.overall_score ?? 'not scored'}`, `#/clients?report=${r.id}`]),
      ...live.map((s) => [s.created_at, `Added website ${s.name}`, `#/clients?site=${s.id}`]),
      ...clients.filter((c) => !c.archived).map((c) => [c.created_at, `Added client ${c.name}`, `#/clients?client=${c.id}`]),
    ].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6);
    const items = (rows) => (rows.length ? `<div class="rows">${rows.map(([at, text, href]) => `<a class="mail-item" href="${href}"><span class="row-title">${esc(text)}</span><span class="row-sub">${esc(fmtDateTime(at))}</span></a>`).join('')}</div>` : '<p class="muted">Nothing yet.</p>');
    el.innerHTML = `<div class="grid-stats">${[['Total clients', active.size], ['Registered websites', live.length], ['Websites audited', audited.length], ['Need attention (under 80)', attention.length]].map(([l, n]) => `<a class="stat-card" href="#/clients"><strong>${n}</strong><span>${l}</span></a>`).join('')}</div>
      <div class="cols two"><section class="panel"><h2>Latest audit results</h2>${items([...audited].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6).map((l) => [l.created_at, `${l.client_name}, ${l.website_name}: ${l.overall_score ?? 'not scored'}`, `#/clients?report=${l.id}`]))}</section>
      <section class="panel"><h2>Recent SEO activity</h2>${items(activity)}</section></div>`;
  } catch (e) {
    el.innerHTML = `<section class="panel mb"><p class="muted flush">Client SEO overview is unavailable: ${esc(e.message)}. If you have not yet, run supabase/client-seo.sql (SETUP.md §9).</p></section>`;
  }
}
