-- =====================================================================
-- STEP 0 (only if you are re-using the SUPABASE PROJECT of the old portfolio)
-- Skip this file for a brand-new Supabase project.
--
-- The old schema used  "FOR ALL TO authenticated USING (TRUE)"  policies, i.e. ANY signed-in
-- Supabase user was an admin. This script neutralises the old tables WITHOUT deleting your data:
--   * drops every policy on them and revokes all API privileges (RLS stays on => API access = none)
--   * renames them to legacy_<name> so the new schema can reuse the names
-- After you have checked that the new site has everything, drop the legacy_* tables yourself.
-- Run it once. It is safe to run again (it skips tables that are already renamed).
-- =====================================================================
do $$
declare
  t text;
  p record;
begin
  foreach t in array array['skills','certificates','badges','internships','projects','achievements','documents','site_settings']
  loop
    if to_regclass('public.' || t) is not null and to_regclass('public.legacy_' || t) is null then
      for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
        execute format('drop policy %I on public.%I', p.policyname, t);
      end loop;
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on public.%I from anon, authenticated', t);
      execute format('alter table public.%I rename to %I', t, 'legacy_' || t);
    end if;
    if exists (
      select 1 from pg_constraint c
      join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
      where n.nspname = 'public' and r.relname = 'legacy_' || t and c.conname = t || '_pkey'
    ) then
      execute format('alter table public.%I rename constraint %I to %I', 'legacy_' || t, t || '_pkey', 'legacy_' || t || '_pkey');
    end if;
  end loop;
end $$;

-- Old storage policies (they allowed ANY authenticated user to write to the old buckets).
drop policy if exists "Public Read Access for Portfolio Assets"   on storage.objects;
drop policy if exists "Admin Upload Access for Portfolio Assets"  on storage.objects;
drop policy if exists "Admin Update Access for Portfolio Assets"  on storage.objects;
drop policy if exists "Admin Delete Access for Portfolio Assets"  on storage.objects;

-- Old buckets stay as they are (objects are not touched). Make sure none of them contains
-- private documents (the old seed referenced Aadhaar / PAN / bank statements under "docs/").
-- Review them in Dashboard -> Storage and delete what you do not need.
