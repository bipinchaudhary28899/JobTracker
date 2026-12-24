-- Application experiments: apply one way for some jobs and another way for others, then compare
-- callbacks. An experiment has two to four groups (arms) and an application is in at most one group,
-- kept in its own table so nothing changes on applications. Shown on the Analytics page.

create table experiments (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default app_user_id() references users(id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 120),
  -- How many applications each group should reach before the result is trusted.
  target      integer not null default 50 check (target between 10 and 1000),
  status      text not null default 'running' check (status in ('running', 'ended')),
  started_on  date not null default current_date,
  ended_on    date,
  -- What the student took from it, in their own words.
  conclusion  text check (length(conclusion) <= 1000),
  created_at  timestamptz not null default now()
);
create index experiments_user_idx on experiments(user_id, created_at desc);

create table experiment_arms (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default app_user_id() references users(id) on delete cascade,
  experiment_id  uuid not null references experiments(id) on delete cascade,
  label          text not null check (length(trim(label)) between 1 and 80),
  details        text check (length(details) <= 300),
  position       integer not null default 0
);
create index experiment_arms_experiment_idx on experiment_arms(experiment_id, position);
create index experiment_arms_user_idx on experiment_arms(user_id);

create table experiment_applications (
  application_id  uuid primary key references applications(id) on delete cascade,
  user_id         uuid not null default app_user_id() references users(id) on delete cascade,
  arm_id          uuid not null references experiment_arms(id) on delete cascade,
  assigned_at     timestamptz not null default now()
);
create index experiment_applications_arm_idx on experiment_applications(arm_id);
create index experiment_applications_user_idx on experiment_applications(user_id);

alter table experiments enable row level security;
alter table experiments force  row level security;
create policy tenant_isolation on experiments
  using (user_id = app_user_id()) with check (user_id = app_user_id());

alter table experiment_arms enable row level security;
alter table experiment_arms force  row level security;
create policy tenant_isolation on experiment_arms
  using (user_id = app_user_id()) with check (user_id = app_user_id());

alter table experiment_applications enable row level security;
alter table experiment_applications force  row level security;
create policy tenant_isolation on experiment_applications
  using (user_id = app_user_id()) with check (user_id = app_user_id());

create or replace function assert_experiment_arm_same_tenant() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from experiments e where e.id = new.experiment_id and e.user_id = new.user_id) then
    raise exception 'experiment does not belong to this user';
  end if;
  return new;
end $$;
create trigger experiment_arms_same_tenant before insert or update on experiment_arms
  for each row execute function assert_experiment_arm_same_tenant();

create or replace function assert_experiment_application_same_tenant() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from experiment_arms x where x.id = new.arm_id and x.user_id = new.user_id) then
    raise exception 'experiment group does not belong to this user';
  end if;
  if not exists (select 1 from applications a where a.id = new.application_id and a.user_id = new.user_id) then
    raise exception 'application does not belong to this user';
  end if;
  return new;
end $$;
create trigger experiment_applications_same_tenant before insert or update on experiment_applications
  for each row execute function assert_experiment_application_same_tenant();

grant select, insert, update, delete on experiments, experiment_arms, experiment_applications to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on experiments, experiment_arms, experiment_applications from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on experiments, experiment_arms, experiment_applications from authenticated;
  end if;
end $$;
