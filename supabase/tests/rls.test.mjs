import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import { fileURLToPath } from 'url';
// Run:  npm i --no-save @electric-sql/pglite && node supabase/tests/rls.test.mjs
// Loads schema.sql + storage-policies.sql + seed.sql into an in-memory Postgres and attacks it as anon / non-admin / admin.
const P = fileURLToPath(new URL('../', import.meta.url));
const db = new PGlite();
const run = async (sql) => db.exec(sql);
await run(`
create role anon nologin; create role authenticated nologin;
grant usage on schema public to anon, authenticated;
create schema auth; create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub','')::uuid $$;
grant usage on schema auth to anon, authenticated;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
`);
for (const f of ['schema.sql', 'storage-policies.sql', 'vault.sql', 'seed.sql']) { await run(fs.readFileSync(P + f, 'utf8')); console.log('OK', f); }
await run(`insert into auth.users (id,email) values ('11111111-1111-1111-1111-111111111111','sudinhr1@gmail.com'), ('22222222-2222-2222-2222-222222222222','random@visitor.com');`);
await run(fs.readFileSync(P + 'make-admin.sql', 'utf8')); console.log('OK make-admin.sql');
// run again to prove idempotency
await run(fs.readFileSync(P + 'schema.sql', 'utf8')); await run(fs.readFileSync(P + 'storage-policies.sql', 'utf8')); await run(fs.readFileSync(P + 'vault.sql', 'utf8')); console.log('OK re-run schema+storage');

const ADMIN = '11111111-1111-1111-1111-111111111111', USER = '22222222-2222-2222-2222-222222222222';
async function as(role, sub, sql, headers) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${sub ? JSON.stringify({ sub, role }) : '{}'}', false); select set_config('request.headers', '${JSON.stringify(headers || {})}', false); set role ${role};`);
  try { const r = await db.query(sql); return { ok: true, rows: r.rows, n: r.affectedRows }; }
  catch (e) { return { ok: false, err: e.message }; }
  finally { await db.exec('reset role'); }
}
let pass = 0, fail = 0;
const t = (name, cond, extra = '') => { (cond ? pass++ : fail++); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  -> ' + extra)); };

// seed sanity
const c = (await db.query(`select (select count(*) from projects) p, (select count(*) from certificates) c, (select count(*) from badges) b, (select count(*) from experience) e, (select count(*) from skills) s, (select count(*) from site_settings) ss`)).rows[0];
console.log('counts', JSON.stringify(c));

// unpublished project for visibility tests
await run(`insert into projects (slug,title,published) values ('secret-draft','Secret draft',false)`);
let r;
r = await as('anon', null, 'select count(*)::int n from projects'); t('anon sees published only', r.ok && r.rows[0].n === 22, JSON.stringify(r));
r = await as('anon', null, `select count(*)::int n from projects where slug='secret-draft'`); t('anon cannot see draft', r.ok && r.rows[0].n === 0);
r = await as('anon', null, `insert into projects (slug,title) values ('hack','hack')`); t('anon INSERT project blocked', !r.ok, JSON.stringify(r));
r = await as('anon', null, `update projects set title='pwned'`); t('anon UPDATE project blocked', !r.ok || r.n === 0, JSON.stringify(r));
r = await as('anon', null, `delete from projects`); t('anon DELETE project blocked', !r.ok || r.n === 0, JSON.stringify(r));
r = await as('anon', null, `update site_settings set value='x'`); t('anon UPDATE settings blocked', !r.ok || r.n === 0);
r = await as('anon', null, `update profile set full_name='x'`); t('anon UPDATE profile blocked', !r.ok || r.n === 0);
r = await as('anon', null, `select * from admin_users`); t('anon cannot read admin_users', !r.ok);
r = await as('anon', null, `select * from app_secrets`); t('anon cannot read app_secrets', !r.ok);
r = await as('anon', null, `select * from contact_messages`); t('anon cannot SELECT messages', !r.ok);
r = await as('anon', null, `select * from analytics_events`); t('anon cannot SELECT analytics', !r.ok);
r = await as('anon', null, `select analytics_summary(30)`); t('anon cannot call analytics_summary', !r.ok);
r = await as('anon', null, `select is_admin() a`); t('is_admin() false for anon', r.ok && r.rows[0].a === false);
r = await as('anon', null, `insert into contact_messages (name,email,subject,message,is_read,is_starred) values ('A','a@b.co','s','hello',true,true)`); t('anon can INSERT message', r.ok, JSON.stringify(r));
r = await run(`select is_read, is_starred from contact_messages`); const row = (await db.query('select is_read,is_starred from contact_messages')).rows[0]; t('server forces is_read/is_starred=false', row && row.is_read === false && row.is_starred === false);
r = await as('anon', null, `insert into contact_messages (name,email,message) values ('A','not-an-email','hello')`); t('invalid email rejected', !r.ok);
r = await as('anon', null, `insert into contact_messages (name,email,message) values ('A','a@b.co','${'x'.repeat(5001)}')`); t('oversize message rejected', !r.ok);
r = await as('anon', null, `insert into analytics_events (event_type,path,session_id,device,country) values ('page_view','/','abcdefgh12','mobile','ZZ')`, { 'cf-ipcountry': 'IN' }); t('anon can INSERT analytics', r.ok, JSON.stringify(r));
const ev = (await db.query('select country from analytics_events')).rows[0]; t('country taken from header, not client', ev.country === 'IN', JSON.stringify(ev));
r = await as('anon', null, `insert into analytics_events (event_type,path,session_id) values ('drop_table','/','abcdefgh12')`); t('invalid event_type rejected', !r.ok);
r = await as('anon', null, `insert into projects (slug,title,live_url) values ('x','x','javascript:alert(1)')`); t('anon (blocked anyway)', !r.ok);

// rate limit
let blocked = false;
for (let i = 0; i < 7; i++) { r = await as('anon', null, `insert into contact_messages (name,email,message) values ('Spam','s@p.am','m${i}')`, { 'x-forwarded-for': '203.0.113.9' }); if (!r.ok) { blocked = i; break; } }
t('contact rate limit kicks in (5/hour/IP)', blocked === 5, 'blocked at ' + blocked);

// logged-in NON-admin
r = await as('authenticated', USER, `select is_admin() a`); t('is_admin() false for random signed-in user', r.rows[0].a === false);
r = await as('authenticated', USER, `select count(*)::int n from projects where slug='secret-draft'`); t('non-admin cannot see draft', r.rows[0].n === 0);
r = await as('authenticated', USER, `insert into projects (slug,title) values ('hack','hack')`); t('non-admin INSERT blocked', !r.ok, JSON.stringify(r));
r = await as('authenticated', USER, `update projects set title='pwned'`); t('non-admin UPDATE blocked', !r.ok || r.n === 0, JSON.stringify(r));
r = await as('authenticated', USER, `delete from certificates`); t('non-admin DELETE blocked', !r.ok || r.n === 0, JSON.stringify(r));
r = await as('authenticated', USER, `update site_settings set value='pwn'`); t('non-admin UPDATE settings blocked', !r.ok || r.n === 0);
r = await as('authenticated', USER, `select count(*)::int n from contact_messages`); t('non-admin reads 0 messages', r.ok && r.rows[0].n === 0, JSON.stringify(r));
r = await as('authenticated', USER, `delete from contact_messages`); t('non-admin cannot delete messages', !r.ok || r.n === 0);
r = await as('authenticated', USER, `select count(*)::int n from analytics_events`); t('non-admin reads 0 analytics', r.ok && r.rows[0].n === 0);
r = await as('authenticated', USER, `select analytics_summary(7)`); t('non-admin analytics_summary forbidden', !r.ok);
r = await as('authenticated', USER, `select * from admin_users`); t('non-admin cannot read admin_users', !r.ok);
r = await as('authenticated', USER, `insert into admin_users (user_id,email) values ('${USER}','random@visitor.com')`); t('non-admin cannot self-promote', !r.ok, JSON.stringify(r));
r = await as('authenticated', USER, `insert into storage.objects (bucket_id,name) values ('portfolio','evil.png')`); t('non-admin storage INSERT blocked', !r.ok, JSON.stringify(r));
r = await as('authenticated', USER, `delete from storage.objects`); t('non-admin storage DELETE blocked', !r.ok || r.n === 0);

// admin
r = await as('authenticated', ADMIN, `select is_admin() a`); t('is_admin() true for admin', r.rows[0].a === true);
r = await as('authenticated', ADMIN, `insert into projects (slug,title,published) values ('new-one','New one',true) returning sort_order`); const minOrder = (await db.query('select min(sort_order) m from projects where slug<>$1', ['new-one'])).rows[0].m;
t('admin INSERT works; new project goes on top', r.ok && r.rows[0].sort_order === minOrder - 1, JSON.stringify(r) + ' min=' + minOrder);
r = await as('authenticated', ADMIN, `insert into projects (slug,title,sort_order) values ('second','Second',0) returning sort_order`); t('second new project is above the first', r.ok && r.rows[0].sort_order === minOrder - 2, JSON.stringify(r));
r = await as('authenticated', ADMIN, `select count(*)::int n from projects`); t('admin sees drafts too', r.rows[0].n === 25, JSON.stringify(r));
r = await as('authenticated', ADMIN, `insert into projects (slug,title,live_url) values ('bad','bad','javascript:alert(1)')`); t('javascript: URL rejected even for admin', !r.ok);
r = await as('authenticated', ADMIN, `update certificates set featured=true where title like 'Deep%'`); t('admin UPDATE works', r.ok && r.n === 1, JSON.stringify(r));
r = await as('authenticated', ADMIN, `select count(*)::int n from contact_messages`); t('admin reads messages', r.ok && r.rows[0].n >= 6, JSON.stringify(r));
r = await as('authenticated', ADMIN, `update contact_messages set is_read=true where name='A'`); t('admin marks read', r.ok && r.n === 1);
r = await as('authenticated', ADMIN, `select analytics_summary(30, 'Asia/Kolkata') s`); t('admin analytics_summary works', r.ok && r.rows[0].s.totals.visitors_30d === 1, JSON.stringify(r).slice(0, 300));
r = await as('authenticated', ADMIN, `select live_visitors() n`); t('admin live_visitors works', r.ok && r.rows[0].n === 1, JSON.stringify(r));
r = await as('authenticated', ADMIN, `insert into storage.objects (bucket_id,name) values ('portfolio','ok.png')`); t('admin storage INSERT ok', r.ok, JSON.stringify(r));
r = await as('authenticated', ADMIN, `insert into storage.objects (bucket_id,name) values ('other','x.png')`); t('admin cannot write other buckets via this policy', !r.ok);
r = await as('anon', null, `select count(*)::int n from storage.objects where bucket_id='portfolio'`); t('anon can read portfolio bucket listing', r.ok && r.rows[0].n === 1);
r = await as('anon', null, `insert into storage.objects (bucket_id,name) values ('portfolio','anon.png')`); t('anon storage INSERT blocked', !r.ok);
// private vault
r = await as('authenticated', ADMIN, `insert into private_docs (name,category,file_path,file_name,mime_type,size_bytes) values ('Aadhaar','Identity','11111111-aaaa.pdf','a.pdf','application/pdf',1234) returning id`); t('admin can add a private doc', r.ok, JSON.stringify(r));
r = await as('authenticated', ADMIN, `insert into storage.objects (bucket_id,name) values ('vault','11111111-aaaa.pdf')`); t('admin can write to the vault bucket', r.ok, JSON.stringify(r));
r = await as('authenticated', ADMIN, `select count(*)::int n from private_docs`); t('admin reads private docs', r.ok && r.rows[0].n === 1, JSON.stringify(r));
r = await as('authenticated', ADMIN, `select count(*)::int n from storage.objects where bucket_id='vault'`); t('admin can list vault objects', r.ok && r.rows[0].n === 1, JSON.stringify(r));
r = await as('anon', null, `select count(*)::int n from private_docs`); t('anon cannot read private docs', !r.ok, JSON.stringify(r));
r = await as('anon', null, `insert into private_docs (name,file_path) values ('x','xx-yy.pdf')`); t('anon cannot add private docs', !r.ok);
r = await as('anon', null, `select count(*)::int n from storage.objects where bucket_id='vault'`); t('anon sees no vault objects', !r.ok || r.rows[0].n === 0, JSON.stringify(r));
r = await as('authenticated', USER, `select count(*)::int n from private_docs`); t('non-admin sees 0 private docs', r.ok && r.rows[0].n === 0, JSON.stringify(r));
r = await as('authenticated', USER, `insert into private_docs (name,file_path) values ('x','xx-yy.pdf')`); t('non-admin cannot add private docs', !r.ok);
r = await as('authenticated', USER, `delete from private_docs`); t('non-admin cannot delete private docs', !r.ok || r.n === 0);
r = await as('authenticated', USER, `select count(*)::int n from storage.objects where bucket_id='vault'`); t('non-admin sees no vault objects', r.ok && r.rows[0].n === 0, JSON.stringify(r));
r = await as('authenticated', USER, `insert into storage.objects (bucket_id,name) values ('vault','evil.pdf')`); t('non-admin cannot upload to the vault', !r.ok);
r = await as('authenticated', USER, `delete from storage.objects where bucket_id='vault'`); t('non-admin cannot delete vault objects', !r.ok || r.n === 0);
r = await as('authenticated', ADMIN, `insert into private_docs (name,file_path) values ('','abc.pdf')`); t('empty doc name rejected', !r.ok);
r = await as('authenticated', ADMIN, `insert into private_docs (name,file_path) values ('x','../../etc/passwd x')`); t('unsafe file path rejected', !r.ok);
r = await db.query(`select public from storage.buckets where id='vault'`); t('vault bucket is private', r.rows[0].public === false);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
