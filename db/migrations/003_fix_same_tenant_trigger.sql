-- PL/pgSQL does not short-circuit field access, so check each table separately.
create or replace function assert_same_tenant() returns trigger
language plpgsql as $$
begin
  if new.portal_id is not null and not exists
     (select 1 from portals p where p.id = new.portal_id and p.user_id = new.user_id) then
    raise exception 'portal does not belong to this user';
  end if;
  if tg_table_name = 'applications' then
    if new.resume_version_id is not null and not exists
       (select 1 from resume_versions r where r.id = new.resume_version_id and r.user_id = new.user_id) then
      raise exception 'resume version does not belong to this user';
    end if;
  elsif tg_table_name = 'activities' then
    if new.application_id is not null and not exists
       (select 1 from applications a where a.id = new.application_id and a.user_id = new.user_id) then
      raise exception 'application does not belong to this user';
    end if;
  end if;
  return new;
end $$;
