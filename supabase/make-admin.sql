-- =====================================================================
-- Run ONCE, after you created the admin user in Dashboard -> Authentication -> Users.
-- Promotes that user to admin. Change the e-mail only if you used a different one.
-- Contains no password: the password lives only in Supabase Auth (hashed).
-- =====================================================================
insert into public.admin_users (user_id, email)
select id, email from auth.users
where lower(email) = lower('sudinhr1@gmail.com')
on conflict (user_id) do nothing;

-- Must return exactly one row:
select user_id, email, created_at from public.admin_users;
