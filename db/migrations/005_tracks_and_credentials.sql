-- Make CareerQuest generic: each student picks a career track that drives
-- suggested roles, skills, interview rounds and preset portals. Also adds an
-- encrypted credentials vault per portal.

alter table users add column track text not null default 'software'
  check (track in ('software','data','design','product','marketing','sales','finance','operations','general'));

-- Round types are track-specific now; the app validates them.
alter table interview_rounds drop constraint interview_rounds_round_type_check;
alter table interview_rounds add constraint interview_rounds_round_type_check
  check (round_type ~ '^[a-z_]{2,40}$');

-- Portal credentials (password is AES-256-GCM ciphertext produced by the app;
-- the key never reaches the database).
alter table portals
  add column login_email text,
  add column login_username text,
  add column sign_in_method text,
  add column password_ciphertext text,
  add column credentials_updated_at timestamptz;

-- Preset portals per track. General boards for everyone + track-specific ones.
create or replace function track_portal_presets(p_track text)
returns table (name text, url text, category text)
language sql immutable as $$
  select t.name, t.url, t.category from (values
    ('LinkedIn Jobs','https://www.linkedin.com/jobs/','Job Board','all'),
    ('Naukri','https://www.naukri.com/','Job Board','all'),
    ('Indeed','https://in.indeed.com/','Job Board','all'),
    ('Glassdoor','https://www.glassdoor.co.in/Job/','Job Board','all'),
    ('Foundit','https://www.foundit.in/','Job Board','all'),
    ('Instahyre','https://www.instahyre.com/','Job Board','all'),
    ('Wellfound','https://wellfound.com/jobs','Startup','all'),
    ('Shine','https://www.shine.com/','Job Board','all'),
    ('Apna','https://apna.co/','Job Board','all'),
    -- software engineering
    ('Cutshort','https://cutshort.io/','Job Board','software'),
    ('Hirist','https://www.hirist.tech/','Job Board','software'),
    ('Hasjob','https://hasjob.co/','Community','software'),
    ('Google Careers','https://www.google.com/about/careers/applications/jobs/results','Company Careers','software'),
    ('Microsoft Careers','https://jobs.careers.microsoft.com/','Company Careers','software'),
    ('Amazon Jobs','https://www.amazon.jobs/','Company Careers','software'),
    ('Meta Careers','https://www.metacareers.com/jobs','Company Careers','software'),
    ('Apple Careers','https://jobs.apple.com/','Company Careers','software'),
    ('Netflix Jobs','https://explore.jobs.netflix.net/careers','Company Careers','software'),
    ('Adobe Careers','https://careers.adobe.com/','Company Careers','software'),
    ('Salesforce Careers','https://careers.salesforce.com/','Company Careers','software'),
    ('Oracle Careers','https://careers.oracle.com/','Company Careers','software'),
    ('SAP Careers','https://jobs.sap.com/','Company Careers','software'),
    ('Atlassian Careers','https://www.atlassian.com/company/careers/all-jobs','Company Careers','software'),
    ('Uber Careers','https://www.uber.com/us/en/careers/','Company Careers','software'),
    ('Stripe Careers','https://stripe.com/jobs/search','Company Careers','software'),
    ('NVIDIA Careers','https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite','Company Careers','software'),
    ('GitHub Careers','https://www.github.careers/careers-home','Company Careers','software'),
    ('Cloudflare Careers','https://www.cloudflare.com/careers/jobs/','Company Careers','software'),
    ('YC Work at a Startup','https://www.workatastartup.com/','Startup','software'),
    ('HN Who is Hiring','https://news.ycombinator.com/submitted?id=whoishiring','Community','software'),
    ('Remote OK','https://remoteok.com/','Remote','software'),
    ('We Work Remotely','https://weworkremotely.com/','Remote','software'),
    -- data & analytics
    ('Kaggle Jobs','https://www.kaggle.com/jobs','Community','data'),
    ('Analytics Vidhya Jobs','https://www.analyticsvidhya.com/jobs/','Community','data'),
    ('Cutshort','https://cutshort.io/','Job Board','data'),
    ('Remote OK','https://remoteok.com/','Remote','data'),
    -- design
    ('Dribbble Jobs','https://dribbble.com/jobs','Community','design'),
    ('Behance Jobs','https://www.behance.net/joblist','Community','design'),
    ('Working Not Working','https://workingnotworking.com/','Community','design'),
    ('We Work Remotely','https://weworkremotely.com/','Remote','design'),
    -- product
    ('Lenny''s Job Board','https://www.lennysjobs.com/','Community','product'),
    ('YC Work at a Startup','https://www.workatastartup.com/','Startup','product'),
    ('Mind the Product Jobs','https://www.mindtheproduct.com/jobs/','Community','product'),
    -- marketing / sales
    ('Hubspot Jobs','https://www.hubspot.com/careers/jobs','Company Careers','marketing'),
    ('Remote OK','https://remoteok.com/','Remote','marketing'),
    ('Internshala','https://internshala.com/jobs/','Job Board','sales'),
    ('Hirect','https://hirect.in/','Job Board','sales'),
    -- finance
    ('eFinancialCareers','https://www.efinancialcareers.com/','Job Board','finance'),
    ('iimjobs','https://www.iimjobs.com/','Job Board','finance'),
    -- operations / HR / general
    ('iimjobs','https://www.iimjobs.com/','Job Board','operations'),
    ('Internshala','https://internshala.com/jobs/','Job Board','general'),
    ('Freshersworld','https://www.freshersworld.com/','Job Board','general')
  ) as t(name, url, category, track)
  where t.track = 'all' or t.track = p_track
$$;

drop function seed_default_portals(uuid);
create or replace function seed_default_portals(p_user uuid, p_track text default 'software') returns void
language sql security definer set search_path = public as $$
  insert into portals (user_id, name, url, category, is_preset)
  select distinct on (name) p_user, name, url, category, true from track_portal_presets(p_track)
  on conflict (user_id, name) do nothing;
  insert into resume_versions (user_id, name, focus) values (p_user, 'General resume', null)
  on conflict (user_id, name) do nothing;
$$;
revoke execute on function seed_default_portals(uuid, text) from public;

drop function auth_create_user(text, text, text);
create or replace function auth_create_user(p_email text, p_name text, p_password_hash text, p_track text default 'software')
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into users (email, name, password_hash, track)
  values (lower(trim(p_email)), trim(p_name), p_password_hash, p_track)
  returning id into v_id;
  perform seed_default_portals(v_id, p_track);
  return v_id;
end $$;

create or replace function auth_upsert_google_user(p_email text, p_name text, p_sub text, p_avatar text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from users where google_sub = p_sub;
  if v_id is null then
    select id into v_id from users where email = lower(trim(p_email));
    if v_id is not null then
      update users set google_sub = p_sub, avatar_url = coalesce(avatar_url, p_avatar) where id = v_id;
    else
      insert into users (email, name, google_sub, avatar_url)
      values (lower(trim(p_email)), p_name, p_sub, p_avatar) returning id into v_id;
      perform seed_default_portals(v_id, 'software');
    end if;
  end if;
  return v_id;
end $$;

grant execute on function auth_create_user(text, text, text, text), track_portal_presets(text) to careerquest_app;
