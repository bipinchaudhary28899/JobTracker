-- The year wrap (/wrap): the signed-in student's totals for one calendar year, and how many people sent
-- at least one application that year and did as much or more. Runs as the owner because it has to count
-- across accounts, but it returns only the caller's own totals and head counts, never a name, an id or
-- anyone else's number. With fewer than 5 people the head counts stay null: in a group that small they
-- would say something about a particular person.
--
-- Dates and stages mean the same as in the badges (src/lib/achievements-server.ts): days are in each
-- student's own time zone, and an interview counts on the day the application first reached one.

create or replace function wrap_year(p_year int)
returns table (metric text, value int, above int, at_or_above int, people int)
language sql stable security definer set search_path = public as $$
  with sent as (
    select a.user_id, x.d, lower(regexp_replace(trim(a.company), '\s+', ' ', 'g')) company
    from applications a
    join users u on u.id = a.user_id
    cross join lateral (select coalesce(a.date_applied, (a.created_at at time zone u.timezone)::date) d) x
    where a.status not in ('interested', 'saved') and extract(year from x.d) = p_year
  ), totals as (
    select user_id, count(*)::int applications, count(distinct nullif(company, ''))::int companies
    from sent group by user_id
  ), best_day as (
    select user_id, max(n)::int n from (select user_id, d, count(*) n from sent group by user_id, d) x group by user_id
  ), ev as (
    select application_id, min(changed_at) at from status_events
    where to_status in ('interview_scheduled', 'interview_completed', 'offer') group by application_id
  ), rd as (
    select application_id, min(coalesce(scheduled_at, created_at)) at from interview_rounds
    where outcome <> 'cancelled'
      and round_type not in ('recruiter_screen', 'online_assessment', 'take_home')
    group by application_id
  ), interviews as (
    select a.user_id, count(*)::int n
    from applications a
    join users u on u.id = a.user_id
    left join ev on ev.application_id = a.id
    left join rd on rd.application_id = a.id
    where a.status not in ('interested', 'saved')
      and extract(year from least(ev.at, rd.at,
            case when a.status in ('interview_scheduled', 'interview_completed', 'offer') then a.status_updated_at end)
          at time zone u.timezone) = p_year
    group by a.user_id
  ), days as (
    select distinct c.user_id, x.d
    from activities c
    join users u on u.id = c.user_id
    cross join lateral (select (c.occurred_at at time zone u.timezone)::date d) x
    where c.type = any(u.counted_activity_types) and extract(year from x.d) = p_year
  ), active as (
    select user_id, count(*)::int n from days group by user_id
  ), streaks as (
    select user_id, max(n)::int n from (
      select user_id, count(*) n
      from (select user_id, d - (row_number() over (partition by user_id order by d))::int run from days) x
      group by user_id, run
    ) y group by user_id
  ), everyone as (
    select t.user_id, m.metric, m.value
    from totals t
    left join best_day b on b.user_id = t.user_id
    left join interviews i on i.user_id = t.user_id
    left join active a on a.user_id = t.user_id
    left join streaks s on s.user_id = t.user_id
    cross join lateral (values
      ('applications', t.applications), ('companies', t.companies), ('best_day', coalesce(b.n, 0)),
      ('interviews', coalesce(i.n, 0)), ('active_days', coalesce(a.n, 0)), ('streak', coalesce(s.n, 0))
    ) m(metric, value)
  )
  select me.metric, me.value,
         case when count(*) >= 5 then (count(*) filter (where o.value > me.value))::int end,
         case when count(*) >= 5 then (count(*) filter (where o.value >= me.value))::int end,
         case when count(*) >= 5 then count(*)::int end
  from everyone me
  join everyone o on o.metric = me.metric
  where me.user_id = app_user_id()
  group by me.metric, me.value;
$$;

revoke all on function wrap_year(int) from public;
grant execute on function wrap_year(int) to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function wrap_year(int) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function wrap_year(int) from authenticated;
  end if;
end $$;
