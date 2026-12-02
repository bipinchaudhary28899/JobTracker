-- Product-company watchlist and company-specific resumes.
--
-- 1. portals gain a job-board feed (ats + ats_slug) so JobTracker can check a company's own
--    careers board for new roles, plus is_product / priority / company_group for the target list.
-- 2. openings: roles found on those boards. One row per posting URL per student; the student
--    saves, applies or dismisses each one.
-- 3. resume_versions gain company / role / Overleaf link; the files themselves (PDF and LaTeX
--    source) live in resume_files so listing resumes never drags the PDFs along.

alter table portals
  add column ats             text check (ats in ('greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workday', 'amazon', 'atlassian', 'eightfold')),
  add column ats_slug        text check (char_length(ats_slug) <= 200),
  add column is_product      boolean not null default false,
  add column priority        smallint check (priority between 1 and 9),
  add column company_group   text check (char_length(company_group) <= 60),
  add column last_checked_at timestamptz;

create table openings (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default app_user_id() references users(id) on delete cascade,
  portal_id       uuid references portals(id) on delete cascade,
  company         text not null check (char_length(company) <= 200),
  title           text not null check (char_length(title) <= 300),
  location        text check (char_length(location) <= 300),
  url             text not null check (char_length(url) <= 2000),
  posted_at       timestamptz,
  first_seen_at   timestamptz not null default now(),
  status          text not null default 'new' check (status in ('new', 'saved', 'applied', 'dismissed')),
  application_id  uuid references applications(id) on delete set null,
  unique (user_id, url)
);
create index openings_user_idx on openings(user_id, status, first_seen_at desc);

alter table openings enable row level security;
alter table openings force  row level security;
create policy tenant_isolation on openings
  using (user_id = app_user_id()) with check (user_id = app_user_id());
grant select, insert, update, delete on openings to careerquest_app;

alter table resume_versions
  add column company      text check (char_length(company) <= 200),
  add column role         text check (char_length(role) <= 200),
  add column overleaf_url text check (char_length(overleaf_url) <= 500),
  add column pdf_size     int check (pdf_size >= 0),
  add column has_tex      boolean not null default false,
  add column updated_at   timestamptz not null default now();

create table resume_files (
  resume_version_id uuid primary key references resume_versions(id) on delete cascade,
  user_id           uuid not null default app_user_id() references users(id) on delete cascade,
  pdf               bytea check (octet_length(pdf) <= 5242880),
  tex_source        text check (char_length(tex_source) <= 300000),
  updated_at        timestamptz not null default now()
);
alter table resume_files enable row level security;
alter table resume_files force  row level security;
create policy tenant_isolation on resume_files
  using (user_id = app_user_id()) with check (user_id = app_user_id());
grant select, insert, update, delete on resume_files to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on openings, resume_files from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on openings, resume_files from authenticated;
  end if;
end $$;
