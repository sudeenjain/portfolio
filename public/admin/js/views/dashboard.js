import { icon } from '../../../js/lib/icons.js';
import { esc } from '../../../js/lib/ui.js';
import { withBase } from '../../../js/config.js';
import { sb, ok } from '../supa.js';
import { fail, fmtDateTime, fmtNum } from '../ui.js';
import { mountClientOverview } from './client-overview.js';

let chartLib;
const loadChart = () => chartLib ||= new Promise((resolve, reject) => {
  if (window.Chart) return resolve(window.Chart);
  const s = document.createElement('script'); s.src = withBase('/admin/vendor/chart.umd.js');
  s.onload = () => resolve(window.Chart); s.onerror = () => reject(new Error('Chart library failed to load')); document.head.appendChild(s);
});
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const count = async (table, f) => { let q = sb.from(table).select('id', { count: 'exact', head: true }); if (f) q = f(q); const { count: n, error } = await q; if (error) throw new Error(error.message); return n; };

const table = (rows, cols) => rows.length
  ? `<table class="table"><tbody>${rows.map((r) => `<tr>${cols.map((c, i) => `<td class="${i ? 'num' : ''}">${c(r)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="muted">No data yet.</p>';

const FLAGS = (cc) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 127397 + c.charCodeAt(0))) + ' ' : '') + (cc === '??' ? 'Unknown' : (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc); } catch (e) { return cc; } })());

export async function viewDashboard(el) {
  let chart, doughnut, range = 30, cleanup = [];
  el.innerHTML = `<div class="view-head"><div><h1>Dashboard</h1><p>Content, visitors and messages at a glance.</p></div></div>
    <div class="grid-stats" data-stats aria-busy="true"></div>
    <div class="grid-stats" data-traffic></div>
    <div class="view-head"><h2 class="flush">Client SEO</h2><a class="btn btn-ghost btn-sm" href="#/clients">Manage clients</a></div><div data-clients></div>
    <section class="panel mb"><div class="panel-head"><h2>Visits</h2><div class="seg" role="group" aria-label="Range">${[7, 30, 90].map((d) => `<button type="button" data-range="${d}" aria-pressed="${d === 30}">${d} days</button>`).join('')}</div></div><div class="chart-box"><canvas data-chart role="img" aria-label="Visitors and page views per day"></canvas></div></section>
    <div class="cols three"><section class="panel"><h2>Top pages</h2><div data-pages></div></section><section class="panel"><h2>Traffic sources</h2><div data-refs></div></section><section class="panel"><h2>Top countries</h2><div data-countries></div></section></div>
    <div class="cols three"><section class="panel"><h2>Devices</h2><div class="chart-box sm"><canvas data-devices role="img" aria-label="Device split"></canvas></div></section><section class="panel"><h2>Browsers</h2><div data-browsers></div></section><section class="panel"><h2>Most viewed projects</h2><div data-projects></div></section></div>
    <div class="cols two"><section class="panel"><div class="panel-head"><h2>Recent messages</h2><a class="btn btn-ghost btn-sm" href="#/messages">Open inbox</a></div><div data-recent></div></section>
      <section class="panel"><div class="panel-head"><h2>SEO health</h2><a class="btn btn-ghost btn-sm" href="#/seo">View report</a></div><div data-seo></div></section></div>`;
  const $ = (s) => el.querySelector(s);

  /* ---- content counts ---- */
  try {
    const [p, c, b, x, m] = await Promise.all([count('projects'), count('certificates'), count('badges'), count('experience'), count('contact_messages', (q) => q.eq('is_read', false))]);
    $('[data-stats]').setAttribute('aria-busy', 'false');
    $('[data-stats]').innerHTML = [['Projects', p, '#/projects'], ['Certificates', c, '#/certificates'], ['Badges', b, '#/badges'], ['Experience', x, '#/experience'], ['Unread messages', m, '#/messages']]
      .map(([l, n, h]) => `<a class="stat-card" href="${h}"><strong>${fmtNum(n)}</strong><span>${l}</span></a>`).join('');
  } catch (e) { fail(e, 'Counts'); }

  /* ---- live visitors ---- */
  const recentSessions = new Map();
  const liveCard = () => $('[data-live]');
  const paintLive = (n) => { if (liveCard()) liveCard().textContent = fmtNum(n); };
  const refreshLive = async () => { try { paintLive(ok(await sb.rpc('live_visitors'))); } catch (e) { /* shown elsewhere */ } };
  const ch = sb.channel('dash-live').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'analytics_events' }, (payload) => {
    recentSessions.set(payload.new.session_id, Date.now());
    const cut = Date.now() - 300000; [...recentSessions].forEach(([k, t]) => t < cut && recentSessions.delete(k));
    paintLive(Math.max(recentSessions.size, Number(liveCard()?.textContent.replace(/\D/g, '')) || 0));
  }).subscribe();
  const t = setInterval(refreshLive, 30000);
  cleanup.push(() => { sb.removeChannel(ch); clearInterval(t); chart?.destroy(); doughnut?.destroy(); });

  /* ---- analytics ---- */
  async function loadStats() {
    let s;
    try { s = ok(await sb.rpc('analytics_summary', { days: range, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })); } catch (e) { fail(e, 'Analytics'); return; }
    const T = s.totals;
    $('[data-traffic]').innerHTML = `<div class="stat-card"><strong><span class="live-dot"></span><span data-live>…</span></strong><span>Live visitors (5 min)</span></div>`
      + [['Visitors today', T.visitors_today], ['Visitors 7 days', T.visitors_7d], ['Visitors 30 days', T.visitors_30d], ['Resume downloads', T.resume_downloads]].map(([l, n]) => `<div class="stat-card"><strong>${fmtNum(n)}</strong><span>${l}</span></div>`).join('');
    refreshLive();
    $('[data-pages]').innerHTML = table(s.pages, [(r) => `<code>${esc(r.path)}</code>`, (r) => fmtNum(r.views)]);
    $('[data-refs]').innerHTML = table(s.referrers, [(r) => esc(r.name), (r) => fmtNum(r.visitors)]);
    $('[data-countries]').innerHTML = table(s.countries, [(r) => esc(FLAGS(r.name)), (r) => fmtNum(r.visitors)]);
    $('[data-browsers]').innerHTML = table(s.browsers, [(r) => esc(r.name), (r) => fmtNum(r.visitors)]);
    try {
      const titles = new Map(ok(await sb.from('projects').select('slug,title')).map((p) => [p.slug, p.title]));
      $('[data-projects]').innerHTML = table(s.projects, [(r) => esc(titles.get(r.slug) || r.slug), (r) => fmtNum(r.views)]);
    } catch (e) { $('[data-projects]').innerHTML = table(s.projects, [(r) => esc(r.slug), (r) => fmtNum(r.views)]); }
    const Chart = await loadChart().catch((e) => { fail(e); return null; });
    if (!Chart) return;
    const grid = css('--line'), muted = css('--muted'), accent = css('--accent');
    chart?.destroy(); doughnut?.destroy();
    chart = new Chart($('[data-chart]'), { type: 'line', data: { labels: s.daily.map((d) => d.day.slice(5)), datasets: [
      { label: 'Visitors', data: s.daily.map((d) => d.visitors), borderColor: accent, backgroundColor: accent + '22', fill: true, tension: 0.3, pointRadius: 2 },
      { label: 'Page views', data: s.daily.map((d) => d.pageviews), borderColor: muted, borderDash: [5, 4], tension: 0.3, pointRadius: 0, fill: false }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { labels: { color: muted } } },
        scales: { x: { ticks: { color: muted, maxTicksLimit: 8 }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: muted, precision: 0 }, grid: { color: grid } } } } });
    const colors = [accent, '#6b8afd', '#f0a43a', muted];
    doughnut = new Chart($('[data-devices]'), { type: 'doughnut', data: { labels: s.devices.map((d) => d.name), datasets: [{ data: s.devices.map((d) => d.visitors), backgroundColor: colors, borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'right', labels: { color: muted } } } } });
  }
  el.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => { range = +b.dataset.range; el.querySelectorAll('[data-range]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); loadStats(); }));
  loadStats();
  mountClientOverview($('[data-clients]'));

  /* ---- recent messages + SEO ---- */
  try {
    const rows = ok(await sb.from('contact_messages').select('id,name,subject,created_at,is_read').order('created_at', { ascending: false }).limit(5));
    $('[data-recent]').innerHTML = rows.length ? `<div class="rows">${rows.map((m) => `<a class="mail-item ${m.is_read ? '' : 'unread'}" href="#/messages"><span class="row-title">${esc(m.subject || '(no subject)')}</span><span class="row-sub">${esc(m.name)} · ${esc(fmtDateTime(m.created_at))}</span></a>`).join('')}</div>` : '<p class="muted">No messages yet.</p>';
  } catch (e) { $('[data-recent]').textContent = e.message; }
  const sc = sessionStorage.getItem('sj_seo_score');
  $('[data-seo]').innerHTML = sc ? `<div class="score-row"><div class="score ${+sc >= 90 ? '' : +sc >= 70 ? 'mid' : 'low'}">${esc(sc)}</div><p class="muted">Score from your last check.</p></div>`
    : `<p class="muted">Run the check to score titles, descriptions, headings, images, canonicals, sitemap and structured data.</p><a class="btn btn-primary btn-sm" href="#/seo">${icon('activity', { size: 16 })} Run SEO check</a>`;

  return () => cleanup.forEach((f) => f());
}
