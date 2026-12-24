// Google PageSpeed Insights (v5). The key stays on the server. A run that fails is "unavailable", never a score.
const ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const METRICS = [['FCP', 'first-contentful-paint'], ['LCP', 'largest-contentful-paint'], ['TBT', 'total-blocking-time'], ['CLS', 'cumulative-layout-shift'], ['Speed Index', 'speed-index']];
const FIELD = [['LCP', 'LARGEST_CONTENTFUL_PAINT_MS', (v) => `${(v / 1000).toFixed(1)} s`], ['INP', 'INTERACTION_TO_NEXT_PAINT', (v) => `${v} ms`], ['CLS', 'CUMULATIVE_LAYOUT_SHIFT_SCORE', (v) => (v / 100).toFixed(2)]];

function summarise(data, strategy) {
  const name = strategy === 'mobile' ? 'Mobile' : 'Desktop';
  const lh = data.lighthouseResult, score = lh?.categories?.performance?.score;
  if (typeof score !== 'number') return unavailable(strategy, lh?.runtimeError?.message || 'PageSpeed returned no performance score.');
  const points = Math.round(score * 100);
  const metrics = Object.fromEntries(METRICS.map(([k, id]) => [k, lh.audits?.[id]?.displayValue]).filter(([, v]) => v));
  const field = {};
  for (const [k, id, fmt] of FIELD) { const m = data.loadingExperience?.metrics?.[id]; if (m) field[k] = { value: fmt(m.percentile), rating: m.category }; }
  const recommendations = (lh.categories.performance.auditRefs || []).filter((r) => r.group !== 'metrics')
    .map((r) => lh.audits[r.id]).filter((a) => a && typeof a.score === 'number' && a.score < 0.9 && !['manual', 'notApplicable', 'informative'].includes(a.scoreDisplayMode))
    .sort((a, b) => a.score - b.score).slice(0, 8).map((a) => `${a.title}${a.displayValue ? ` (${a.displayValue})` : ''}`);
  const status = (n) => (n >= 90 ? 'pass' : n >= 50 ? 'warn' : 'fail');
  const checks = [{ category: 'performance', key: `psi-${strategy}`, label: `${name} performance (Lighthouse)`, weight: strategy === 'mobile' ? 2 : 1, value: score, status: status(points),
    detail: `${points}/100. Lab data: ${Object.entries(metrics).map(([k, v]) => `${k} ${v}`).join(', ')}`, fix: points >= 90 ? '' : recommendations.join('; ').slice(0, 1800) }];
  const fieldRows = Object.entries(field);
  const slow = fieldRows.filter(([, v]) => v.rating !== 'FAST');
  checks.push({ category: 'performance', key: `cwv-${strategy}`, label: `${name} Core Web Vitals (real users)`, weight: 0,
    status: !fieldRows.length ? 'unavailable' : slow.some(([, v]) => v.rating === 'SLOW') ? 'fail' : slow.length ? 'warn' : 'pass',
    detail: fieldRows.length ? fieldRows.map(([k, v]) => `${k} ${v.value} (${v.rating.toLowerCase()})`).join(', ') : 'Google has no real-user (CrUX) data for this page, usually because it has too little traffic.',
    fix: slow.length ? 'Improve the metrics that are not rated fast.' : '' });
  return { checks, performance: { [strategy]: { score: points, metrics, field, recommendations } } };
}

function unavailable(strategy, why) {
  return { checks: [{ category: 'performance', key: `psi-${strategy}`, label: `${strategy === 'mobile' ? 'Mobile' : 'Desktop'} performance (Lighthouse)`, weight: 0, status: 'unavailable', detail: String(why).slice(0, 600), fix: '' }], performance: {} };
}

async function pageSpeed(url, strategy, { key = process.env.PAGESPEED_API_KEY, fetchImpl = fetch, timeout = 50000 } = {}) {
  if (!key) return unavailable(strategy, 'PageSpeed is not configured: set PAGESPEED_API_KEY in the Netlify environment variables.');
  const q = new URLSearchParams({ url, strategy, category: 'performance', key });
  try {
    const res = await fetchImpl(`${ENDPOINT}?${q}`, { signal: AbortSignal.timeout(timeout) });
    const data = await res.json();
    if (!res.ok) return unavailable(strategy, `PageSpeed error ${res.status}: ${String(data.error?.message || 'request failed').split(key).join('***')}`);
    return summarise(data, strategy);
  } catch (e) { return unavailable(strategy, e.name === 'TimeoutError' ? 'PageSpeed did not answer in time. Run the check again.' : 'PageSpeed could not be reached.'); }
}

module.exports = { pageSpeed, summarise };
