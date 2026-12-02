-- Privacy (India's Digital Personal Data Protection Act 2023 and DPDP Rules 2025).
--
-- 1. Consent record: which version of the privacy notice each student agreed to, and when.
--    Students with no record (accounts made before this) are asked once before they continue.
-- 2. Nominee (DPDP Act s.14): someone who may act on the student's data after death or incapacity.
-- 3. access_log: sign-ins and account events with IP address and device, kept for one year
--    (DPDP Rules 6(1)(c), 6(1)(e) and 8(3)) and then erased. It has no foreign key on purpose:
--    the log must outlive a deleted account for that year. Nobody but the student can read their
--    rows through the app role; the operator can, as the database owner, to investigate a breach.
--
-- RLS is enabled but not forced on the tables below: the app role is never their owner, and the
-- owner-run purge / admin functions must reach every row.

alter table users
  add column privacy_notice_version text check (char_length(privacy_notice_version) <= 20),
  add column privacy_consent_at     timestamptz,
  add column nominee_name           text check (char_length(nominee_name) <= 120),
  add column nominee_email          text check (char_length(nominee_email) <= 254);

create table access_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  event       text not null check (event in (
                'sign_up', 'sign_in', 'google_sign_in', 'app_sign_in',
                'consent_given', 'nominee_changed', 'data_exported', 'account_deleted')),
  ip          text check (char_length(ip) <= 64),
  user_agent  text check (char_length(user_agent) <= 300),
  created_at  timestamptz not null default now()
);
create index access_log_user_idx on access_log(user_id, created_at desc);
create index access_log_created_idx on access_log(created_at);

alter table access_log enable row level security;
create policy own_rows_read on access_log for select to careerquest_app
  using (user_id = app_user_id());
create policy own_rows_write on access_log for insert to careerquest_app
  with check (user_id = app_user_id());
grant select, insert on access_log to careerquest_app;

-- Privacy requests and grievances (DPDP Act s.13, Rule 14): sent from the form on /privacy by
-- anyone, signed in or not (a recruiter whose details a student saved can use it too). Answered
-- from the admin page within the promised time. No foreign key: a deletion request must survive
-- the deletion it asks for.
create table privacy_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid,
  name        text not null check (char_length(name) between 1 and 120),
  email       text not null check (char_length(email) between 3 and 254),
  kind        text not null check (kind in ('question', 'access', 'correction', 'erasure', 'nomination', 'grievance', 'other')),
  message     text not null check (char_length(message) between 1 and 4000),
  status      text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  response    text check (char_length(response) <= 4000),
  created_at  timestamptz not null default now(),
  closed_at   timestamptz
);
create index privacy_requests_status_idx on privacy_requests(status, created_at);

alter table privacy_requests enable row level security;
-- Anyone may send one; a signed-in sender can only file it under their own account.
create policy send_request on privacy_requests for insert to careerquest_app
  with check (user_id is null or user_id = app_user_id());
create policy own_requests on privacy_requests for select to careerquest_app
  using (user_id = app_user_id());
grant select, insert on privacy_requests to careerquest_app;

-- Erases log rows once the one-year retention period (plus a month's margin) has passed, and
-- privacy requests a year after they were closed. The app calls it after sign-ins.
create or replace function purge_access_log()
returns void
language sql security definer set search_path = public as $$
  delete from access_log where created_at < now() - interval '13 months';
  delete from privacy_requests where status = 'closed' and closed_at < now() - interval '12 months';
$$;
revoke all on function purge_access_log() from public;
grant execute on function purge_access_log() to careerquest_app;

-- Keep all of this off Supabase's REST roles (no-op where those roles don't exist).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on access_log, privacy_requests from anon;
    revoke all on function purge_access_log() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on access_log, privacy_requests from authenticated;
    revoke all on function purge_access_log() from authenticated;
  end if;
end $$;
