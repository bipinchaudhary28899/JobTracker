-- Admin page and the premium plan switch.
--
-- - users.role: 'admin' opens /admin. There is no way to become admin from the app: the operator
--   sets it with SQL (see README). users.plan: 'free' or 'premium'.
-- - A trigger stops the app role from changing role or plan on its own row (students can edit
--   their own row for settings); only the admin functions below, which run as the owner, can.
-- - app_settings: one row. payments_enabled is the master switch; premium_features lists the
--   feature keys that need the premium plan while it is on (keys are defined in src/lib/features.ts).
-- - Admins see accounts (name, email, plan, dates, application count) and the request inboxes,
--   never anyone's job-search records. Every admin change is written to admin_log.

alter table users
  add column role            text not null default 'user' check (role in ('user', 'admin')),
  add column plan            text not null default 'free' check (plan in ('free', 'premium')),
  add column plan_updated_at timestamptz;

create or replace function users_guard_admin_columns()
returns trigger
language plpgsql as $$
begin
  if current_user = 'careerquest_app'
     and (new.role is distinct from old.role or new.plan is distinct from old.plan or new.plan_updated_at is distinct from old.plan_updated_at) then
    raise exception 'role and plan can only be changed by an admin' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger users_guard_admin_columns before update on users
  for each row execute function users_guard_admin_columns();

create table app_settings (
  id                boolean primary key default true check (id),
  payments_enabled  boolean not null default false,
  premium_features  text[] not null default '{}' check (cardinality(premium_features) <= 50),
  updated_at        timestamptz not null default now(),
  updated_by        uuid
);
insert into app_settings default values;
alter table app_settings enable row level security;
create policy read_settings on app_settings for select to careerquest_app using (true);
grant select on app_settings to careerquest_app;

create table upgrade_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default app_user_id() references users(id) on delete cascade,
  feature      text check (char_length(feature) <= 60),
  note         text check (char_length(note) <= 500),
  status       text not null default 'open' check (status in ('open', 'granted', 'declined')),
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz
);
create index upgrade_requests_status_idx on upgrade_requests(status, created_at);
alter table upgrade_requests enable row level security;
create policy tenant_isolation on upgrade_requests
  using (user_id = app_user_id()) with check (user_id = app_user_id());
grant select, insert on upgrade_requests to careerquest_app;

create table admin_log (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null,
  action      text not null,
  target      text,
  detail      jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
alter table admin_log enable row level security;  -- no policies: written and read through the functions below

-- ---------------------------------------------------------------- admin functions

create or replace function is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from users where id = app_user_id() and role = 'admin');
$$;

create or replace function admin_assert()
returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return app_user_id();
end $$;

create or replace function admin_overview()
returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_assert();
  return json_build_object(
    'users',            (select count(*) from users),
    'premium',          (select count(*) from users where plan = 'premium'),
    'signups_7d',       (select count(*) from users where created_at > now() - interval '7 days'),
    'active_7d',        (select count(distinct user_id) from access_log where created_at > now() - interval '7 days'
                           and event in ('sign_in', 'google_sign_in', 'app_sign_in', 'sign_up')),
    'applications',     (select count(*) from applications),
    'privacy_open',     (select count(*) from privacy_requests where status <> 'closed'),
    'privacy_overdue',  (select count(*) from privacy_requests where status <> 'closed' and created_at < now() - interval '30 days'),
    'upgrades_open',    (select count(*) from upgrade_requests where status = 'open')
  );
end $$;

create or replace function admin_list_users(p_search text default '', p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, name text, role text, plan text, created_at timestamptz, last_seen timestamptz, applications bigint, consented boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_assert();
  return query
    select u.id, u.email, u.name, u.role, u.plan, u.created_at,
           (select max(l.created_at) from access_log l where l.user_id = u.id),
           (select count(*) from applications a where a.user_id = u.id),
           u.privacy_notice_version is not null
    from users u
    where p_search = '' or u.email ilike '%' || p_search || '%' or u.name ilike '%' || p_search || '%'
    order by u.created_at desc
    limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

create or replace function admin_set_plan(p_user uuid, p_plan text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_admin uuid := admin_assert();
begin
  if p_plan not in ('free', 'premium') then raise exception 'unknown plan'; end if;
  update users set plan = p_plan, plan_updated_at = now() where id = p_user;
  if not found then raise exception 'no such account'; end if;
  insert into admin_log (admin_id, action, target, detail) values (v_admin, 'set_plan', p_user::text, json_build_object('plan', p_plan)::jsonb);
end $$;

create or replace function admin_update_settings(p_payments boolean, p_features text[])
returns void
language plpgsql security definer set search_path = public as $$
declare v_admin uuid := admin_assert();
begin
  update app_settings set payments_enabled = p_payments, premium_features = coalesce(p_features, '{}'),
                          updated_at = now(), updated_by = v_admin;
  insert into admin_log (admin_id, action, detail)
  values (v_admin, 'update_settings', json_build_object('payments_enabled', p_payments, 'premium_features', p_features)::jsonb);
end $$;

create or replace function admin_list_upgrade_requests()
returns table (id uuid, user_id uuid, email text, name text, plan text, feature text, note text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_assert();
  return query
    select r.id, r.user_id, u.email, u.name, u.plan, r.feature, r.note, r.status, r.created_at
    from upgrade_requests r join users u on u.id = r.user_id
    order by (r.status = 'open') desc, r.created_at desc
    limit 100;
end $$;

create or replace function admin_resolve_upgrade_request(p_id uuid, p_grant boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare v_admin uuid := admin_assert(); v_user uuid;
begin
  update upgrade_requests set status = case when p_grant then 'granted' else 'declined' end, resolved_at = now()
  where id = p_id and status = 'open' returning user_id into v_user;
  if v_user is null then raise exception 'request not found or already resolved'; end if;
  if p_grant then
    update users set plan = 'premium', plan_updated_at = now() where id = v_user;
  end if;
  insert into admin_log (admin_id, action, target, detail)
  values (v_admin, 'resolve_upgrade', p_id::text, json_build_object('granted', p_grant, 'user', v_user)::jsonb);
end $$;

create or replace function admin_list_privacy_requests()
returns setof privacy_requests
language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_assert();
  return query
    select * from privacy_requests
    order by (status = 'closed'), created_at
    limit 200;
end $$;

create or replace function admin_update_privacy_request(p_id uuid, p_status text, p_response text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_admin uuid := admin_assert();
begin
  if p_status not in ('open', 'in_progress', 'closed') then raise exception 'unknown status'; end if;
  update privacy_requests
  set status = p_status, response = nullif(trim(p_response), ''),
      closed_at = case when p_status = 'closed' then coalesce(closed_at, now()) else null end
  where id = p_id;
  if not found then raise exception 'no such request'; end if;
  insert into admin_log (admin_id, action, target, detail)
  values (v_admin, 'update_privacy_request', p_id::text, json_build_object('status', p_status)::jsonb);
end $$;

create or replace function admin_recent_log(p_limit int default 30)
returns table (id uuid, admin_email text, action text, target text, detail jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_assert();
  return query
    select l.id, coalesce(u.email, '(deleted admin)'), l.action, l.target, l.detail, l.created_at
    from admin_log l left join users u on u.id = l.admin_id
    order by l.created_at desc
    limit least(greatest(p_limit, 1), 200);
end $$;

revoke all on function is_admin(), admin_assert(), admin_overview(), admin_list_users(text, int, int),
  admin_set_plan(uuid, text), admin_update_settings(boolean, text[]), admin_list_upgrade_requests(),
  admin_resolve_upgrade_request(uuid, boolean), admin_list_privacy_requests(),
  admin_update_privacy_request(uuid, text, text), admin_recent_log(int) from public;
grant execute on function is_admin(), admin_assert(), admin_overview(), admin_list_users(text, int, int),
  admin_set_plan(uuid, text), admin_update_settings(boolean, text[]), admin_list_upgrade_requests(),
  admin_resolve_upgrade_request(uuid, boolean), admin_list_privacy_requests(),
  admin_update_privacy_request(uuid, text, text), admin_recent_log(int) to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on app_settings, upgrade_requests, admin_log from anon;
    revoke all on function is_admin(), admin_assert(), admin_overview(), admin_list_users(text, int, int),
      admin_set_plan(uuid, text), admin_update_settings(boolean, text[]), admin_list_upgrade_requests(),
      admin_resolve_upgrade_request(uuid, boolean), admin_list_privacy_requests(),
      admin_update_privacy_request(uuid, text, text), admin_recent_log(int), users_guard_admin_columns() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on app_settings, upgrade_requests, admin_log from authenticated;
    revoke all on function is_admin(), admin_assert(), admin_overview(), admin_list_users(text, int, int),
      admin_set_plan(uuid, text), admin_update_settings(boolean, text[]), admin_list_upgrade_requests(),
      admin_resolve_upgrade_request(uuid, boolean), admin_list_privacy_requests(),
      admin_update_privacy_request(uuid, text, text), admin_recent_log(int), users_guard_admin_columns() from authenticated;
  end if;
end $$;
