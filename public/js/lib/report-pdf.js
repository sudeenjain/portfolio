// PDF version of a report, drawn with the vendored jsPDF (real text, not a screenshot).
import { CATEGORIES, METHOD } from './seo-score.js';
import { withBase } from '../config.js';

// The built-in PDF fonts only cover Latin-1; map common punctuation and replace anything else.
export const latin = (s) => String(s ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u2192/g, '->').replace(/[^\x20-\x7e\xa0-\xff\n]/g, '?');

export function buildPdf(JsPDF, { report: r, checks, brand = {}, logo = null }) {
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 16, TEXT = W - M * 2;
  let y = 0;
  const room = (h) => { if (y + h > 280) { doc.addPage(); y = 18; } };
  const write = (text, { size = 10, bold = false, color = 30, indent = 0, gap = 1.5 } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
    const lh = size * 0.45;
    for (const line of doc.splitTextToSize(latin(text), TEXT - indent)) { room(lh); doc.text(line, M + indent, y); y += lh; }
    y += gap;
  };
  const heading = (t) => { room(18); y += 4; write(t, { size: 13, bold: true, gap: 1 }); doc.setDrawColor(200).line(M, y - 2, W - M, y - 2); y += 3; };

  doc.setFillColor(11, 13, 18).rect(0, 0, W, 30, 'F');
  if (logo) doc.addImage(logo, 'PNG', M, 6, 18, 18);
  const x = logo ? M + 23 : M;
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(15).text(latin(brand.name || 'SEO audit'), x, 14);
  doc.setFont('helvetica', 'normal').setFontSize(9).text(latin(brand.tagline || 'Website SEO audit report').slice(0, 100), x, 20);
  y = 42;
  write('Website SEO audit report', { size: 18, bold: true, gap: 3 });
  for (const [k, v] of [['Client', r.client_name], ['Website', r.website_name], ['URL', r.url], ['Audit date', new Date(r.created_at).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })]]) write(`${k}: ${v}`);

  heading('Overall score');
  write(r.overall_score == null ? 'Not scored: the page could not be loaded.' : `${r.overall_score} / 100`, { size: r.overall_score == null ? 11 : 24, bold: true });
  write(`${r.passed} passed, ${r.warnings} warnings, ${r.failed} failed, ${r.unavailable} not available`, { color: 90 });
  heading('Category results');
  for (const [k, [name]] of Object.entries(CATEGORIES)) write(`${name}: ${r.category_scores?.[k] ?? 'not available'}${r.category_scores?.[k] == null ? '' : ' / 100'}`);
  for (const [s, p] of Object.entries(r.performance || {})) {
    heading(`${s === 'mobile' ? 'Mobile' : 'Desktop'} performance: ${p.score} / 100`);
    write(Object.entries(p.metrics || {}).map(([k, v]) => `${k} ${v}`).join(', '));
    for (const rec of p.recommendations || []) write(`- ${rec}`, { indent: 3, gap: 0.5 });
  }
  for (const [status, title] of [['fail', 'Failed checks'], ['warn', 'Warnings'], ['unavailable', 'Not available (not counted)'], ['pass', 'Passed checks'], ['info', 'Information']]) {
    const list = checks.filter((c) => c.status === status);
    if (!list.length) continue;
    heading(`${title} (${list.length})`);
    for (const c of list) {
      room(12);
      write(c.label, { bold: true, gap: 0.3 });
      write(c.detail, { size: 9, color: 70, gap: c.fix ? 0.3 : 2.5 });
      if (c.fix) write(`Recommended improvement: ${c.fix}`, { size: 9, gap: 2.5 });
    }
  }
  heading('How the score is calculated');
  write(METHOD, { size: 9, color: 90 });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8).setTextColor(130).text(latin(`${brand.name || ''}   |   Page ${i} of ${pages}`), M, 290); }
  return doc;
}

let lib;
const loadJsPdf = () => (lib ||= new Promise((resolve, reject) => {
  const s = document.createElement('script'); s.src = withBase('/js/vendor/jspdf.umd.min.js');
  s.onload = () => resolve(window.jspdf.jsPDF); s.onerror = () => { lib = null; reject(new Error('The PDF library failed to load')); };
  document.head.appendChild(s);
}));
const dataUrl = async (path) => {
  try { const b = await (await fetch(withBase(path))).blob(); return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(b); }); } catch (e) { return null; }
};

export async function downloadPdf(report, checks, brand) {
  const [JsPDF, logo] = await Promise.all([loadJsPdf(), dataUrl('/assets/brand/icon-192.png')]);
  const name = latin(report.website_name).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'website';
  buildPdf(JsPDF, { report, checks, brand, logo }).save(`seo-report-${name}-${String(report.created_at).slice(0, 10)}.pdf`);
}
