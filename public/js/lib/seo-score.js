// The scoring method (also printed on every report).
//  * Each check: pass = 1, warning = 0.5, fail = 0, times its weight. Performance uses the Lighthouse score itself
//    (mobile weighted 2, desktop 1). "Unavailable" and "info" checks are left out: they neither add nor remove points.
//  * Category score = weighted average of its checks, 0-100.
//  * Overall = Technical 35 % + On-page 40 % + Performance 25 %, re-divided among the categories that have a score.
//  * If the page itself could not be loaded there is no overall score.
export const CATEGORIES = { technical: ['Technical SEO', 35], onpage: ['On-page SEO', 40], performance: ['Performance', 25] };
export const METHOD = 'Pass = 100%, warning = 50%, fail = 0% of each check’s weight. Overall: Technical 35%, On-page 40%, Performance 25%. Checks marked unavailable are excluded.';
const POINTS = { pass: 1, warn: 0.5, fail: 0 };

export function overallScore(checks, loaded) {
  const category_scores = {};
  for (const cat of Object.keys(CATEGORIES)) {
    const list = checks.filter((c) => c.category === cat && c.status in POINTS && c.weight > 0);
    const total = list.reduce((s, c) => s + c.weight, 0);
    if (total) category_scores[cat] = Math.round((list.reduce((s, c) => s + c.weight * (c.value ?? POINTS[c.status]), 0) / total) * 100);
  }
  const used = Object.keys(category_scores), w = used.reduce((s, c) => s + CATEGORIES[c][1], 0);
  const overall_score = loaded && w ? Math.round(used.reduce((s, c) => s + category_scores[c] * CATEGORIES[c][1], 0) / w) : null;
  const count = (status) => checks.filter((c) => c.status === status).length;
  return { overall_score, category_scores, passed: count('pass'), warnings: count('warn'), failed: count('fail'), unavailable: count('unavailable') };
}
