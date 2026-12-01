-- oauth_clients holds registered AI apps (client id, name, redirect URIs): shared, not
-- per-student data, so 009 left it without row-level security. Supabase switches RLS on
-- for every new table automatically, which, with no policies, refused every registration
-- ("new row violates row-level security policy"). Make it explicit everywhere: RLS on, and
-- only the app role may read and register clients. Supabase's anon / authenticated roles
-- have no grants on this table (revoked in 009), so the public REST API still can't see it.

alter table oauth_clients enable row level security;
drop policy if exists app_read_clients on oauth_clients;
drop policy if exists app_register_clients on oauth_clients;
create policy app_read_clients on oauth_clients for select to careerquest_app using (true);
create policy app_register_clients on oauth_clients for insert to careerquest_app with check (true);
