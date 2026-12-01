-- Phase 2: interview rounds per application, engineering weekly goals,
-- and profile-update activities.

create table interview_rounds (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default app_user_id() references users(id) on delete cascade,
  application_id     uuid not null references applications(id) on delete cascade,
  round_type         text not null check (round_type in (
                       'recruiter_screen','online_assessment','dsa','machine_coding','lld','hld',
                       'technical','hiring_manager','hr')),
  title              text,
  scheduled_at       timestamptz,
  outcome            text not null default 'scheduled'
                     check (outcome in ('scheduled','completed','passed','failed','cancelled')),
  difficulty         int check (difficulty between 1 and 5),
  topics             text[] not null default '{}',
  questions          text,
  performance_notes  text,
  feedback           text,
  next_steps         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index interview_rounds_app_idx  on interview_rounds(application_id);
create index interview_rounds_user_idx on interview_rounds(user_id, scheduled_at);

alter table interview_rounds enable row level security;
alter table interview_rounds force  row level security;
create policy tenant_isolation on interview_rounds
  using (user_id = app_user_id()) with check (user_id = app_user_id());

create or replace function assert_round_same_tenant() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from applications a where a.id = new.application_id and a.user_id = new.user_id) then
    raise exception 'application does not belong to this user';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger interview_rounds_same_tenant before insert or update on interview_rounds
  for each row execute function assert_round_same_tenant();

grant select, insert, update, delete on interview_rounds to careerquest_app;

-- Engineering weekly targets
alter table users
  add column weekly_portal_goal      int not null default 5 check (weekly_portal_goal > 0),
  add column weekly_recruiter_goal   int not null default 5 check (weekly_recruiter_goal > 0),
  add column weekly_assessment_goal  int not null default 2 check (weekly_assessment_goal > 0),
  add column weekly_prep_goal        int not null default 3 check (weekly_prep_goal > 0);

-- New activity type: LinkedIn / GitHub / portfolio / project updates
alter table activities drop constraint activities_type_check;
alter table activities add constraint activities_type_check check (type in (
  'explored_portal','searched_jobs','saved_job','applied','followed_up','recruiter_outreach',
  'assessment','interview','interview_prep','resume_update','profile_update'));
update users set counted_activity_types = array_append(counted_activity_types, 'profile_update')
  where not ('profile_update' = any(counted_activity_types));
alter table users alter column counted_activity_types set default array[
  'explored_portal','searched_jobs','saved_job','applied','followed_up','recruiter_outreach',
  'assessment','interview','interview_prep','resume_update','profile_update'];

-- Activities can point at the interview round they came from.
alter table activities add column interview_round_id uuid references interview_rounds(id) on delete cascade;
