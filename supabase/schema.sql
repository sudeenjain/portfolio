-- =====================================================================
-- Portfolio schema  (run in Supabase -> SQL Editor, after legacy-lockdown.sql if needed)
--
-- Security model
--   * Exactly one trusted identity: rows in public.admin_users. is_admin() is the only gate.
--   * anon / authenticated-but-not-admin  : SELECT on published content, INSERT on messages/analytics.
--   * admin                                : everything, enforced by RLS - never by the UI.
--   * Every table has RLS enabled; privileges are also revoked from roles that never need them.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Admin identity
-- ---------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;
-- no policies on purpose: the table cannot be read or written through the API at all.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- private key/value store for server-side secrets (IP-hash salt). Unreachable from the API.
create table if not exists public.app_secrets (key text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
insert into public.app_secrets (key, value)
values ('ip_salt', gen_random_uuid()::text || gen_random_uuid()::text)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- New rows are inserted with sort_order = 0 by default; that means "put me at the top".
-- (lowest sort_order is shown first; seed data uses positive numbers.)
create or replace function public.new_row_on_top()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.sort_order = 0 then
    execute format('select coalesce(min(sort_order), 0) - 1 from public.%I', tg_table_name)
      into new.sort_order;
  end if;
  return new;
end $$;

-- Reads the visitor IP from the PostgREST request headers and returns a salted SHA-256 (never the IP).
create or replace function public.request_ip_hash()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  h    json;
  ip   text;
  salt text;
begin
  begin
    h := current_setting('request.headers', true)::json;
  exception when others then
    return null;
  end;
  if h is null then return null; end if;
  ip := trim(split_part(coalesce(h ->> 'cf-connecting-ip', h ->> 'x-forwarded-for', ''), ',', 1));
  if ip = '' then return null; end if;
  select value into salt from public.app_secrets where key = 'ip_salt';
  return encode(sha256(convert_to(ip || coalesce(salt, ''), 'utf8')), 'hex');
end $$;
revoke all on function public.request_ip_hash() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Public content tables
-- ---------------------------------------------------------------------
create table if not exists public.profile (
  id         integer primary key default 1 check (id = 1),     -- single row
  full_name  text not null,
  tagline    text not null default '',
  bio        text not null default '',
  photo_url  text check (photo_url  is null or photo_url  ~* '^(https?://|/)'),
  resume_url text check (resume_url is null or resume_url ~* '^(https?://|/)'),
  email      text check (email is null or char_length(email) <= 254),
  phone      text,
  location   text,
  socials    jsonb not null default '[]'::jsonb check (jsonb_typeof(socials) = 'array'),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  key        text primary key check (key ~ '^[a-z0-9_]{1,64}$'),
  value      text not null default '' check (char_length(value) <= 20000),
  label      text not null default '',
  section    text not null default 'General',
  kind       text not null default 'text' check (kind in ('text', 'textarea', 'number', 'toggle', 'image', 'url')),
  help       text not null default '',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.skills (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  category   text not null default 'General',
  published  boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 100),
  title       text not null check (char_length(title) between 1 and 160),
  summary     text not null default '' check (char_length(summary) <= 500),
  description text not null default '' check (char_length(description) <= 20000),
  tech        text[] not null default '{}',
  category    text not null default 'General',
  cover_url   text check (cover_url is null or cover_url ~* '^(https?://|/)'),
  gallery     text[] not null default '{}',
  live_url    text check (live_url   is null or live_url   ~* '^https?://'),
  github_url  text check (github_url is null or github_url ~* '^https?://'),
  status      text not null default 'completed' check (status in ('completed', 'in-progress', 'archived')),
  project_type text not null default 'own' check (project_type in ('own', 'client')),   -- own project or client work (badge on the site)
  featured    boolean not null default false,
  published   boolean not null default true,
  sort_order  integer not null default 0,
  project_date date,                                                                    -- completion date (start date while in progress): the site orders newest first by this
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.certificates (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(title) between 1 and 200),
  issuer         text not null default '',
  category       text not null default 'General',
  issued_on      date,
  date_precision text not null default 'month' check (date_precision in ('day', 'month', 'year')),
  image_url      text check (image_url is null or image_url ~* '^(https?://|/)'),
  credential_url text check (credential_url is null or credential_url ~* '^https?://'),
  credential_id  text,
  description    text not null default '' check (char_length(description) <= 4000),
  featured       boolean not null default false,
  published      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.badges (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 1 and 200),
  issuer         text not null default '',
  image_url      text check (image_url is null or image_url ~* '^(https?://|/)'),
  credential_url text check (credential_url is null or credential_url ~* '^https?://'),
  issued_on      date,
  date_precision text not null default 'day' check (date_precision in ('day', 'month', 'year')),
  expires_on     date,                                   -- null = no expiration
  description    text not null default '' check (char_length(description) <= 4000),
  skills         text[] not null default '{}',
  published      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.experience (
  id             uuid primary key default gen_random_uuid(),
  role           text not null check (char_length(role) between 1 and 200),
  company        text not null default '',
  kind           text not null default 'internship' check (kind in ('internship', 'job', 'freelance', 'other')),
  location       text,
  start_date     date,
  end_date       date,                                   -- null with start_date set + is_current = ongoing
  is_current     boolean not null default false,
  duration_label text not null default '',               -- used when exact dates are unknown, e.g. "6 Weeks"
  description    text not null default '' check (char_length(description) <= 8000),
  tech           text[] not null default '{}',
  image_url      text check (image_url is null or image_url ~* '^(https?://|/)'),
  status         text not null default 'Completed',
  published      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. Inbox + analytics (write-only for the public)
-- ---------------------------------------------------------------------
create table if not exists public.contact_messages (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text not null check (char_length(name) between 1 and 120),
  email      text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  subject    text not null default '' check (char_length(subject) <= 200),
  message    text not null check (char_length(message) between 1 and 5000),
  is_read    boolean not null default false,
  is_starred boolean not null default false,
  ip_hash    text
);
create index if not exists contact_messages_created_idx on public.contact_messages (created_at desc);
create index if not exists contact_messages_ip_idx      on public.contact_messages (ip_hash, created_at);

create table if not exists public.analytics_events (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event_type text not null check (event_type in
             ('page_view', 'ping', 'project_view', 'certificate_view', 'badge_view', 'resume_download', 'contact_submit')),
  path       text not null check (char_length(path) <= 300),
  referrer   text check (char_length(referrer) <= 200),          -- host name only
  device     text check (device in ('mobile', 'tablet', 'desktop')),
  browser    text check (char_length(browser) <= 40),
  os         text check (char_length(os) <= 40),
  country    text check (char_length(country) <= 2),
  session_id text not null check (char_length(session_id) between 8 and 64),
  item_slug  text check (char_length(item_slug) <= 200),
  ip_hash    text
);
create index if not exists analytics_created_idx on public.analytics_events (created_at desc);
create index if not exists analytics_type_idx    on public.analytics_events (event_type, created_at desc);
create index if not exists analytics_ip_idx      on public.analytics_events (ip_hash, created_at);

-- Server-side guards. Values the client could lie about are overwritten here.
create or replace function public.contact_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  h text := public.request_ip_hash();
begin
  new.created_at := now();
  new.is_read    := false;
  new.is_starred := false;
  new.ip_hash    := h;
  if h is not null and (select count(*) from public.contact_messages
                        where ip_hash = h and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many messages from this connection. Please try again later.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.contact_messages where created_at > now() - interval '1 day') >= 300 then
    raise exception 'The inbox is temporarily full. Please email directly.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.analytics_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  h text := public.request_ip_hash();
  c text;
begin
  new.created_at := now();
  new.ip_hash    := h;
  begin
    c := upper(nullif(current_setting('request.headers', true)::json ->> 'cf-ipcountry', ''));
  exception when others then
    c := null;
  end;
  new.country := case when c ~ '^[A-Z]{2}$' and c not in ('XX', 'T1') then c else null end;
  if h is not null and (select count(*) from public.analytics_events
                        where ip_hash = h and created_at > now() - interval '10 minutes') >= 600 then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists contact_guard_trg   on public.contact_messages;
create trigger contact_guard_trg   before insert on public.contact_messages for each row execute function public.contact_guard();
drop trigger if exists analytics_guard_trg on public.analytics_events;
create trigger analytics_guard_trg before insert on public.analytics_events for each row execute function public.analytics_guard();
revoke all on function public.contact_guard()   from public, anon, authenticated;
revoke all on function public.analytics_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Triggers: updated_at everywhere, "new on top" for orderable content
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profile', 'site_settings', 'skills', 'projects', 'certificates', 'badges', 'experience']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated', t);
  end loop;
  foreach t in array array['projects', 'certificates', 'badges', 'experience']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_on_top', t);
    execute format('create trigger %I before insert on public.%I for each row execute function public.new_row_on_top()', t || '_on_top', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 6. Row Level Security
-- ---------------------------------------------------------------------
-- content tables with a "published" flag
do $$
declare t text;
begin
  foreach t in array array['skills', 'projects', 'certificates', 'badges', 'experience']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);

    execute format('drop policy if exists "read published" on public.%I', t);
    execute format('drop policy if exists "admin insert"   on public.%I', t);
    execute format('drop policy if exists "admin update"   on public.%I', t);
    execute format('drop policy if exists "admin delete"   on public.%I', t);

    execute format('create policy "read published" on public.%I for select to anon, authenticated using (published or (select public.is_admin()))', t);
    execute format('create policy "admin insert"   on public.%I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('create policy "admin update"   on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy "admin delete"   on public.%I for delete to authenticated using ((select public.is_admin()))', t);
  end loop;

  -- profile + site_settings: everything in them is public by design
  foreach t in array array['profile', 'site_settings']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);

    execute format('drop policy if exists "read all"     on public.%I', t);
    execute format('drop policy if exists "admin insert" on public.%I', t);
    execute format('drop policy if exists "admin update" on public.%I', t);
    execute format('drop policy if exists "admin delete" on public.%I', t);

    execute format('create policy "read all"     on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy "admin insert" on public.%I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('create policy "admin update" on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using ((select public.is_admin()))', t);
  end loop;
end $$;

-- contact_messages: public may only INSERT
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
grant insert on public.contact_messages to anon, authenticated;
grant select, update, delete on public.contact_messages to authenticated;
drop policy if exists "anyone can send"  on public.contact_messages;
drop policy if exists "admin read"       on public.contact_messages;
drop policy if exists "admin update"     on public.contact_messages;
drop policy if exists "admin delete"     on public.contact_messages;
create policy "anyone can send" on public.contact_messages for insert to anon, authenticated with check (true);
create policy "admin read"      on public.contact_messages for select to authenticated using ((select public.is_admin()));
create policy "admin update"    on public.contact_messages for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin delete"    on public.contact_messages for delete to authenticated using ((select public.is_admin()));

-- analytics_events: public may only INSERT
alter table public.analytics_events enable row level security;
revoke all on public.analytics_events from anon, authenticated;
grant insert on public.analytics_events to anon, authenticated;
grant select, delete on public.analytics_events to authenticated;
drop policy if exists "anyone can track" on public.analytics_events;
drop policy if exists "admin read"       on public.analytics_events;
drop policy if exists "admin delete"     on public.analytics_events;
create policy "anyone can track" on public.analytics_events for insert to anon, authenticated with check (true);
create policy "admin read"       on public.analytics_events for select to authenticated using ((select public.is_admin()));
create policy "admin delete"     on public.analytics_events for delete to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- 7. Admin-only reporting functions (SECURITY INVOKER: RLS applies, plus an explicit check)
-- ---------------------------------------------------------------------
create or replace function public.live_visitors()
returns integer
language plpgsql
stable
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select count(distinct session_id)::int from public.analytics_events
          where created_at > now() - interval '5 minutes');
end $$;

create or replace function public.analytics_summary(days integer default 30, tz text default 'Asia/Kolkata')
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  d      integer := least(greatest(coalesce(days, 30), 1), 365);
  since  timestamptz := now() - make_interval(days => d);
  today0 timestamptz := date_trunc('day', now() at time zone tz) at time zone tz;
  out    jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;

  select jsonb_build_object(
    'totals', jsonb_build_object(
      'visitors_today', (select count(distinct session_id) from public.analytics_events where event_type = 'page_view' and created_at >= today0),
      'visitors_7d',    (select count(distinct session_id) from public.analytics_events where event_type = 'page_view' and created_at >= now() - interval '7 days'),
      'visitors_30d',   (select count(distinct session_id) from public.analytics_events where event_type = 'page_view' and created_at >= now() - interval '30 days'),
      'pageviews_range',(select count(*)                   from public.analytics_events where event_type = 'page_view' and created_at >= since),
      'resume_downloads',(select count(*)                  from public.analytics_events where event_type = 'resume_download')
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day, 'visitors', coalesce(x.v, 0), 'pageviews', coalesce(x.p, 0)) order by g.day)
      from (select generate_series((date_trunc('day', now() at time zone tz) - make_interval(days => d - 1))::date,
                                   (now() at time zone tz)::date, interval '1 day')::date as day) g
      left join (
        select (created_at at time zone tz)::date as day, count(distinct session_id) as v, count(*) as p
        from public.analytics_events where event_type = 'page_view' and created_at >= since group by 1
      ) x on x.day = g.day), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(r) from (
      select path, count(*) as views, count(distinct session_id) as visitors
      from public.analytics_events where event_type = 'page_view' and created_at >= since
      group by path order by views desc limit 10) r), '[]'::jsonb),
    'referrers', coalesce((select jsonb_agg(r) from (
      select coalesce(nullif(referrer, ''), 'Direct / none') as name, count(distinct session_id) as visitors
      from public.analytics_events where event_type = 'page_view' and created_at >= since
      group by 1 order by visitors desc limit 10) r), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(r) from (
      select coalesce(device, 'unknown') as name, count(distinct session_id) as visitors
      from public.analytics_events where event_type = 'page_view' and created_at >= since
      group by 1 order by visitors desc) r), '[]'::jsonb),
    'browsers', coalesce((select jsonb_agg(r) from (
      select coalesce(browser, 'unknown') as name, count(distinct session_id) as visitors
      from public.analytics_events where event_type = 'page_view' and created_at >= since
      group by 1 order by visitors desc limit 8) r), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(r) from (
      select coalesce(country, '??') as name, count(distinct session_id) as visitors
      from public.analytics_events where event_type = 'page_view' and created_at >= since
      group by 1 order by visitors desc limit 10) r), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(r) from (
      select item_slug as slug, count(*) as views
      from public.analytics_events where event_type = 'project_view' and item_slug is not null and created_at >= since
      group by 1 order by views desc limit 8) r), '[]'::jsonb)
  ) into out;
  return out;
end $$;
revoke all on function public.live_visitors()          from public, anon;
revoke all on function public.analytics_summary(integer, text) from public, anon;
grant execute on function public.live_visitors()          to authenticated;
grant execute on function public.analytics_summary(integer, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Realtime (live visitors + inbox badge). RLS still applies to every realtime event.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.analytics_events; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.contact_messages; exception when duplicate_object then null; end;
  end if;
end $$;
