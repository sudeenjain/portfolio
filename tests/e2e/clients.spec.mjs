// Admin client SEO flow and the public share page, against a mocked Supabase + scanner.
import { test, expect } from '@playwright/test';
import { mockSupabase } from './fixtures.mjs';

test.use({ serviceWorkers: 'block' });
const now = '2026-01-05T10:00:00Z', TOKEN = 'a'.repeat(64);
const checks = [{ key: 'title', category: 'onpage', label: 'Page title', weight: 3, status: 'fail', detail: '<img src=x onerror="window.__xss=1">', fix: 'Write a title.' }];

async function mockAdmin(page) {
  const db = { clients: [], client_websites: [], seo_reports: [], seo_checks: [], seo_report_shares: [], seo_latest: [], profile: [{ id: 1, full_name: 'Owner', tagline: 'Dev' }] };
  let n = 0;
  const uid = () => `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`;
  await page.addInitScript(() => localStorage.setItem('sj-admin-auth', JSON.stringify({ access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: { id: 'u', email: 'admin@example.com', aud: 'authenticated' } })));
  await page.route('https://*.supabase.co/**', (route) => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname.split('/').pop();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-range': '0-0/0' };
    const json = (body) => route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const body = req.postDataJSON?.() ?? null;
    if (url.pathname.includes('/rpc/')) {
      if (name === 'is_admin') return json(true);
      if (name === 'create_report_share') { db.seo_report_shares.push({ id: uid(), report_id: body.p_report, created_at: now, expires_at: body.p_expires, revoked_at: null }); return json(TOKEN); }
      if (name === 'save_seo_report') {
        const w = db.client_websites.find((x) => x.id === body.p_website), id = uid();
        const { checks: list, ...summary } = body.p_report;
        const row = { id, website_id: w.id, client_name: db.clients[0].name, website_name: w.name, url: w.url, created_at: now, ...summary };
        db.seo_reports.unshift(row); db.seo_latest = [row];
        db.seo_checks.push(...list.map((c) => ({ report_id: id, check_key: c.key, ...c })));
        return json(id);
      }
      if (name === 'analytics_summary') return json({ totals: {}, daily: [], pages: [], referrers: [], devices: [], browsers: [], countries: [], projects: [] });
      return json(0);
    }
    let rows = db[name] || [];
    const match = [...url.searchParams].filter(([, v]) => v.startsWith('eq.'));
    const hit = (r) => match.every(([k, v]) => String(r[k]) === v.slice(3));
    if (req.method() === 'POST') { const row = { id: uid(), created_at: now, archived: false, ...body }; db[name]?.push(row); rows = [row]; }
    else if (req.method() === 'PATCH') { rows = rows.filter(hit); rows.forEach((r) => Object.assign(r, body)); }
    else rows = rows.filter(hit);
    if (name === 'client_websites') rows = rows.map((r) => ({ ...r, clients: db.clients.find((c) => c.id === r.client_id) }));
    return json((req.headers().accept || '').includes('vnd.pgrst.object') ? rows[0] ?? null : rows);
  });
  await page.route('**/.netlify/functions/seo-scan', (route) => {
    const b = route.request().postDataJSON();
    route.fulfill({ json: b.action === 'scan' ? { checks, loaded: true } : { checks: [{ key: 'psi-' + b.strategy, category: 'performance', label: b.strategy, weight: 0, status: 'unavailable', detail: 'No API key', fix: '' }], performance: {} } });
  });
  return db;
}

for (const [name, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 360, height: 780 }]]) {
  test(`${name}: add client and website, audit, PDF, share, revoke`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    const db = await mockAdmin(page);
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.goto('/admin/index.html#/clients');
    await expect(page.getByText('No clients yet')).toBeVisible();
    await page.getByRole('button', { name: 'Add client' }).click();
    await page.getByLabel('Client name').fill('Test Client');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Add website' }).click();
    await page.getByLabel('Website name').fill('Main site');
    await page.getByLabel('Website URL').fill('https://www.example.com/');
    await page.getByLabel(/Approved for scanning/).check();
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Run SEO Check' }).click();
    await expect(page.getByRole('heading', { name: 'Audit report' })).toBeVisible();
    expect(db.client_websites[0].domain).toBe('example.com');
    expect(db.seo_reports[0].overall_score).toBe(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await fits();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    expect((await download).suggestedFilename()).toBe('seo-report-main-site-2026-01-05.pdf');
    await page.getByRole('button', { name: 'Share report' }).click();
    await page.getByRole('button', { name: 'Create link' }).click();
    await expect(page.getByLabel(/Link \(shown only now/)).toHaveValue(new RegExp(`/report/#${TOKEN}$`));
    await page.getByRole('button', { name: 'Close' }).last().click();
    await page.getByRole('button', { name: 'Revoke' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke' }).click();
    await expect(page.getByText('Revoked', { exact: true })).toBeVisible();
    await page.screenshot({ path: `test-results/shots/report-${name}.png` });
    await page.goto('/admin/index.html#/dashboard');
    await expect(page.getByText('Registered websites')).toBeVisible();
    await expect(page.getByText('Test Client, Main site: 0')).toBeVisible();
    await fits();
    await page.screenshot({ path: `test-results/shots/dash-${name}.png`, fullPage: true });
    await page.goto(`/admin/index.html#/clients?site=${db.client_websites[0].id}`);
    await expect(page.getByRole('heading', { name: 'Audit history' })).toBeVisible();
    await fits();
    await page.screenshot({ path: `test-results/shots/site-${name}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Run SEO Check' }).click();
    await expect(page.getByRole('heading', { name: 'Audit report' })).toBeVisible();
    await page.goto(`/admin/index.html#/clients?site=${db.client_websites[0].id}`);
    await expect(page.locator('tbody input')).toHaveCount(2);
    for (const box of await page.locator('tbody input').all()) await box.check();
    await page.getByRole('button', { name: 'Compare two' }).click();
    await expect(page.getByRole('heading', { name: /Checks that changed/ })).toBeVisible();
    await page.goto(`/admin/index.html#/clients?client=${db.clients[0].id}`);
    await page.getByRole('button', { name: 'Archive' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByRole('button', { name: 'Restore' })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('public share page shows one report without sign-in, and nothing for a bad link', async ({ page }) => {
  await mockSupabase(page);
  await page.route('**/rpc/get_shared_report', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: route.request().postDataJSON()?.p_token === TOKEN
    ? { brand: { name: 'Owner' }, checks, report: { client_name: 'Test Client', website_name: 'Main site', url: 'https://example.com/', created_at: now, overall_score: null, category_scores: {}, passed: 0, warnings: 0, failed: 1, unavailable: 0, performance: null } } : null }));
  await page.goto(`/report/index.html#${TOKEN}`);
  await expect(page.getByText('Prepared by Owner')).toBeVisible();
  await expect(page.getByText('Not scored')).toBeVisible();
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  await download;
  await page.goto(`/report/index.html#${'b'.repeat(64)}`);
  await expect(page.getByText('This report link is not valid')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download PDF' })).toBeHidden();
});
