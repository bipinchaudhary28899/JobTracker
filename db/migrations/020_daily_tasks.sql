-- Daily tasks: a student's own checklist of habits for the search (comment on 5 HR posts, send
-- 20 connection invites, post once a week) and how much of each got done on each day.
-- A task is daily, weekly (progress counts over the Monday to Sunday week) or once (a one-off
-- to-do that drops off the list once done). Shown on the Tasks screen.

create table daily_tasks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default app_user_id() references users(id) on delete cascade,
  title       text not null check (length(trim(title)) between 1 and 120),
  details     text check (length(details) <= 1000),
  target      integer not null default 1 check (target between 1 and 200),
  unit        text check (length(unit) <= 40),
  cadence     text not null default 'daily' check (cadence in ('daily', 'weekly', 'once')),
  position    integer not null default 0,
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index daily_tasks_user_idx on daily_tasks(user_id, archived, position);

-- One row per task per day: how many done that day (a 0/1 task stores 0 or 1) and an optional note.
create table daily_task_logs (
  task_id     uuid not null references daily_tasks(id) on delete cascade,
  user_id     uuid not null default app_user_id() references users(id) on delete cascade,
  day         date not null,
  done_count  integer not null default 0 check (done_count between 0 and 1000),
  note        text check (length(note) <= 2000),
  updated_at  timestamptz not null default now(),
  primary key (task_id, day)
);
create index daily_task_logs_user_day_idx on daily_task_logs(user_id, day desc);

alter table daily_tasks enable row level security;
alter table daily_tasks force  row level security;
create policy tenant_isolation on daily_tasks
  using (user_id = app_user_id()) with check (user_id = app_user_id());

alter table daily_task_logs enable row level security;
alter table daily_task_logs force  row level security;
create policy tenant_isolation on daily_task_logs
  using (user_id = app_user_id()) with check (user_id = app_user_id());

create or replace function touch_daily_task() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger daily_tasks_touch before update on daily_tasks
  for each row execute function touch_daily_task();

create or replace function assert_daily_task_log_same_tenant() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from daily_tasks t where t.id = new.task_id and t.user_id = new.user_id) then
    raise exception 'task does not belong to this user';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger daily_task_logs_same_tenant before insert or update on daily_task_logs
  for each row execute function assert_daily_task_log_same_tenant();

grant select, insert, update, delete on daily_tasks, daily_task_logs to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on daily_tasks, daily_task_logs from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on daily_tasks, daily_task_logs from authenticated;
  end if;
end $$;
