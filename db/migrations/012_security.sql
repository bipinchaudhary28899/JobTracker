-- Security hardening.
--
-- 1. Rate limits: fixed-window counters for sign-in, sign-up, the public privacy form and OAuth
--    client registration, so passwords can't be guessed at speed and public forms can't be
--    flooded. Keys are hashed in the app (no raw emails here). Only rate_limit_hit() touches
--    the table; the app role has no privileges on it.
-- 2. "Sign out everywhere": session tokens issued before users.sessions_valid_after stop working.

create table rate_limits (
  key           text primary key check (char_length(key) <= 200),
  window_start  timestamptz not null,
  hits          int not null
);
alter table rate_limits enable row level security;  -- no policies: only the definer function below

-- Counts one attempt for p_key and says whether it is still within p_limit per p_window_seconds.
create or replace function rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_hits int;
begin
  insert into rate_limits as r (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    hits         = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  -- Old counters are useless after a day; sweep them now and then.
  if random() < 0.02 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end $$;
revoke all on function rate_limit_hit(text, int, int) from public;
grant execute on function rate_limit_hit(text, int, int) to careerquest_app;

alter table users add column sessions_valid_after timestamptz;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on rate_limits from anon;
    revoke all on function rate_limit_hit(text, int, int) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on rate_limits from authenticated;
    revoke all on function rate_limit_hit(text, int, int) from authenticated;
  end if;
end $$;
