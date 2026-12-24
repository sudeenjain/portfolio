// RLS + share-link security for supabase/client-seo.sql on embedded Postgres.  Run: npm run test:rls
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import { fileURLToPath } from 'url';

const P = fileURLToPath(new URL('../', import.meta.url));
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; grant usage on schema public to anon, authenticated;
create schema auth; create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub','')::uuid $$;
grant usage on schema auth to anon, authenticated;
-- mimic Supabase's permissive defaults, so the explicit revokes are really tested
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;`);
const load = (f) => db.exec(fs.readFileSync(P + f, 'utf8'));
await load('schema.sql'); await load('client-seo.sql'); await load('client-seo.sql');
const ADMIN = '11111111-1111-1111-1111-111111111111', USER = '22222222-2222-2222-2222-222222222222';
await db.exec(`insert into auth.users values ('${ADMIN}','a@x.co'), ('${USER}','u@x.co'); insert into admin_users (user_id,email) values ('${ADMIN}','a@x.co');
insert into profile (id, full_name) values (1, 'Owner') on conflict do nothing;`);

async function as(role, sub, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${JSON.stringify(sub ? { sub } : {})}', false); set role ${role};`);
  try { const r = await db.query(sql, params); return { ok: true, rows: r.rows, n: r.affectedRows }; }
  catch (e) { return { ok: false, err: e.message }; } finally { await db.exec('reset role'); }
}
let pass = 0, failed = 0;
const t = (name, cond, extra) => { cond ? pass++ : failed++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' -> ' + JSON.stringify(extra)}`); };
const admin = (s, p) => as('authenticated', ADMIN, s, p), user = (s, p) => as('authenticated', USER, s, p), anon = (s, p) => as('anon', null, s, p);

let r = await admin(`insert into clients (name, email, notes) values ('Test Client','secret@c.co','private note') returning id`); t('admin adds client', r.ok, r);
const cid = r.rows[0].id;
r = await admin(`insert into client_websites (client_id,name,domain,url) values ($1,'Site','example.com','https://www.example.com/') returning id`, [cid]); t('admin adds website', r.ok, r);
const wid = r.rows[0].id;
for (const url of ['https://evil.com/', 'https://example.com.evil.com/', 'https://example.com@evil.com/', 'https://example.com:8080/', 'ftp://example.com/']) {
  r = await admin(`insert into client_websites (client_id,name,domain,url) values ($1,'x','example.com',$2)`, [cid, url]); t(`rejects url ${url}`, !r.ok, r);
}
const report = { overall_score: 80, category_scores: { technical: 80 }, passed: 1, warnings: 0, failed: 0, unavailable: 0, performance: null,
  checks: [{ key: 'title', category: 'onpage', label: 'Title', status: 'pass', detail: 'ok', fix: '', weight: 3 }] };
r = await admin(`select save_seo_report($1,$2::jsonb) id`, [wid, JSON.stringify(report)]); t('admin saves report', r.ok, r);
const rid = r.rows[0].id;
r = await admin(`select count(*)::int n from seo_checks where report_id=$1`, [rid]); t('checks stored', r.rows[0].n === 1, r);
r = await admin(`select overall_score from seo_latest`); t('latest view', r.ok && r.rows[0].overall_score === 80, r);

for (const tbl of ['clients', 'client_websites', 'seo_reports', 'seo_checks', 'seo_report_shares', 'seo_latest']) {
  r = await anon(`select * from ${tbl}`); t(`anon cannot read ${tbl}`, !r.ok, r);
  r = await user(`select * from ${tbl}`); t(`non-admin reads nothing from ${tbl}`, r.ok && r.rows.length === 0, r);
}
r = await user(`insert into clients (name) values ('h')`); t('non-admin cannot insert', !r.ok, r);
r = await user(`update clients set name='h'`); t('non-admin cannot update', r.ok && r.n === 0, r);
r = await user(`delete from seo_reports`); t('non-admin cannot delete', r.ok && r.n === 0, r);
r = await user(`select save_seo_report($1,$2::jsonb)`, [wid, JSON.stringify(report)]); t('non-admin cannot save report', !r.ok, r);
r = await anon(`select save_seo_report($1,'{}'::jsonb)`, [wid]); t('anon cannot save report', !r.ok, r);
r = await user(`select create_report_share($1)`, [rid]); t('non-admin cannot share', !r.ok, r);
r = await anon(`select create_report_share($1)`, [rid]); t('anon cannot share', !r.ok, r);

r = await admin(`select create_report_share($1) t`, [rid]); const tok = r.rows[0].t; t('token is 64 hex chars', /^[0-9a-f]{64}$/.test(tok), r);
const get = async (x) => (await anon(`select get_shared_report($1) j`, [x])).rows?.[0]?.j ?? null;
const j = await get(tok); t('anon opens shared report', j?.report.website_name === 'Site' && j.checks.length === 1, j);
t('no contacts, notes or ids leak', !/secret@c\.co|private note|website_id|report_id|token/.test(JSON.stringify(j)) && !JSON.stringify(j).includes(cid), j);
t('wrong token gets nothing', (await get('0'.repeat(64))) === null && (await get("' or 1=1 --")) === null);
r = await admin(`select count(*)::int n from seo_report_shares where token_hash=$1`, [tok]); t('raw token is not stored', r.rows[0].n === 0, r);
await admin(`update seo_report_shares set expires_at = now() - interval '1 minute'`); t('expired link gets nothing', (await get(tok)) === null);
r = await admin(`select create_report_share($1, now() - interval '1 day')`, [rid]); t('past expiry refused', !r.ok, r);
const tok2 = (await admin(`select create_report_share($1, now() + interval '1 day') t`, [rid])).rows[0].t; t('future expiry works', !!(await get(tok2)));
await admin(`update seo_report_shares set revoked_at = now()`); t('revoked link gets nothing', (await get(tok2)) === null);
r = await admin(`delete from client_websites where id=$1`, [wid]); r = await admin(`select count(*)::int n from seo_report_shares`); t('removing a website removes its reports and links', r.rows[0].n === 0, r);
console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
