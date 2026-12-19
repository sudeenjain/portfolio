-- =====================================================================
-- Storage: one public bucket "portfolio". Everyone may READ, only the admin may WRITE.
-- Run after schema.sql (it needs public.is_admin()).
-- Do NOT run "alter table storage.objects enable row level security": it is already on and
-- the SQL editor is not the table owner.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolio', 'portfolio', true, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "portfolio public read"  on storage.objects;
drop policy if exists "portfolio admin insert" on storage.objects;
drop policy if exists "portfolio admin update" on storage.objects;
drop policy if exists "portfolio admin delete" on storage.objects;

create policy "portfolio public read"  on storage.objects for select to public
  using (bucket_id = 'portfolio');

create policy "portfolio admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolio' and (select public.is_admin()));

create policy "portfolio admin update" on storage.objects for update to authenticated
  using      (bucket_id = 'portfolio' and (select public.is_admin()))
  with check (bucket_id = 'portfolio' and (select public.is_admin()));

create policy "portfolio admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'portfolio' and (select public.is_admin()));
