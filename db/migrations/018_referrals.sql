-- Referrals, tracked per job (migration 018).
--
-- A referral is one ask to one person for one job: the person (a contact), the job (an application
-- already made, or a job id / link not applied to yet), how it was asked, and where it stands:
--   asked → referred (they referred you; the company's referral link is kept)
--         → declined / no_reply
--         → thanked (someone else referred you first, and you thanked this person)
-- Several people can be asked for the same job so one slow referrer doesn't hold it up; when one
-- refers, the others are thanked and closed. Reminders flag asks that are taking too long.
--
-- Also a public "Refer me" page (/r/<id>) for groups like an alumni WhatsApp group: it lists the
-- jobs the student wants referrals for, and anyone can offer to refer. Offers land in the tracker.

alter table users
  add column referral_intro text check (length(referral_intro) <= 600),
  add column referral_pitch text check (length(referral_pitch) <= 600);

create table referrals (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default app_user_id() references users(id) on delete cascade,
  contact_id         uuid not null references contacts(id) on delete cascade,
  application_id     uuid references applications(id) on delete set null,
  company            text not null check (length(trim(company)) between 1 and 200),
  role               text check (length(role) <= 200),
  -- The job id or link to give the referrer (needed when not applied yet).
  job_ref            text check (length(job_ref) <= 2000),
  -- Whether the student had already applied when asking (decides the message wording).
  applied_when_asked boolean not null default false,
  status             text not null default 'asked'
                     check (status in ('asked', 'referred', 'declined', 'no_reply', 'thanked')),
  channel            text not null default 'linkedin' check (channel in ('linkedin', 'whatsapp', 'email', 'other')),
  referral_link      text check (length(referral_link) <= 2000),
  asked_on           date not null default current_date,
  responded_on       date,
  thanked_on         date,
  notes              text check (length(notes) <= 3000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index referrals_user_idx on referrals(user_id, status, asked_on desc);
create index referrals_app_idx on referrals(application_id);
create index referrals_contact_idx on referrals(contact_id);

alter table referrals enable row level security;
alter table referrals force  row level security;
create policy tenant_isolation on referrals
  using (user_id = app_user_id()) with check (user_id = app_user_id());

create or replace function assert_referral_same_tenant() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from contacts c where c.id = new.contact_id and c.user_id = new.user_id) then
    raise exception 'contact does not belong to this user';
  end if;
  if new.application_id is not null and not exists
     (select 1 from applications a where a.id = new.application_id and a.user_id = new.user_id) then
    raise exception 'application does not belong to this user';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger referrals_same_tenant before insert or update on referrals
  for each row execute function assert_referral_same_tenant();

grant select, insert, update, delete on referrals to careerquest_app;

-- Public "Refer me" pages and the offers people leave on them.
create table refer_pages (
  id          text primary key check (id ~ '^[A-Za-z0-9]{8}$'),
  user_id     uuid not null default app_user_id() references users(id) on delete cascade,
  -- What the page shows: name, intro, the jobs (company, role, job ref, key) and every target company.
  snapshot    jsonb not null check (octet_length(snapshot::text) <= 60000),
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
create index refer_pages_user_idx on refer_pages(user_id, created_at desc);

create table referral_offers (
  id          uuid primary key default gen_random_uuid(),
  page_id     text not null references refer_pages(id) on delete cascade,
  user_id     uuid not null references users(id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 120),
  company     text check (length(company) <= 200),
  contact     text check (length(contact) <= 320),
  job_key     text check (length(job_key) <= 100),
  message     text check (length(message) <= 1000),
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index referral_offers_user_idx on referral_offers(user_id, created_at desc);

alter table refer_pages enable row level security;
alter table refer_pages force  row level security;
create policy tenant_isolation on refer_pages
  using (user_id = app_user_id()) with check (user_id = app_user_id());
alter table referral_offers enable row level security;
alter table referral_offers force  row level security;
create policy tenant_isolation on referral_offers
  using (user_id = app_user_id()) with check (user_id = app_user_id());

grant select, insert, update on refer_pages to careerquest_app;
grant select, update, delete on referral_offers to careerquest_app;

-- The public page reads one live page by id (snapshot only, never the owner).
create or replace function refer_page_get(p_id text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select snapshot from refer_pages where id = p_id and revoked_at is null;
$$;

-- Anyone with the link can leave an offer; at most 20 offers per page per hour.
create or replace function refer_offer_submit(p_id text, p_name text, p_company text, p_contact text, p_job_key text, p_message text)
returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare v_user uuid;
begin
  select user_id into v_user from refer_pages where id = p_id and revoked_at is null;
  if v_user is null then return false; end if;
  if (select count(*) from referral_offers where page_id = p_id and created_at > now() - interval '1 hour') >= 20 then
    return false;
  end if;
  insert into referral_offers (page_id, user_id, name, company, contact, job_key, message)
  values (p_id, v_user, left(trim(p_name), 120), nullif(left(trim(coalesce(p_company, '')), 200), ''),
          nullif(left(trim(coalesce(p_contact, '')), 320), ''), nullif(left(coalesce(p_job_key, ''), 100), ''),
          nullif(left(trim(coalesce(p_message, '')), 1000), ''));
  return true;
end $$;

revoke all on function refer_page_get(text) from public;
revoke all on function refer_offer_submit(text, text, text, text, text, text) from public;
grant execute on function refer_page_get(text) to careerquest_app;
grant execute on function refer_offer_submit(text, text, text, text, text, text) to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on referrals, refer_pages, referral_offers from anon;
    revoke all on function refer_page_get(text), refer_offer_submit(text, text, text, text, text, text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on referrals, refer_pages, referral_offers from authenticated;
    revoke all on function refer_page_get(text), refer_offer_submit(text, text, text, text, text, text) from authenticated;
  end if;
end $$;
