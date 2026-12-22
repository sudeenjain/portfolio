-- Run once in Supabase -> SQL Editor of project uvupqgbytsyaxtedlmto (safe to run again).
-- Safety check: stops with a clear message if this is not the project your site uses.
do $$
begin
  if to_regclass('public.site_settings') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'projects' and column_name = 'slug') then
    raise exception 'Wrong Supabase project (or supabase/schema.sql was never run here). Open the project whose URL starts with uvupqgbytsyaxtedlmto and run this file there.';
  end if;
end $$;

alter table public.projects
  add column if not exists project_type text not null default 'own';

alter table public.projects drop constraint if exists projects_project_type_check;
alter table public.projects add constraint projects_project_type_check check (project_type in ('own', 'client'));

-- your client websites; everything else stays "own". Change any of them later in Admin -> Projects.
update public.projects set project_type = 'client'
where slug in ('abhimo-technologies', 'realindua', 'perks-properties', 'all-in-one-technology-caltronics', 'mahalaxmi-industrial-association', 'chinmaya-school-mangalore', 'kushal-industries-association');

-- The site orders every list newest first by its date. A project with no project_date is placed by the day it was added, so set the real dates.
-- List them so you know which dates to fill in (Admin -> Projects -> Edit -> Project date):
select title, status, project_type, project_date from public.projects where project_date is null order by sort_order;

-- Also fixes the Home meta description in the live database (SEO check: 70-160 characters).
update public.site_settings set value = 'Portfolio of Sudeen Jain H R, an AI/ML engineering student: machine learning and Python projects, cloud computing, internships, certificates and badges.' where key = 'seo_description';
