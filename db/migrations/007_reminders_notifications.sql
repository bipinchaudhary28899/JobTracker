-- Phase 3: reminder settings per student, and read / dismiss / snooze state for
-- reminders. Reminders themselves are computed on the fly from applications,
-- interview rounds and activities (no cron); only what the student did with
-- each one is stored, under a deterministic key such as follow_up:<app id>:<date>.

alter table users
  add column remind_follow_ups      boolean not null default true,
  add column remind_interviews      boolean not null default true,
  add column remind_assessments     boolean not null default true,
  add column remind_no_response     boolean not null default true,
  add column no_response_days       int     not null default 14 check (no_response_days between 1 and 180),
  add column remind_daily_goal      boolean not null default true,
  add column daily_goal             int     not null default 3 check (daily_goal between 1 and 100),
  add column daily_reminder_time    text    not null default '19:00'
                                    check (daily_reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- When an application becomes "applied" without a follow-up date, follow up this many days later (0 = off).
  add column default_follow_up_days int     not null default 7 check (default_follow_up_days between 0 and 90);

create table notification_states (
  user_id        uuid not null default app_user_id() references users(id) on delete cascade,
  key            text not null check (length(key) between 1 and 200),
  read_at        timestamptz,
  dismissed_at   timestamptz,
  snoozed_until  timestamptz,
  updated_at     timestamptz not null default now(),
  primary key (user_id, key)
);

alter table notification_states enable row level security;
alter table notification_states force  row level security;
create policy tenant_isolation on notification_states
  using (user_id = app_user_id()) with check (user_id = app_user_id());

grant select, insert, update, delete on notification_states to careerquest_app;
