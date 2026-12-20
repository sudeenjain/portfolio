-- =====================================================================
-- Private document vault (admin app -> "Private docs").
-- Run AFTER schema.sql and storage-policies.sql. Safe to re-run.
--
--  * Table  public.private_docs : names/notes/metadata. Readable and writable ONLY by the admin.
--  * Bucket "vault"             : PRIVATE (public = false). No public URLs exist. Only the admin can
--                                 list, download, upload, replace or delete objects.
--  * Anonymous visitors and signed-in non-admins get nothing: no grants, no policies.
-- =====================================================================

create table if not exists public.private_docs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  category    text not null default 'Other' check (char_length(category) between 1 and 40),
  notes       text not null default '' check (char_length(notes) <= 2000),
  file_path   text not null unique check (file_path ~ '^[A-Za-z0-9._/-]{3,200}$'),
  file_name   text not null default '' check (char_length(file_name) <= 200),
  mime_type   text not null default '' check (char_length(mime_type) <= 120),
  size_bytes  bigint not null default 0 check (size_bytes between 0 and 26214400),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists private_docs_created_idx on public.private_docs (created_at desc);

drop trigger if exists private_docs_updated on public.private_docs;
create trigger private_docs_updated before update on public.private_docs
  for each row execute function public.set_updated_at();

alter table public.private_docs enable row level security;
revoke all on public.private_docs from anon, authenticated;
grant select, insert, update, delete on public.private_docs to authenticated;
drop policy if exists "admin all" on public.private_docs;
create policy "admin all" on public.private_docs for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- Private storage bucket (25 MB per file)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vault', 'vault', false, 26214400, array[
  'application/pdf',
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
  'text/plain', 'text/csv',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "vault admin select" on storage.objects;
drop policy if exists "vault admin insert" on storage.objects;
drop policy if exists "vault admin update" on storage.objects;
drop policy if exists "vault admin delete" on storage.objects;

create policy "vault admin select" on storage.objects for select to authenticated
  using (bucket_id = 'vault' and (select public.is_admin()));
create policy "vault admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'vault' and (select public.is_admin()));
create policy "vault admin update" on storage.objects for update to authenticated
  using      (bucket_id = 'vault' and (select public.is_admin()))
  with check (bucket_id = 'vault' and (select public.is_admin()));
create policy "vault admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'vault' and (select public.is_admin()));
