-- "Share my journey" short links (/s/<id>).
--
-- A row holds the snapshot of highlights the student chose to share (worked out from their data
-- when they made the link). Students see and manage only their own rows (RLS). The public share
-- page has no signed-in user, so it reads one card by id through share_link_get(), which returns
-- only the snapshot of a link that hasn't been turned off. Deleting the account deletes its links.

create table share_links (
  id          text primary key check (id ~ '^[A-Za-z0-9]{8}$'),
  user_id     uuid not null default app_user_id() references users(id) on delete cascade,
  snapshot    jsonb not null check (octet_length(snapshot::text) <= 8000),
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
create index share_links_user_idx on share_links(user_id, created_at desc);

alter table share_links enable row level security;
alter table share_links force row level security;
create policy tenant_isolation on share_links
  using (user_id = app_user_id()) with check (user_id = app_user_id());
grant select, insert, update on share_links to careerquest_app;

-- Public read of one live card: the snapshot only (never the owner), null when unknown or turned off.
create or replace function share_link_get(p_id text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select snapshot from share_links where id = p_id and revoked_at is null;
$$;
revoke all on function share_link_get(text) from public;
grant execute on function share_link_get(text) to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on share_links from anon;
    revoke all on function share_link_get(text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on share_links from authenticated;
    revoke all on function share_link_get(text) from authenticated;
  end if;
end $$;
