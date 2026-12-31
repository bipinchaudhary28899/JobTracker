-- The admin panel gets its own sign-in, and shows how people's job searches are going.
--
-- 1. admin_logins: a username and password (bcrypt hash) for the panel, separate from the account's normal
--    sign-in. Being signed in to JobTracker as an admin no longer opens the panel. Only the owner connection
--    writes this table (npm run admin); there is no way to set or change it from the app.
-- 2. Track records: numbers only. No function here returns a company, role, note, salary, question or link.
--    A person's numbers are worked out only after they agreed to a privacy notice that says so (31 December 2026
--    or later; versions sort as text, as in migration 030). Until then the panel has what it had before: the
--    account's details and how many applications it holds.

create table admin_logins (
  user_id        uuid primary key references users(id) on delete cascade,
  username       text not null unique check (username = lower(username) and char_length(username) between 3 and 60),
  password_hash  text not null,
  changed_at     timestamptz not null default now()
);
alter table admin_logins enable row level security;  -- no policies: read only through the functions below

-- ---------------------------------------------------------------- the panel's sign-in

-- For the sign-in form, before anyone is known. An account that lost its admin role can't sign in.
create or replace function admin_find_login(p_username text)
returns table (user_id uuid, password_hash text)
language sql stable security definer set search_path = public as $$
  select l.user_id, l.password_hash
  from admin_logins l join users u on u.id = l.user_id
  where l.username = lower(trim(p_username)) and u.role = 'admin';
$$;

-- Whether a panel session issued at p_issued (seconds) still counts. Changing the panel's password, removing the
-- admin role and "Sign out everywhere" all end it.
create or replace function admin_session_ok(p_issued bigint)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from admin_logins l join users u on u.id = l.user_id
    where l.user_id = app_user_id() and u.role = 'admin'
      and p_issued >= floor(extract(epoch from l.changed_at))
      and (u.sessions_valid_after is null or p_issued >= floor(extract(epoch from u.sessions_valid_after)))
  );
$$;

create or replace function admin_log_sign_in()
returns void
language plpgsql security definer set search_path = public as $$
declare v_admin uuid := admin_assert();
begin
  insert into admin_log (admin_id, action) values (v_admin, 'panel_sign_in');
end $$;

-- ---------------------------------------------------------------- track records

-- Whose numbers the panel may work out.
create or replace function admin_may_count(p_version text)
returns boolean
language sql immutable as $$ select coalesce(p_version >= '2026-12-31', false) $$;

-- Every application that was sent, by the people who may be counted, with the day it reached each stage.
-- Same definitions as the dashboard (STAGE_EVENTS in src/lib/stage-events.ts): the status history, plus logged
-- rounds. Not granted to the app: only the functions below use it.
create or replace function admin_sent_applications(p_user uuid)
returns table (user_id uuid, status text, sent_on date, callback_on date, interview_on date, offer_on date)
language sql stable set search_path = public as $$
  with ev as (
    select e.application_id, e.to_status, e.changed_at at
    from status_events e where p_user is null or e.user_id = p_user
    union all
    select r.application_id,
           case when r.round_type = 'recruiter_screen' then 'recruiter_contacted'
                when r.round_type in ('online_assessment', 'take_home') then 'online_assessment'
                when r.outcome = 'scheduled' then 'interview_scheduled'
                else 'interview_completed' end,
           least(r.scheduled_at, r.created_at)
    from interview_rounds r where r.outcome <> 'cancelled' and (p_user is null or r.user_id = p_user)
  ), stages as (
    select ev.application_id,
           min(ev.at) filter (where ev.to_status in ('recruiter_contacted', 'online_assessment', 'interview_scheduled', 'interview_completed', 'offer')) callback_at,
           min(ev.at) filter (where ev.to_status in ('interview_scheduled', 'interview_completed', 'offer')) interview_at,
           min(ev.at) filter (where ev.to_status = 'offer') offer_at
    from ev group by ev.application_id
  )
  select a.user_id, a.status,
         coalesce(a.date_applied, (a.created_at at time zone u.timezone)::date),
         (s.callback_at at time zone u.timezone)::date,
         (s.interview_at at time zone u.timezone)::date,
         (s.offer_at at time zone u.timezone)::date
  from applications a
  join users u on u.id = a.user_id
  left join stages s on s.application_id = a.id
  where a.status not in ('interested', 'saved') and admin_may_count(u.privacy_notice_version)
    and (p_user is null or a.user_id = p_user);
$$;

-- The days someone did something that counts towards their streak.
create or replace function admin_active_days(p_user uuid)
returns table (user_id uuid, day date)
language sql stable set search_path = public as $$
  select distinct c.user_id, (c.occurred_at at time zone u.timezone)::date
  from activities c join users u on u.id = c.user_id
  where c.type = any(u.counted_activity_types) and admin_may_count(u.privacy_notice_version)
    and (p_user is null or c.user_id = p_user);
$$;

-- Everyone, or one person. `counted` is false, and the numbers null, for people who haven't agreed yet.
create or replace function admin_people(p_user uuid default null)
returns table (
  id uuid, name text, email text, role text, plan text, joined timestamptz, last_seen timestamptz, tracked int, counted boolean,
  sent int, sent_30d int, callbacks int, interviews int, offers int, rejected int, in_progress int,
  active_days int, active_days_30d int, current_streak int, longest_streak int, idle_days int
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform admin_assert();
  return query
  with people as (
    select u.*, (now() at time zone u.timezone)::date today, admin_may_count(u.privacy_notice_version) ok
    from users u where p_user is null or u.id = p_user
  ), seen as (
    select l.user_id, max(l.created_at) at from access_log l where p_user is null or l.user_id = p_user group by l.user_id
  ), held as (
    select a.user_id, count(*)::int n from applications a where p_user is null or a.user_id = p_user group by a.user_id
  ), apps as (
    select s.user_id, count(*)::int sent,
           (count(*) filter (where s.sent_on > p.today - 30))::int sent_30d,
           count(s.callback_on)::int callbacks, count(s.interview_on)::int interviews, count(s.offer_on)::int offers,
           (count(*) filter (where s.status = 'rejected'))::int rejected,
           (count(*) filter (where s.status in ('applied', 'resume_viewed', 'recruiter_contacted', 'online_assessment', 'interview_scheduled', 'interview_completed')))::int in_progress
    from admin_sent_applications(p_user) s join people p on p.id = s.user_id
    group by s.user_id
  ), days as (
    -- An activity can be dated ahead; it doesn't count until then.
    select d.user_id, d.day, p.today from admin_active_days(p_user) d join people p on p.id = d.user_id where d.day <= p.today
  ), runs as (
    select x.user_id, max(x.day) last_day, count(*)::int n, max(x.today) today
    from (select d.*, d.day - (row_number() over (partition by d.user_id order by d.day))::int run from days d) x
    group by x.user_id, x.run
  ), streaks as (
    -- A streak lives until the end of today, even while today is still empty.
    select r.user_id, max(r.n) longest, coalesce(max(r.n) filter (where r.last_day >= r.today - 1), 0) now_running from runs r group by r.user_id
  ), activity as (
    select d.user_id, count(*)::int n, (count(*) filter (where d.day > d.today - 30))::int n_30d, (max(d.today) - max(d.day))::int idle
    from days d group by d.user_id
  )
  select p.id, p.name, p.email, p.role, p.plan, p.created_at, s.at, coalesce(h.n, 0), p.ok,
         case when p.ok then coalesce(a.sent, 0) end, case when p.ok then coalesce(a.sent_30d, 0) end,
         case when p.ok then coalesce(a.callbacks, 0) end, case when p.ok then coalesce(a.interviews, 0) end,
         case when p.ok then coalesce(a.offers, 0) end, case when p.ok then coalesce(a.rejected, 0) end,
         case when p.ok then coalesce(a.in_progress, 0) end,
         case when p.ok then coalesce(v.n, 0) end, case when p.ok then coalesce(v.n_30d, 0) end,
         case when p.ok then coalesce(t.now_running, 0) end, case when p.ok then coalesce(t.longest, 0) end,
         v.idle
  from people p
  left join seen s on s.user_id = p.id
  left join held h on h.user_id = p.id
  left join apps a on a.user_id = p.id
  left join activity v on v.user_id = p.id
  left join streaks t on t.user_id = p.id
  order by p.created_at desc;
end $$;

-- Week by week (Monday first), oldest first: everyone together, or one person.
create or replace function admin_weekly(p_user uuid, p_weeks int, p_today date)
returns table (week date, signups int, active_people int, active_days int, sent int, callbacks int, interviews int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_last date := date_trunc('week', p_today)::date;
begin
  perform admin_assert();
  return query
  with weeks as (
    select (v_last - 7 * g)::date w from generate_series(0, least(greatest(p_weeks, 1), 104) - 1) g
  ), apps as (
    select * from admin_sent_applications(p_user)
  ), joined as (
    select date_trunc('week', u.created_at at time zone u.timezone)::date w, count(*)::int n
    from users u where p_user is null or u.id = p_user group by 1
  ), act as (
    select date_trunc('week', d.day)::date w, count(distinct d.user_id)::int people, count(*)::int days from admin_active_days(p_user) d group by 1
  ), sent as (
    select date_trunc('week', a.sent_on)::date w, count(*)::int n from apps a group by 1
  ), calls as (
    select date_trunc('week', a.callback_on)::date w, count(*)::int n from apps a where a.callback_on is not null group by 1
  ), talks as (
    select date_trunc('week', a.interview_on)::date w, count(*)::int n from apps a where a.interview_on is not null group by 1
  )
  select k.w, coalesce(j.n, 0), coalesce(x.people, 0), coalesce(x.days, 0), coalesce(s.n, 0), coalesce(c.n, 0), coalesce(t.n, 0)
  from weeks k
  left join joined j on j.w = k.w left join act x on x.w = k.w left join sent s on s.w = k.w
  left join calls c on c.w = k.w left join talks t on t.w = k.w
  order by k.w;
end $$;

-- One person's applications by status, activities by type and interview rounds by outcome, as counts.
create or replace function admin_person_counts(p_user uuid)
returns table (kind text, key text, n int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform admin_assert();
  if not exists (select 1 from users u where u.id = p_user and admin_may_count(u.privacy_notice_version)) then return; end if;
  return query
    select 'status', a.status, count(*)::int from applications a where a.user_id = p_user group by a.status
    union all
    select 'activity', c.type, count(*)::int from activities c where c.user_id = p_user group by c.type
    union all
    select 'round', r.outcome, count(*)::int from interview_rounds r where r.user_id = p_user group by r.outcome;
end $$;

revoke all on function admin_find_login(text), admin_session_ok(bigint), admin_log_sign_in(), admin_may_count(text),
  admin_sent_applications(uuid), admin_active_days(uuid), admin_people(uuid), admin_weekly(uuid, int, date),
  admin_person_counts(uuid) from public;
grant execute on function admin_find_login(text), admin_session_ok(bigint), admin_log_sign_in(), admin_people(uuid),
  admin_weekly(uuid, int, date), admin_person_counts(uuid) to careerquest_app;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on admin_logins from %I', r);
      execute format('revoke all on function admin_find_login(text), admin_session_ok(bigint), admin_log_sign_in(), admin_may_count(text),
        admin_sent_applications(uuid), admin_active_days(uuid), admin_people(uuid), admin_weekly(uuid, int, date), admin_person_counts(uuid) from %I', r);
    end if;
  end loop;
end $$;
