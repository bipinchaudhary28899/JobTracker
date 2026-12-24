-- Resume intelligence: every saved text of a resume, why it changed, and which text an application was sent with.
--
-- 1. resume_revisions: one row per saved LaTeX text of a resume, numbered from 1. `changes` holds the
--    reason and evidence for each edited line, for the diff viewer.
-- 2. resume_suggestions: edits proposed by a connected AI. They wait for the student, and are checked
--    against the student's own profile and resumes before they are stored (src/lib/resume-grounding.ts).
-- 3. applications.resume_revision_id: the text that existed on the day of applying, set by a trigger,
--    so a callback is credited to what was really sent and not to a later edit.
-- 4. resume_files.pdf_revision: the version the PDF was made from, to say when the PDF is out of date.

-- Take every lock at once, in one order, so the app's own queries can't deadlock with this.
set local lock_timeout = '15s';
lock table users, resume_versions, applications, resume_files in access exclusive mode;

create table resume_revisions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default app_user_id() references users(id) on delete cascade,
  resume_version_id  uuid not null references resume_versions(id) on delete cascade,
  number             integer not null check (number >= 1),
  tex_source         text not null check (char_length(tex_source) <= 300000),
  text_hash          text generated always as (md5(tex_source)) stored,
  source             text not null default 'upload' check (source in ('upload', 'agent', 'optimizer', 'restore')),
  reason             text check (char_length(reason) <= 1000),
  made_for           text check (char_length(made_for) <= 400),
  application_id     uuid references applications(id) on delete set null,
  changes            jsonb not null default '[]',
  created_at         timestamptz not null default now(),
  unique (resume_version_id, number)
);
create index resume_revisions_user_idx on resume_revisions(user_id, created_at desc);

create table resume_suggestions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default app_user_id() references users(id) on delete cascade,
  resume_version_id  uuid not null references resume_versions(id) on delete cascade,
  application_id     uuid references applications(id) on delete set null,
  made_for           text check (char_length(made_for) <= 400),
  before_text        text not null check (char_length(before_text) <= 3000),
  after_text         text not null check (char_length(after_text) <= 3000),
  reason             text not null check (char_length(reason) between 1 and 1000),
  evidence           jsonb not null default '[]',
  proposed_by        text check (char_length(proposed_by) <= 100),
  status             text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_at         timestamptz not null default now(),
  decided_at         timestamptz
);
create index resume_suggestions_idx on resume_suggestions(user_id, resume_version_id, status);

alter table resume_revisions enable row level security;
alter table resume_revisions force  row level security;
create policy tenant_isolation on resume_revisions
  using (user_id = app_user_id()) with check (user_id = app_user_id());
alter table resume_suggestions enable row level security;
alter table resume_suggestions force  row level security;
create policy tenant_isolation on resume_suggestions
  using (user_id = app_user_id()) with check (user_id = app_user_id());

-- Foreign keys ignore row-level security, so check the owner here.
create or replace function assert_resume_child_same_tenant() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from resume_versions r where r.id = new.resume_version_id and r.user_id = new.user_id) then
    raise exception 'resume does not belong to this user';
  end if;
  if new.application_id is not null and not exists
     (select 1 from applications a where a.id = new.application_id and a.user_id = new.user_id) then
    raise exception 'application does not belong to this user';
  end if;
  return new;
end $$;
create trigger resume_revisions_same_tenant before insert or update on resume_revisions
  for each row execute function assert_resume_child_same_tenant();
create trigger resume_suggestions_same_tenant before insert or update on resume_suggestions
  for each row execute function assert_resume_child_same_tenant();

grant select, insert, update, delete on resume_revisions, resume_suggestions to careerquest_app;

alter table resume_files add column pdf_revision integer;
alter table applications add column resume_revision_id uuid references resume_revisions(id) on delete set null;
create index applications_resume_revision_idx on applications(resume_revision_id) where resume_revision_id is not null;

-- The texts stored so far become version 1, dated when they were last changed.
insert into resume_revisions (user_id, resume_version_id, number, tex_source, reason, created_at)
select user_id, resume_version_id, 1, tex_source, 'First version kept in JobTracker', updated_at
from resume_files where tex_source is not null and tex_source <> '';
update resume_files set pdf_revision = 1 where pdf is not null and tex_source is not null and tex_source <> '';

-- The text an application went out with is the newest one that existed on the day of applying. If the
-- resume only got its text later, the version stays unknown rather than guessed.
create or replace function set_application_resume_revision() returns trigger
language plpgsql as $$
begin
  if new.resume_version_id is null then
    new.resume_revision_id := null;
  else
    select r.id into new.resume_revision_id
    from resume_revisions r
    where r.resume_version_id = new.resume_version_id and r.user_id = new.user_id
      and (new.date_applied is null or r.created_at < (new.date_applied + 1)::timestamp at time zone
            coalesce((select u.timezone from users u where u.id = new.user_id), 'UTC'))
    order by r.number desc limit 1;
  end if;
  return new;
end $$;
create trigger applications_resume_revision before insert or update of resume_version_id, date_applied on applications
  for each row execute function set_application_resume_revision();

-- (Without touching updated_at: nothing about the application changed.)
alter table applications disable trigger applications_touch;
update applications set resume_version_id = resume_version_id where resume_version_id is not null;
alter table applications enable trigger applications_touch;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on resume_revisions, resume_suggestions from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on resume_revisions, resume_suggestions from authenticated;
  end if;
end $$;
