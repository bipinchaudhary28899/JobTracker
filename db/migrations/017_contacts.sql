-- Contacts and referrals: the people in a student's search (a referrer at Google, a recruiter,
-- a hiring manager) and where each referral ask stands. Optionally linked to an application.
-- Shown on the Contacts screens (web and app) and used by the AI connector; follow-up dates show
-- in the inbox.

create table contacts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default app_user_id() references users(id) on delete cascade,
  name             text not null check (length(trim(name)) between 1 and 120),
  company          text check (length(company) <= 200),
  role             text check (length(role) <= 200),
  relation         text not null default 'referrer'
                   check (relation in ('referrer', 'recruiter', 'hiring_manager', 'peer', 'other')),
  email            text check (length(email) <= 320),
  phone            text check (length(phone) <= 40),
  linkedin_url     text check (length(linkedin_url) <= 2000),
  -- Where the referral ask stands (for a referrer): not asked yet, asked, referred, declined.
  referral_status  text not null default 'none'
                   check (referral_status in ('none', 'to_ask', 'asked', 'referred', 'declined')),
  asked_on         date,
  last_contacted   date,
  next_follow_up   date,
  application_id   uuid references applications(id) on delete set null,
  notes            text check (length(notes) <= 5000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index contacts_user_idx on contacts(user_id, updated_at desc);
create index contacts_company_idx on contacts(user_id, lower(company));

alter table contacts enable row level security;
alter table contacts force  row level security;
create policy tenant_isolation on contacts
  using (user_id = app_user_id()) with check (user_id = app_user_id());

create or replace function assert_contact_same_tenant() returns trigger
language plpgsql as $$
begin
  if new.application_id is not null and not exists
     (select 1 from applications a where a.id = new.application_id and a.user_id = new.user_id) then
    raise exception 'application does not belong to this user';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger contacts_same_tenant before insert or update on contacts
  for each row execute function assert_contact_same_tenant();

grant select, insert, update, delete on contacts to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on contacts from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on contacts from authenticated; end if;
end $$;
