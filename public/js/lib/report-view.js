// Renders a saved report as HTML. Every value from a scanned website goes through esc(): it is text, never markup.
import { esc, safeUrl } from './ui.js';
import { CATEGORIES, METHOD } from './seo-score.js';

export const STATUS = { fail: 'Failed', warn: 'Warning', pass: 'Passed', unavailable: 'Not available', info: 'Info' };
export const scoreClass = (n) => (n == null ? 'none' : n >= 90 ? '' : n >= 70 ? 'mid' : 'low');
export const scoreBadge = (n) => `<div class="score ${scoreClass(n)}" aria-label="${n == null ? 'Not scored' : `Score ${n} out of 100`}">${n == null ? '–' : esc(n)}</div>`;
export const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

const checkItem = (c) => `<li><span class="tag ${esc(c.status)}">${STATUS[c.status] || esc(c.status)}</span><span><strong>${esc(c.label)}</strong><br>${esc(c.detail)}${c.fix ? `<span class="fix">Recommended: ${esc(c.fix)}</span>` : ''}</span></li>`;
const ORDER = Object.keys(STATUS);

export function reportHtml(r, checks) {
  const link = safeUrl(r.url);
  const perf = Object.entries(r.performance || {});
  return `<div class="report-stack">
  <section class="panel"><div class="score-row mb">${scoreBadge(r.overall_score)}<div><h2 class="flush">${r.overall_score == null ? 'Not scored: the page could not be loaded' : 'Overall score'}</h2>
    <p class="muted flush">${esc(r.passed)} passed, ${esc(r.warnings)} warnings, ${esc(r.failed)} failed, ${esc(r.unavailable)} not available</p></div></div>
    <dl class="report-meta"><div><dt>Client</dt><dd>${esc(r.client_name)}</dd></div><div><dt>Website</dt><dd>${esc(r.website_name)}</dd></div>
    <div><dt>Address</dt><dd>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer nofollow">${esc(r.url)}</a>` : esc(r.url)}</dd></div><div><dt>Audited</dt><dd>${esc(when(r.created_at))}</dd></div></dl></section>
  <div class="cat-grid">${Object.entries(CATEGORIES).map(([k, [name]]) => { const s = r.category_scores?.[k]; return `<div class="stat-card"><strong>${s == null ? '–' : esc(s)}</strong><span>${name}${s == null ? ' (not available)' : ''}</span><meter min="0" max="100" low="70" high="90" optimum="100" value="${s ?? 0}">${esc(s ?? '')}</meter></div>`; }).join('')}</div>
  ${perf.map(([strategy, p]) => `<section class="panel"><h2>${strategy === 'mobile' ? 'Mobile' : 'Desktop'} performance: ${esc(p.score)}/100</h2>
    <p>${Object.entries(p.metrics || {}).map(([k, v]) => `<span class="chip">${esc(k)} ${esc(v)}</span>`).join(' ')}</p>
    ${p.recommendations?.length ? `<ul>${p.recommendations.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">No significant recommendations.</p>'}</section>`).join('')}
  ${Object.entries(CATEGORIES).map(([k, [name]]) => { const list = checks.filter((c) => c.category === k).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)); return list.length ? `<section class="panel"><h2>${name}</h2><ul class="check-list">${list.map(checkItem).join('')}</ul></section>` : `<section class="panel"><h2>${name}</h2><p class="muted">Not run in this audit.</p></section>`; }).join('')}
  <p class="hint">Scoring: ${esc(METHOD)}</p></div>`;
}
