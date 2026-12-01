-- Self-service account deletion (Google Play requires in-app deletion for apps with sign-up).
-- The app role can't delete from users directly; this removes only the signed-in student,
-- and every owned row goes with it through ON DELETE CASCADE.
create or replace function delete_my_account()
returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid := app_user_id();
begin
  if v_id is null then
    raise exception 'not signed in';
  end if;
  delete from users where id = v_id;
end
$$;

revoke all on function delete_my_account() from public;
grant execute on function delete_my_account() to careerquest_app;
