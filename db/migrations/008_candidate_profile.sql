-- Candidate profile: what a student tells employers, kept in one place so the facts
-- application forms keep asking for (experience, CTC, notice period, links, stock
-- answers) are one copy away. One row per student; absent until they first save.

create table candidate_profiles (
  user_id              uuid primary key default app_user_id() references users(id) on delete cascade,
  headline             text check (char_length(headline) <= 160),
  current_title        text check (char_length(current_title) <= 120),
  current_company      text check (char_length(current_company) <= 120),
  experience_years     numeric(4,1) check (experience_years between 0 and 60),
  current_ctc_lpa      numeric(6,2) check (current_ctc_lpa between 0 and 1000),
  expected_ctc_lpa     numeric(6,2) check (expected_ctc_lpa between 0 and 1000),
  notice_days          int check (notice_days between 0 and 365),
  location             text check (char_length(location) <= 120),
  preferred_locations  text[] not null default '{}',
  work_modes           text[] not null default '{}'
                       check (work_modes <@ array['Remote','Hybrid','On-site']::text[]),
  search_status        text not null default 'active'
                       check (search_status in ('active','open','not_looking')),
  skills               text[] not null default '{}',
  about                text check (char_length(about) <= 3000),
  linkedin_url         text,
  github_url           text,
  portfolio_url        text,
  resume_url           text,
  -- Stock answers for application forms: [{ "q": "...", "a": "..." }, ...]
  answers              jsonb not null default '[]'::jsonb check (jsonb_typeof(answers) = 'array'),
  updated_at           timestamptz not null default now()
);

alter table candidate_profiles enable row level security;
alter table candidate_profiles force  row level security;
create policy tenant_isolation on candidate_profiles
  using (user_id = app_user_id()) with check (user_id = app_user_id());

grant select, insert, update, delete on candidate_profiles to careerquest_app;

-- Hosted on Supabase, the public schema is also exposed through its REST API to the
-- anon / authenticated roles. Keep this table off it (no-op where those roles don't exist).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on candidate_profiles from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on candidate_profiles from authenticated;
  end if;
end $$;
