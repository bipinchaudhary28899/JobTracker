-- AI agent access: per-student keys for the MCP connector (/api/mcp), an audit log of
-- what agents did, and the OAuth tables that let Claude connect with "sign in + Allow".
--
-- Keys are random 256-bit secrets. Only their SHA-256 hash is stored, so a database leak
-- doesn't leak usable keys. A key belongs to one student and row-level security applies to
-- everything it touches, exactly like a signed-in session. Keys can never manage keys, read
-- saved portal passwords, or delete anything (enforced in the connector).

create table agent_keys (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default app_user_id() references users(id) on delete cascade,
  name                text not null check (char_length(name) between 1 and 80),
  prefix              text not null,                 -- first characters, shown so keys can be told apart
  key_hash            text not null unique,          -- sha256(key), hex
  scopes              text[] not null check (scopes <@ array['read','write']::text[] and 'read' = any(scopes)),
  source              text not null default 'manual' check (source in ('manual','oauth')),
  client_id           text,                          -- OAuth client that holds it
  refresh_hash        text unique,                   -- OAuth refresh token, sha256 hex
  refresh_expires_at  timestamptz,
  created_at          timestamptz not null default now(),
  expires_at          timestamptz not null,
  last_used_at        timestamptz,
  revoked_at          timestamptz
);
create index agent_keys_user_idx on agent_keys(user_id);

create table agent_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default app_user_id() references users(id) on delete cascade,
  key_id      uuid references agent_keys(id) on delete set null,
  agent       text not null,
  tool        text not null,
  summary     text not null,
  created_at  timestamptz not null default now()
);
create index agent_events_user_idx on agent_events(user_id, created_at desc);
create index agent_events_key_idx on agent_events(key_id, created_at desc);

-- Which agent created an application ("Claude"), shown as a tag in the app.
alter table applications add column created_via text check (char_length(created_via) <= 80);

alter table agent_keys   enable row level security;
alter table agent_keys   force  row level security;
alter table agent_events enable row level security;
alter table agent_events force  row level security;
create policy tenant_isolation on agent_keys
  using (user_id = app_user_id()) with check (user_id = app_user_id());
create policy tenant_isolation on agent_events
  using (user_id = app_user_id()) with check (user_id = app_user_id());
grant select, insert, update on agent_keys to careerquest_app;
grant select, insert on agent_events to careerquest_app;

-- OAuth clients (Dynamic Client Registration). Public clients with PKCE; not tenant data.
create table oauth_clients (
  client_id      text primary key,
  client_name    text not null check (char_length(client_name) between 1 and 100),
  redirect_uris  text[] not null check (cardinality(redirect_uris) between 1 and 10),
  created_at     timestamptz not null default now()
);
grant select, insert on oauth_clients to careerquest_app;

-- One-time authorization codes (5 minutes), stored hashed.
create table oauth_codes (
  code_hash       text primary key,
  user_id         uuid not null default app_user_id() references users(id) on delete cascade,
  client_id       text not null references oauth_clients(client_id) on delete cascade,
  redirect_uri    text not null,
  code_challenge  text not null,
  scopes          text[] not null,
  expires_at      timestamptz not null,
  used_at         timestamptz
);
alter table oauth_codes enable row level security;
alter table oauth_codes force  row level security;
create policy tenant_isolation on oauth_codes
  using (user_id = app_user_id()) with check (user_id = app_user_id());
grant select, insert on oauth_codes to careerquest_app;

-- Lookups that happen before we know whose key it is. SECURITY DEFINER, so they bypass
-- RLS, but each one only ever matches a single secret hash and returns just what auth needs.
create or replace function agent_key_lookup(p_hash text)
returns table (id uuid, user_id uuid, name text, scopes text[], expires_at timestamptz, revoked_at timestamptz, last_used_at timestamptz)
language sql stable security definer set search_path = public as $$
  select k.id, k.user_id, k.name, k.scopes, k.expires_at, k.revoked_at, k.last_used_at
  from agent_keys k where k.key_hash = p_hash;
$$;

create or replace function agent_key_by_refresh(p_hash text)
returns table (id uuid, user_id uuid, client_id text, scopes text[], refresh_expires_at timestamptz, revoked_at timestamptz)
language sql stable security definer set search_path = public as $$
  select k.id, k.user_id, k.client_id, k.scopes, k.refresh_expires_at, k.revoked_at
  from agent_keys k where k.refresh_hash = p_hash;
$$;

-- Redeems a code once: it must be unused, unexpired, and for the same client and redirect URI.
create or replace function oauth_redeem_code(p_hash text, p_client text, p_redirect text)
returns table (user_id uuid, scopes text[], code_challenge text)
language sql volatile security definer set search_path = public as $$
  update oauth_codes c set used_at = now()
  where c.code_hash = p_hash and c.used_at is null and c.expires_at > now()
    and c.client_id = p_client and c.redirect_uri = p_redirect
  returning c.user_id, c.scopes, c.code_challenge;
$$;

revoke all on function agent_key_lookup(text), agent_key_by_refresh(text), oauth_redeem_code(text, text, text) from public;
grant execute on function agent_key_lookup(text), agent_key_by_refresh(text), oauth_redeem_code(text, text, text) to careerquest_app;

-- Keep all of this off Supabase's REST roles (no-op where those roles don't exist).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on agent_keys, agent_events, oauth_clients, oauth_codes from anon;
    revoke all on function agent_key_lookup(text), agent_key_by_refresh(text), oauth_redeem_code(text, text, text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on agent_keys, agent_events, oauth_clients, oauth_codes from authenticated;
    revoke all on function agent_key_lookup(text), agent_key_by_refresh(text), oauth_redeem_code(text, text, text) from authenticated;
  end if;
end $$;
