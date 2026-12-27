-- The year wrap counts everyone's year to say where one student stands. That scan now runs at most once an
-- hour for all of them together: the totals are kept in wrap_totals, and the first visit after an hour
-- refreshes them. The student's own totals are still worked out fresh, so they always match the rest of the app.
--
-- Both tables hold only numbers worked out from other tables. Nobody but the function below can read them, and
-- a deleted account's totals go with it.

create table wrap_totals (
  year     int not null,
  user_id  uuid not null references users(id) on delete cascade,
  metric   text not null,
  value    int not null,
  primary key (year, metric, user_id)
);
create index wrap_totals_user_idx on wrap_totals(user_id);
alter table wrap_totals enable row level security;  -- no policies: used only through wrap_year()

create table wrap_refreshes (
  year          int primary key,
  refreshed_at  timestamptz not null
);
alter table wrap_refreshes enable row level security;

/* Everyone's totals for a year, or one student's. Same definitions as migration 028. */
create or replace function wrap_count(p_year int, p_user uuid)
returns table (user_id uuid, metric text, value int)
language sql stable set search_path = public as $$
  with sent as (
    select a.user_id, x.d, lower(regexp_replace(trim(a.company), '\s+', ' ', 'g')) company
    from applications a
    join users u on u.id = a.user_id
    cross join lateral (select coalesce(a.date_applied, (a.created_at at time zone u.timezone)::date) d) x
    where (p_user is null or a.user_id = p_user)
      and a.status not in ('interested', 'saved') and extract(year from x.d) = p_year
  ), totals as (
    select s.user_id, count(*)::int applications, count(distinct nullif(s.company, ''))::int companies
    from sent s group by s.user_id
  ), best_day as (
    select x.user_id, max(x.n)::int n from (select s.user_id, s.d, count(*) n from sent s group by s.user_id, s.d) x group by x.user_id
  ), ev as (
    select e.application_id, min(e.changed_at) at from status_events e
    where (p_user is null or e.user_id = p_user) and e.to_status in ('interview_scheduled', 'interview_completed', 'offer')
    group by e.application_id
  ), rd as (
    select r.application_id, min(coalesce(r.scheduled_at, r.created_at)) at from interview_rounds r
    where (p_user is null or r.user_id = p_user) and r.outcome <> 'cancelled'
      and r.round_type not in ('recruiter_screen', 'online_assessment', 'take_home')
    group by r.application_id
  ), interviews as (
    select a.user_id, count(*)::int n
    from applications a
    join users u on u.id = a.user_id
    left join ev on ev.application_id = a.id
    left join rd on rd.application_id = a.id
    where (p_user is null or a.user_id = p_user) and a.status not in ('interested', 'saved')
      and extract(year from least(ev.at, rd.at,
            case when a.status in ('interview_scheduled', 'interview_completed', 'offer') then a.status_updated_at end)
          at time zone u.timezone) = p_year
    group by a.user_id
  ), days as (
    select distinct c.user_id, x.d
    from activities c
    join users u on u.id = c.user_id
    cross join lateral (select (c.occurred_at at time zone u.timezone)::date d) x
    where (p_user is null or c.user_id = p_user)
      and c.type = any(u.counted_activity_types) and extract(year from x.d) = p_year
  ), active as (
    select y.user_id, count(*)::int n from days y group by y.user_id
  ), streaks as (
    select z.user_id, max(z.n)::int n from (
      select x.user_id, count(*) n
      from (select y.user_id, y.d - (row_number() over (partition by y.user_id order by y.d))::int run from days y) x
      group by x.user_id, x.run
    ) z group by z.user_id
  )
  select t.user_id, m.metric, m.value
  from totals t
  left join best_day b on b.user_id = t.user_id
  left join interviews i on i.user_id = t.user_id
  left join active a on a.user_id = t.user_id
  left join streaks s on s.user_id = t.user_id
  cross join lateral (values
    ('applications', t.applications), ('companies', t.companies), ('best_day', coalesce(b.n, 0)),
    ('interviews', coalesce(i.n, 0)), ('active_days', coalesce(a.n, 0)), ('streak', coalesce(s.n, 0))
  ) m(metric, value);
$$;

create or replace function wrap_year(p_year int)
returns table (metric text, value int, above int, at_or_above int, people int)
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := app_user_id();
  v_at timestamptz;
begin
  if v_me is null or p_year not between 2000 and 2100 then return; end if;

  select r.refreshed_at into v_at from wrap_refreshes r where r.year = p_year;
  if v_at is null then
    -- The first visit ever: anyone else who arrives now waits for it, then finds it done.
    perform pg_advisory_xact_lock(hashtext('wrap_year'), p_year);
    select r.refreshed_at into v_at from wrap_refreshes r where r.year = p_year;
  elsif v_at < now() - interval '1 hour' and not pg_try_advisory_xact_lock(hashtext('wrap_year'), p_year) then
    v_at := now(); -- Someone else is refreshing it: the last totals will do.
  end if;
  if v_at is null or v_at < now() - interval '1 hour' then
    delete from wrap_totals t where t.year = p_year;
    insert into wrap_totals (year, user_id, metric, value) select p_year, c.user_id, c.metric, c.value from wrap_count(p_year, null) c;
    insert into wrap_refreshes (year, refreshed_at) values (p_year, now())
      on conflict (year) do update set refreshed_at = excluded.refreshed_at;
  end if;

  return query
    select me.metric, me.value,
           case when n.others >= 4 then n.above end,
           case when n.others >= 4 then n.at_or_above + 1 end,
           case when n.others >= 4 then n.others + 1 end
    from wrap_count(p_year, v_me) me
    cross join lateral (
      select count(*)::int others,
             (count(*) filter (where o.value > me.value))::int above,
             (count(*) filter (where o.value >= me.value))::int at_or_above
      from wrap_totals o
      where o.year = p_year and o.metric = me.metric and o.user_id <> v_me
    ) n;
end $$;

revoke all on function wrap_count(int, uuid) from public;
revoke all on function wrap_year(int) from public;
grant execute on function wrap_year(int) to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on wrap_totals, wrap_refreshes from anon;
    revoke all on function wrap_count(int, uuid), wrap_year(int) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on wrap_totals, wrap_refreshes from authenticated;
    revoke all on function wrap_count(int, uuid), wrap_year(int) from authenticated;
  end if;
end $$;
