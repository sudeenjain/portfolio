import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { buildPdf } from '../../public/js/lib/report-pdf.js';

const { jsPDF } = createRequire(import.meta.url)('jspdf');
test('PDF contains the branding, details, score, checks and flows onto more pages', () => {
  const report = { client_name: 'Test Client', website_name: 'Test “Site”', url: 'https://example.com/', created_at: '2026-01-05T10:00:00Z', overall_score: 72,
    category_scores: { technical: 80, onpage: 66 }, passed: 1, warnings: 1, failed: 40, unavailable: 0, performance: { mobile: { score: 55, metrics: { LCP: '3.1 s' }, recommendations: ['Reduce unused JavaScript'] } } };
  const checks = Array.from({ length: 40 }, (_, i) => ({ category: 'onpage', label: `Check ${i}`, status: 'fail', detail: 'Explanation '.repeat(20), fix: 'Do this' }));
  const doc = buildPdf(jsPDF, { report, checks, brand: { name: 'My Brand' } });
  const out = Buffer.from(doc.output('arraybuffer')).toString('latin1');
  if (process.env.PDF_OUT) fs.writeFileSync(process.env.PDF_OUT, Buffer.from(out, 'latin1'));
  assert.ok(out.startsWith('%PDF-'));
  assert.ok(doc.getNumberOfPages() > 1);
  for (const s of ['My Brand', 'Test Client', 'https://example.com/', '72 / 100', 'Recommended improvement: Do this', 'Failed checks']) assert.ok(out.includes(s), s);
});
