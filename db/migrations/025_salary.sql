-- Salary: what was asked and offered for each application, in order (the negotiation), and what
-- the market pays according to sources the student looked up. Current and expected CTC stay in
-- candidate_profiles (008), and posted pay stays on applications. All amounts are LPA.

create table salary_talks (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default app_user_id() references users(id) on delete cascade,
  application_id  uuid not null references applications(id) on delete cascade,
  kind            text not null check (kind in ('asked', 'offered', 'accepted', 'declined', 'note')),
  day             date not null,
  -- Total CTC a year, the fixed part of it, and a one-time joining bonus paid on top of it.
  ctc_lpa         numeric(6,2) check (ctc_lpa > 0 and ctc_lpa <= 1000),
  fixed_lpa       numeric(6,2) check (fixed_lpa > 0 and fixed_lpa <= ctc_lpa),
  joining_lpa     numeric(6,2) check (joining_lpa >= 0 and joining_lpa <= 1000),
  note            text check (length(note) <= 2000),
  created_at      timestamptz not null default now(),
  check (kind not in ('asked', 'offered') or ctc_lpa is not null),
  check (fixed_lpa is null or ctc_lpa is not null),
  check (kind <> 'note' or note is not null)
);
create index salary_talks_app_idx  on salary_talks(application_id);
create index salary_talks_user_idx on salary_talks(user_id, day);

create table salary_benchmarks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default app_user_id() references users(id) on delete cascade,
  role          text not null check (length(trim(role)) between 1 and 120),
  company       text check (length(company) <= 120),
  location      text check (length(location) <= 120),
  experience    text check (length(experience) <= 40),
  low_lpa       numeric(6,2) check (low_lpa > 0 and low_lpa <= 1000),
  typical_lpa   numeric(6,2) check (typical_lpa > 0 and typical_lpa <= 1000),
  high_lpa      numeric(6,2) check (high_lpa > 0 and high_lpa <= 1000),
  source        text not null check (length(trim(source)) between 1 and 120),
  source_url    text check (length(source_url) <= 2000),
  checked_on    date not null,
  created_at    timestamptz not null default now(),
  check (coalesce(low_lpa, typical_lpa, high_lpa) is not null),
  check (low_lpa <= typical_lpa),
  check (typical_lpa <= high_lpa),
  check (low_lpa <= high_lpa)
);
create index salary_benchmarks_user_idx on salary_benchmarks(user_id);

alter table salary_talks enable row level security;
alter table salary_talks force  row level security;
create policy tenant_isolation on salary_talks
  using (user_id = app_user_id()) with check (user_id = app_user_id());

alter table salary_benchmarks enable row level security;
alter table salary_benchmarks force  row level security;
create policy tenant_isolation on salary_benchmarks
  using (user_id = app_user_id()) with check (user_id = app_user_id());

create or replace function assert_salary_talk_same_tenant() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from applications a where a.id = new.application_id and a.user_id = new.user_id) then
    raise exception 'application does not belong to this user';
  end if;
  return new;
end $$;
create trigger salary_talks_same_tenant before insert or update on salary_talks
  for each row execute function assert_salary_talk_same_tenant();

grant select, insert, update, delete on salary_talks, salary_benchmarks to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on salary_talks, salary_benchmarks from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on salary_talks, salary_benchmarks from authenticated;
  end if;
end $$;
