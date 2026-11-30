-- CareerQuest schema: multi-tenant, every tenant row is isolated with
-- Postgres row-level security keyed on the per-transaction setting app.user_id.

create extension if not exists pgcrypto;

-- The signed-in student for the current transaction (NULL when unset).
create or replace function app_user_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

-- ---------------------------------------------------------------- users
create table users (
  id                       uuid primary key default gen_random_uuid(),
  email                    text not null unique check (email = lower(email)),
  name                     text not null,
  password_hash            text,
  google_sub               text unique,
  avatar_url               text,
  timezone                 text not null default 'Asia/Kolkata',
  weekly_activity_goal     int  not null default 25 check (weekly_activity_goal > 0),
  monthly_activity_goal    int  not null default 100 check (monthly_activity_goal > 0),
  weekly_application_goal  int  not null default 20 check (weekly_application_goal > 0),
  counted_activity_types   text[] not null default array[
    'explored_portal','searched_jobs','saved_job','applied','followed_up',
    'recruiter_outreach','assessment','interview','interview_prep','resume_update'
  ],
  created_at               timestamptz not null default now()
);

-- ---------------------------------------------------------------- portals
create table portals (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default app_user_id() references users(id) on delete cascade,
  name             text not null,
  url              text,
  category         text not null default 'Job Board'
                   check (category in ('Job Board','Company Careers','Startup','Remote','Community','Other')),
  first_explored   date,
  last_visited     date,
  visits           int not null default 0 check (visits >= 0),
  jobs_discovered  int not null default 0 check (jobs_discovered >= 0),
  is_favorite      boolean not null default false,
  is_preset        boolean not null default false,
  notes            text,
  created_at       timestamptz not null default now(),
  unique (user_id, name)
);
create index portals_user_idx on portals(user_id);

-- ---------------------------------------------------------------- resume versions
create table resume_versions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default app_user_id() references users(id) on delete cascade,
  name        text not null,
  focus       text,
  created_at  timestamptz not null default now(),
  unique (user_id, name)
);

-- ---------------------------------------------------------------- applications
create table applications (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default app_user_id() references users(id) on delete cascade,
  portal_id           uuid references portals(id) on delete set null,
  resume_version_id   uuid references resume_versions(id) on delete set null,
  company             text not null,
  title               text not null,
  role_category       text,
  job_level           text check (job_level in ('Intern','Junior','Mid-level','Senior','Lead')),
  description         text,
  job_url             text,
  company_website     text,
  location            text,
  work_mode           text check (work_mode in ('Remote','Hybrid','On-site')),
  employment_type     text check (employment_type in ('Full-time','Contract','Internship','Part-time')),
  experience_min      numeric(4,1),
  experience_max      numeric(4,1),
  salary_min_lpa      numeric(6,2),
  salary_max_lpa      numeric(6,2),
  tech_stack          text[] not null default '{}',
  date_applied        date,
  status              text not null default 'applied' check (status in (
                        'interested','saved','applied','resume_viewed','recruiter_contacted',
                        'online_assessment','interview_scheduled','interview_completed',
                        'offer','rejected','withdrawn','no_response')),
  status_updated_at   timestamptz not null default now(),
  recruiter_name      text,
  recruiter_email     text,
  recruiter_linkedin  text,
  notes               text,
  next_follow_up      date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (salary_max_lpa is null or salary_min_lpa is null or salary_max_lpa >= salary_min_lpa)
);
create index applications_user_idx   on applications(user_id);
create index applications_status_idx on applications(user_id, status);
create index applications_date_idx   on applications(user_id, date_applied);

-- ---------------------------------------------------------------- activities (feed the heatmap)
create table activities (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default app_user_id() references users(id) on delete cascade,
  type              text not null check (type in (
                      'explored_portal','searched_jobs','saved_job','applied','followed_up',
                      'recruiter_outreach','assessment','interview','interview_prep','resume_update')),
  title             text not null,
  quantity          int not null default 1 check (quantity between 1 and 500),
  duration_minutes  int check (duration_minutes is null or duration_minutes between 1 and 1440),
  occurred_at       timestamptz not null default now(),
  application_id    uuid references applications(id) on delete cascade,
  portal_id         uuid references portals(id) on delete set null,
  is_auto           boolean not null default false,
  created_at        timestamptz not null default now()
);
create index activities_user_time_idx on activities(user_id, occurred_at);

-- ---------------------------------------------------------------- row-level security
alter table users            enable row level security;
alter table users            force  row level security;
alter table portals          enable row level security;
alter table portals          force  row level security;
alter table resume_versions  enable row level security;
alter table resume_versions  force  row level security;
alter table applications     enable row level security;
alter table applications     force  row level security;
alter table activities       enable row level security;
alter table activities       force  row level security;

create policy users_self on users
  using (id = app_user_id()) with check (id = app_user_id());
create policy tenant_isolation on portals
  using (user_id = app_user_id()) with check (user_id = app_user_id());
create policy tenant_isolation on resume_versions
  using (user_id = app_user_id()) with check (user_id = app_user_id());
create policy tenant_isolation on applications
  using (user_id = app_user_id()) with check (user_id = app_user_id());
create policy tenant_isolation on activities
  using (user_id = app_user_id()) with check (user_id = app_user_id());

-- References to another tenant's portal / resume would pass the FK check, so
-- block them explicitly.
create or replace function assert_same_tenant() returns trigger
language plpgsql as $$
begin
  if new.portal_id is not null and not exists
     (select 1 from portals p where p.id = new.portal_id and p.user_id = new.user_id) then
    raise exception 'portal does not belong to this user';
  end if;
  if tg_table_name = 'applications' and new.resume_version_id is not null and not exists
     (select 1 from resume_versions r where r.id = new.resume_version_id and r.user_id = new.user_id) then
    raise exception 'resume version does not belong to this user';
  end if;
  if tg_table_name = 'activities' and new.application_id is not null and not exists
     (select 1 from applications a where a.id = new.application_id and a.user_id = new.user_id) then
    raise exception 'application does not belong to this user';
  end if;
  return new;
end $$;

create trigger applications_same_tenant before insert or update on applications
  for each row execute function assert_same_tenant();
create trigger activities_same_tenant before insert or update on activities
  for each row execute function assert_same_tenant();

create or replace function touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.status_updated_at := now();
  end if;
  return new;
end $$;
create trigger applications_touch before update on applications
  for each row execute function touch_updated_at();

-- ---------------------------------------------------------------- default portals for every new student
create or replace function seed_default_portals(p_user uuid) returns void
language sql security definer set search_path = public as $$
  insert into portals (user_id, name, url, category, is_preset) values
    (p_user,'LinkedIn Jobs','https://www.linkedin.com/jobs/','Job Board',true),
    (p_user,'Naukri','https://www.naukri.com/','Job Board',true),
    (p_user,'Instahyre','https://www.instahyre.com/','Job Board',true),
    (p_user,'Cutshort','https://cutshort.io/','Job Board',true),
    (p_user,'Hirist','https://www.hirist.tech/','Job Board',true),
    (p_user,'Wellfound','https://wellfound.com/jobs','Startup',true),
    (p_user,'Foundit','https://www.foundit.in/','Job Board',true),
    (p_user,'Indeed','https://in.indeed.com/','Job Board',true),
    (p_user,'Glassdoor','https://www.glassdoor.co.in/Job/','Job Board',true),
    (p_user,'Hasjob','https://hasjob.co/','Community',true),
    (p_user,'Google Careers','https://www.google.com/about/careers/applications/jobs/results','Company Careers',true),
    (p_user,'Microsoft Careers','https://jobs.careers.microsoft.com/','Company Careers',true),
    (p_user,'Amazon Jobs','https://www.amazon.jobs/','Company Careers',true),
    (p_user,'Meta Careers','https://www.metacareers.com/jobs','Company Careers',true),
    (p_user,'Apple Careers','https://jobs.apple.com/','Company Careers',true),
    (p_user,'Netflix Jobs','https://explore.jobs.netflix.net/careers','Company Careers',true),
    (p_user,'Adobe Careers','https://careers.adobe.com/','Company Careers',true),
    (p_user,'Salesforce Careers','https://careers.salesforce.com/','Company Careers',true),
    (p_user,'Oracle Careers','https://careers.oracle.com/','Company Careers',true),
    (p_user,'SAP Careers','https://jobs.sap.com/','Company Careers',true),
    (p_user,'Atlassian Careers','https://www.atlassian.com/company/careers/all-jobs','Company Careers',true),
    (p_user,'Uber Careers','https://www.uber.com/us/en/careers/','Company Careers',true),
    (p_user,'Stripe Careers','https://stripe.com/jobs/search','Company Careers',true),
    (p_user,'NVIDIA Careers','https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite','Company Careers',true),
    (p_user,'GitHub Careers','https://www.github.careers/careers-home','Company Careers',true),
    (p_user,'Cloudflare Careers','https://www.cloudflare.com/careers/jobs/','Company Careers',true),
    (p_user,'YC Work at a Startup','https://www.workatastartup.com/','Startup',true),
    (p_user,'HN Who is Hiring','https://news.ycombinator.com/submitted?id=whoishiring','Community',true),
    (p_user,'Remote OK','https://remoteok.com/','Remote',true),
    (p_user,'We Work Remotely','https://weworkremotely.com/','Remote',true)
  on conflict (user_id, name) do nothing;
  insert into resume_versions (user_id, name, focus) values
    (p_user,'Full-stack resume','Full Stack'),
    (p_user,'Backend-focused resume','Backend')
  on conflict (user_id, name) do nothing;
$$;

-- ---------------------------------------------------------------- auth entry points
-- Sign-in happens before a tenant is known, so these run as the owner and
-- expose only what authentication needs.
create or replace function auth_find_user_by_email(p_email text)
returns table (id uuid, name text, password_hash text)
language sql stable security definer set search_path = public as $$
  select u.id, u.name, u.password_hash from users u where u.email = lower(trim(p_email))
$$;

create or replace function auth_create_user(p_email text, p_name text, p_password_hash text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into users (email, name, password_hash)
  values (lower(trim(p_email)), trim(p_name), p_password_hash)
  returning id into v_id;
  perform seed_default_portals(v_id);
  return v_id;
end $$;

create or replace function auth_upsert_google_user(p_email text, p_name text, p_sub text, p_avatar text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from users where google_sub = p_sub;
  if v_id is null then
    select id into v_id from users where email = lower(trim(p_email));
    if v_id is not null then
      update users set google_sub = p_sub, avatar_url = coalesce(avatar_url, p_avatar) where id = v_id;
    else
      insert into users (email, name, google_sub, avatar_url)
      values (lower(trim(p_email)), p_name, p_sub, p_avatar) returning id into v_id;
      perform seed_default_portals(v_id);
    end if;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------- privileges for the app role
revoke all on all tables in schema public from public;
revoke execute on function seed_default_portals(uuid) from public;
grant usage on schema public to careerquest_app;
grant select, insert, update, delete on users, portals, resume_versions, applications, activities to careerquest_app;
revoke insert, delete on users from careerquest_app;  -- users are created only via auth_* functions
grant execute on function app_user_id(), auth_find_user_by_email(text),
  auth_create_user(text, text, text), auth_upsert_google_user(text, text, text, text) to careerquest_app;
