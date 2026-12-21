-- Run once in Supabase -> SQL Editor (safe to run again). Adds "own project / client project" to projects.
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
