-- The year wrap compares only people who agreed to a privacy notice that says so (28 December 2026 or later;
-- notice versions are dates, so they sort). People who haven't opened JobTracker since then aren't counted.
--
-- The group therefore grows as people come back. While it's small the totals are refreshed every 5 minutes,
-- which costs little; from 100 people on, once an hour.

create or replace function wrap_year(p_year int)
returns table (metric text, value int, above int, at_or_above int, people int)
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := app_user_id();
  v_at timestamptz;
  v_keep interval;
begin
  if v_me is null or p_year not between 2000 and 2100 then return; end if;

  select case when count(*) < 100 then interval '5 minutes' else interval '1 hour' end into v_keep
    from wrap_totals t where t.year = p_year and t.metric = 'applications';
  select r.refreshed_at into v_at from wrap_refreshes r where r.year = p_year;
  if v_at is null then
    -- The first visit ever: anyone else who arrives now waits for it, then finds it done.
    perform pg_advisory_xact_lock(hashtext('wrap_year'), p_year);
    select r.refreshed_at into v_at from wrap_refreshes r where r.year = p_year;
  elsif v_at < now() - v_keep and not pg_try_advisory_xact_lock(hashtext('wrap_year'), p_year) then
    v_at := now(); -- Someone else is refreshing it: the last totals will do.
  end if;
  if v_at is null or v_at < now() - v_keep then
    delete from wrap_totals t where t.year = p_year;
    insert into wrap_totals (year, user_id, metric, value)
      select p_year, c.user_id, c.metric, c.value
      from wrap_count(p_year, null) c join users u on u.id = c.user_id
      where u.privacy_notice_version >= '2026-12-28';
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

-- Totals kept before this rule go now; the next visit counts again.
delete from wrap_totals;
delete from wrap_refreshes;
