-- LinkedIn posts: how each of the student's own posts did, what was learned from them, and the next
-- drafts. Every draft says what was taken care of and what it tests, so its result can be checked
-- against a number later. JobTracker never reads LinkedIn or posts there: the student, or their AI
-- agent, copies the numbers in. Shown on /linkedin.

create table linkedin_posts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default app_user_id() references users(id) on delete cascade,
  url             text not null check (url ~ '^https://' and length(url) <= 500),
  posted_at       timestamptz not null,
  opening         text not null check (length(trim(opening)) between 1 and 300),
  body            text check (length(body) <= 5000),
  theme           text not null check (length(trim(theme)) between 1 and 60),
  tone            text check (length(tone) <= 60),
  media           text not null check (length(trim(media)) between 1 and 40),
  words           integer not null check (words between 0 and 5000),
  hashtags        text[] not null default '{}' check (cardinality(hashtags) <= 60),
  -- Null: LinkedIn doesn't show it for this post.
  impressions     integer check (impressions between 0 and 1000000000),
  reached         integer check (reached between 0 and 1000000000),
  strangers       smallint check (strangers between 0 and 100),
  followers       integer check (followers between 0 and 100000000),
  viewers         integer check (viewers between 0 and 100000000),
  reactions       integer check (reactions between 0 and 100000000),
  comments        integer check (comments between 0 and 100000000),
  real_comments   integer check (real_comments between 0 and 100000000),
  reposts         integer check (reposts between 0 and 100000000),
  saves           integer check (saves between 0 and 100000000),
  sends           integer check (sends between 0 and 100000000),
  why             text check (length(why) <= 1000),
  read_at         timestamptz not null,
  created_at      timestamptz not null default now(),
  unique (user_id, url)
);

create table linkedin_drafts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default app_user_id() references users(id) on delete cascade,
  title           text not null check (length(trim(title)) between 1 and 160),
  body            text not null check (length(trim(body)) between 1 and 5000),
  first_comment   text check (length(first_comment) <= 2000),
  status          text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'posted', 'dropped')),
  planned_at      timestamptz,
  why             text check (length(why) <= 2000),
  check_first     text check (length(check_first) <= 2000),
  -- [{ "label": "First line", "text": "Names the role" }, …]
  care            jsonb not null check (jsonb_typeof(care) = 'array'),
  -- What this post tests. Null when it tests nothing.
  test_what       text check (length(test_what) <= 1000),
  test_against    text check (length(test_against) <= 1000),
  test_beat       integer check (test_beat between 0 and 1000000000),
  check_days      integer[] not null default '{}' check (cardinality(check_days) <= 10),
  result          text check (length(result) <= 2000),
  post_url        text check (post_url ~ '^https://' and length(post_url) <= 500),
  image           bytea check (octet_length(image) <= 3000000),
  image_type      text check (image_type in ('image/png', 'image/jpeg', 'image/webp')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((image is null) = (image_type is null)),
  check (test_what is not null or (test_against is null and test_beat is null and cardinality(check_days) = 0))
);
create index linkedin_drafts_user_idx on linkedin_drafts(user_id, planned_at);

create table linkedin_reports (
  user_id         uuid not null default app_user_id() references users(id) on delete cascade,
  read_on         date not null,
  -- [{ "about": "time", "title": "…", "text": "…" }, …]: `about` is a key from src/lib/linkedin.ts.
  findings        jsonb not null check (jsonb_typeof(findings) = 'array'),
  -- [["2026-12-27", 2792], …]: total followers at the end of each day.
  followers       jsonb not null default '[]' check (jsonb_typeof(followers) = 'array'),
  primary key (user_id, read_on)
);

alter table linkedin_posts enable row level security;
alter table linkedin_posts force  row level security;
create policy tenant_isolation on linkedin_posts
  using (user_id = app_user_id()) with check (user_id = app_user_id());

alter table linkedin_drafts enable row level security;
alter table linkedin_drafts force  row level security;
create policy tenant_isolation on linkedin_drafts
  using (user_id = app_user_id()) with check (user_id = app_user_id());

alter table linkedin_reports enable row level security;
alter table linkedin_reports force  row level security;
create policy tenant_isolation on linkedin_reports
  using (user_id = app_user_id()) with check (user_id = app_user_id());

grant select, insert, update, delete on linkedin_posts, linkedin_drafts, linkedin_reports to careerquest_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on linkedin_posts, linkedin_drafts, linkedin_reports from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on linkedin_posts, linkedin_drafts, linkedin_reports from authenticated;
  end if;
end $$;
