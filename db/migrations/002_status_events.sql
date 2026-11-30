-- Status history, so metrics count applications that ever reached a stage
-- (an interview that later ended in rejection still counts as an interview).

create table status_events (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default app_user_id() references users(id) on delete cascade,
  application_id  uuid not null references applications(id) on delete cascade,
  from_status     text,
  to_status       text not null,
  changed_at      timestamptz not null default now()
);
create index status_events_app_idx  on status_events(application_id);
create index status_events_user_idx on status_events(user_id, changed_at);

alter table status_events enable row level security;
alter table status_events force  row level security;
create policy tenant_isolation on status_events
  using (user_id = app_user_id()) with check (user_id = app_user_id());

create or replace function log_status_event() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into status_events (user_id, application_id, from_status, to_status, changed_at)
    values (new.user_id, new.id, case when tg_op = 'UPDATE' then old.status end, new.status, now());
  end if;
  return new;
end $$;

create trigger applications_status_log after insert or update of status on applications
  for each row execute function log_status_event();

grant select, insert, delete on status_events to careerquest_app;
