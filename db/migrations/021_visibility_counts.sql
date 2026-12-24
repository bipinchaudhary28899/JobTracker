-- How often people find the student on LinkedIn and Naukri: counts those sites show only to the student,
-- such as profile viewers, copied in about once a week. One row per count per day, so entering a day
-- again corrects it. `metric` is a key from src/lib/visibility.ts. The database checks only its shape,
-- so following one more count needs no migration. Shown on Analytics, in the platform's card.

create table visibility_counts (
  user_id     uuid not null default app_user_id() references users(id) on delete cascade,
  metric      text not null check (metric ~ '^[a-z]+(_[a-z]+)+$' and length(metric) <= 60),
  day         date not null,
  value       integer not null check (value between 0 and 100000000),
  updated_at  timestamptz not null default now(),
  primary key (user_id, metric, day)
);

alter table visibility_counts enable row level security;
alter table visibility_counts force  row level security;
create policy tenant_isolation on visibility_counts
  using (user_id = app_user_id()) with check (user_id = app_user_id());

grant select, insert, update, delete on visibility_counts to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on visibility_counts from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on visibility_counts from authenticated;
  end if;
end $$;
