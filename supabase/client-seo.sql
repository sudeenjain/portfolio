-- =====================================================================
-- Client SEO Management. Run AFTER schema.sql (needs is_admin() and set_updated_at()).
-- Additive only: creates new objects, changes no existing table or policy. Safe to re-run.
--
--  * All tables: admin only (RLS). anon has no table privileges at all.
--  * The ONLY public entry point is get_shared_report(token): one report, only while the link is
--    neither revoked nor expired, and only report fields (no contacts, notes or ids).
-- =====================================================================
create table if not exists public.clients (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(btrim(name)) between 1 and 120),
  contact_person text not null default '' check (char_length(contact_person) <= 120),
  email          text not null default '' check (char_length(email) <= 254),
  phone          text not null default '' check (char_length(phone) <= 40),
  notes          text not null default '' check (char_length(notes) <= 4000),
  archived       boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.client_websites (
  id               uuid primary key default gen_random_uuid(),
  client_id        uuid not null references public.clients (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 120),
  domain           text not null check (char_length(domain) <= 253 and domain ~ '^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$'),
  url              text not null check (char_length(url) <= 500),
  hosting_provider text not null default '' check (char_length(hosting_provider) <= 120),
  domain_registrar text not null default '' check (char_length(domain_registrar) <= 120),
  notes            text not null default '' check (char_length(notes) <= 4000),
  scan_approved    boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- the URL's host must be the registered domain (or a subdomain of it): no user@host tricks, no other ports
  constraint url_matches_domain check (lower(url) ~ ('^https?://([a-z0-9-]+\.)*' || replace(domain, '.', '\.') || '([/?#].*)?$'))
);
create index if not exists client_websites_client_idx on public.client_websites (client_id);

create table if not exists public.seo_reports (
  id              uuid primary key default gen_random_uuid(),
  website_id      uuid not null references public.client_websites (id) on delete cascade,
  client_name     text not null,               -- snapshots: a report keeps saying what was true when it ran
  website_name    text not null,
  url             text not null,
  overall_score   integer check (overall_score between 0 and 100),   -- null = page could not be loaded, not scored
  category_scores jsonb not null default '{}'::jsonb,
  passed          integer not null default 0,
  warnings        integer not null default 0,
  failed          integer not null default 0,
  unavailable     integer not null default 0,
  performance     jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists seo_reports_site_idx on public.seo_reports (website_id, created_at desc);

create table if not exists public.seo_checks (
  id        bigint generated always as identity primary key,
  report_id uuid not null references public.seo_reports (id) on delete cascade,
  position  integer not null default 0,
  check_key text not null check (char_length(check_key) <= 60),
  category  text not null check (category in ('technical', 'onpage', 'performance')),
  label     text not null check (char_length(label) <= 160),
  status    text not null check (status in ('pass', 'warn', 'fail', 'unavailable', 'info')),
  detail    text not null default '' check (char_length(detail) <= 4000),
  fix       text not null default '' check (char_length(fix) <= 2000),
  weight    numeric not null default 0
);
create index if not exists seo_checks_report_idx on public.seo_checks (report_id, position);

create table if not exists public.seo_report_shares (
  id         uuid primary key default gen_random_uuid(),
  report_id  uuid not null references public.seo_reports (id) on delete cascade,
  token_hash text not null unique,             -- SHA-256 of the token; the token itself is never stored
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists seo_report_shares_report_idx on public.seo_report_shares (report_id);

drop trigger if exists clients_updated on public.clients;
create trigger clients_updated before update on public.clients for each row execute function public.set_updated_at();
drop trigger if exists client_websites_updated on public.client_websites;
create trigger client_websites_updated before update on public.client_websites for each row execute function public.set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['clients', 'client_websites', 'seo_reports', 'seo_checks', 'seo_report_shares']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "admin all" on public.%I', t);
    execute format('create policy "admin all" on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
  end loop;
end $$;

-- latest report per website (security_invoker: the caller's RLS applies)
create or replace view public.seo_latest with (security_invoker = true) as
  select distinct on (website_id) id, website_id, client_name, website_name, url, overall_score, passed, warnings, failed, unavailable, created_at
  from public.seo_reports order by website_id, created_at desc;
revoke all on public.seo_latest from anon, authenticated;
grant select on public.seo_latest to authenticated;

-- saves a report and its checks in one transaction
create or replace function public.save_seo_report(p_website uuid, p_report jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare rid uuid;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.seo_reports (website_id, client_name, website_name, url, overall_score, category_scores, passed, warnings, failed, unavailable, performance)
  select w.id, c.name, w.name, w.url, (p_report ->> 'overall_score')::int, coalesce(p_report -> 'category_scores', '{}'::jsonb),
         (p_report ->> 'passed')::int, (p_report ->> 'warnings')::int, (p_report ->> 'failed')::int, (p_report ->> 'unavailable')::int,
         nullif(p_report -> 'performance', 'null'::jsonb)
  from public.client_websites w join public.clients c on c.id = w.client_id where w.id = p_website
  returning id into rid;
  if rid is null then raise exception 'website not found'; end if;
  insert into public.seo_checks (report_id, position, check_key, category, label, status, detail, fix, weight)
  select rid, x.ord, x.v ->> 'key', x.v ->> 'category', left(x.v ->> 'label', 160), x.v ->> 'status',
         left(coalesce(x.v ->> 'detail', ''), 4000), left(coalesce(x.v ->> 'fix', ''), 2000), coalesce((x.v ->> 'weight')::numeric, 0)
  from jsonb_array_elements(p_report -> 'checks') with ordinality as x(v, ord);
  return rid;
end $$;

-- returns the token ONCE; only its hash is kept. Two random UUIDs = 244 random bits.
create or replace function public.create_report_share(p_report uuid, p_expires timestamptz default null)
returns text language plpgsql security invoker set search_path = public as $$
declare tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_expires is not null and p_expires <= now() then raise exception 'The expiry date must be in the future'; end if;
  insert into public.seo_report_shares (report_id, token_hash, expires_at)
  values (p_report, encode(sha256(convert_to(tok, 'utf8')), 'hex'), p_expires);
  return tok;
end $$;

create or replace function public.get_shared_report(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'brand', (select jsonb_build_object('name', full_name, 'tagline', tagline) from public.profile where id = 1),
    'expires_at', s.expires_at,
    'report', jsonb_build_object('client_name', r.client_name, 'website_name', r.website_name, 'url', r.url, 'created_at', r.created_at,
      'overall_score', r.overall_score, 'category_scores', r.category_scores, 'passed', r.passed, 'warnings', r.warnings,
      'failed', r.failed, 'unavailable', r.unavailable, 'performance', r.performance),
    'checks', coalesce((select jsonb_agg(jsonb_build_object('key', k.check_key, 'category', k.category, 'label', k.label,
      'status', k.status, 'detail', k.detail, 'fix', k.fix) order by k.position) from public.seo_checks k where k.report_id = r.id), '[]'::jsonb))
  from public.seo_report_shares s join public.seo_reports r on r.id = s.report_id
  where p_token ~ '^[0-9a-f]{64}$'
    and s.token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex')
    and s.revoked_at is null and (s.expires_at is null or s.expires_at > now());
$$;

revoke all on function public.save_seo_report(uuid, jsonb)            from public, anon;
revoke all on function public.create_report_share(uuid, timestamptz)  from public, anon;
revoke all on function public.get_shared_report(text)                 from public;
grant execute on function public.save_seo_report(uuid, jsonb)           to authenticated;
grant execute on function public.create_report_share(uuid, timestamptz) to authenticated;
grant execute on function public.get_shared_report(text)                to anon, authenticated;
